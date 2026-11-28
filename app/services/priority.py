"""Asset priority service (SIMULATED data). Routers call this; no logic lives in routes.

Aggregation: sensor detections are attached to their asset (sensor.asset_id). Neighbouring
assets are listed as context only and never add to a priority score.

All text is produced from fixed templates. No LLM, no invented attributes, no leak locations.
"""

from collections import Counter
from copy import deepcopy
from dataclasses import dataclass
from datetime import datetime, timezone
from functools import lru_cache

from sqlalchemy import delete
from sqlmodel import select

from app.core.errors import InvalidQueryError, NotFoundError
from app.db.codec import to_db_utc
from app.db.database import db
from app.db.models import AssetPriorityRow
from app.detection.config import config_fingerprint
from app.priority.config import DEFAULT_PRIORITY_CONFIG, PriorityConfig
from app.priority.scoring import score_asset
from app.services.detection import DetectionService, detection_service
from app.services.network import NetworkService, network_service

CATEGORIES = ("critical", "high", "moderate", "low", "insufficient_evidence")
SORT_FIELDS = ("priority_score", "asset_id", "zone_id", "contributing_detection_count")
ENGINE_VERSION = "phase5.1"
DEFAULT_LIMIT = 100
MAX_LIMIT = 500
LIMITATIONS = [
    "Simulated dataset: results describe fictional sensors and do not reflect any real network.",
    "Priority is a relative triage ordering aid. It is not a failure probability.",
    "Detections are sensor-level observations. They do not confirm a leak or failure, and no leak location is inferred.",
    "Missing and suspect readings add no risk and are excluded from evidence.",
    "Thresholds and weights are prototype settings, not calibrated against utility data.",
]


@dataclass(frozen=True)
class _ScoreProxy:
    score: float | None
    category: str
    evidence_strength: str


def _parse_utc(value: str | datetime) -> datetime:
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


class PriorityService:
    def __init__(
        self,
        detections: DetectionService | None = None,
        network: NetworkService | None = None,
        config: PriorityConfig = DEFAULT_PRIORITY_CONFIG,
    ) -> None:
        self._use_db = detections is None and network is None and config == DEFAULT_PRIORITY_CONFIG
        self._det = detections or detection_service
        self._net = network or network_service
        self._config = config
        self._assets: list[dict] | None = None

    # ---- configuration -----------------------------------------------------------
    @property
    def config_info(self) -> dict:
        return {
            "engine_version": ENGINE_VERSION,
            "detection_config_fingerprint": config_fingerprint(self._det._config),
            "priority_config_fingerprint": config_fingerprint_priority(self._config),
        }

    # ---- aggregation & persistence -----------------------------------------------
    def _compute_assets(self) -> list[dict]:
        self._det._run()
        sensors = self._det._sensors.data.sensors
        readings = self._det._sensors.data.readings
        detections = self._det._detections
        issues = self._det._issues

        assets: list[dict] = []
        all_assets = [(n["id"], "node", n) for n in self._net.list_nodes()] + [
            (p["id"], "pipeline", p) for p in self._net.list_pipelines()
        ]
        for asset_id, asset_type, record in sorted(all_assets, key=lambda a: a[0]):
            asset_sensors = sorted(sid for sid, s in sensors.items() if s["asset_id"] == asset_id)
            asset_dets = [d for d in detections if d["asset_id"] == asset_id]
            asset_issues = [i for i in issues if i["asset_id"] == asset_id]
            usable = sum(
                1 for sid in asset_sensors for r in readings[sid]
                if r["quality"] == "good" and r["value"] is not None
            )
            assets.append({
                "asset_id": asset_id,
                "asset_type": asset_type,
                "zone_id": record["zone_id"],
                "status": record["status"],
                "sensor_ids": asset_sensors,
                "detections": asset_dets,
                "issues": asset_issues,
                "usable_readings": usable,
                "total_readings": sum(len(readings[sid]) for sid in asset_sensors),
            })
        self._det_count = {a["asset_id"]: len(a["detections"]) for a in assets}
        for a in assets:
            res = score_asset(status=a["status"], detections=a["detections"],
                              usable_readings=a["usable_readings"], config=self._config)
            a["_result"] = res
        return assets

    def _persist(self, assets: list[dict]) -> None:
        det_fp = config_fingerprint(self._det._config)
        pri_fp = config_fingerprint_priority(self._config)
        now = to_db_utc(datetime.now(timezone.utc))
        with db.session() as session:
            try:
                session.exec(delete(AssetPriorityRow))
                for a in assets:
                    detail = self._render_computed(a, include_detail=True)
                    refs = [
                        {**ref, "timestamp": ref["timestamp"].isoformat()}
                        for ref in detail["evidence_references"]
                    ]
                    session.add(AssetPriorityRow(
                        asset_id=detail["asset_id"],
                        asset_type=detail["asset_type"],
                        zone_id=detail["zone_id"],
                        asset_status=detail["asset_status"],
                        priority_score=detail["priority_score"],
                        priority_category=detail["priority_category"],
                        contributing_detection_count=detail["contributing_detection_count"],
                        contributing_detection_ids=list(detail["contributing_detection_ids"]),
                        distinct_evidence_count=detail["distinct_evidence_count"],
                        evidence_summary=detail["evidence_summary"],
                        data_quality_summary=dict(detail["data_quality_summary"]),
                        recommended_action=detail["recommended_action"],
                        evidence_strength=detail["evidence_strength"],
                        is_inspection_candidate=detail["is_inspection_candidate"],
                        sensor_ids=list(detail["sensor_ids"]),
                        scoring_factors=list(detail["scoring_factors"]),
                        score_calculation=detail["score_calculation"],
                        evidence_references=refs,
                        neighbour_context=list(detail["neighbour_context"]),
                        usable_readings=a["usable_readings"],
                        total_readings=a["total_readings"],
                        engine_version=ENGINE_VERSION,
                        detection_config_fingerprint=det_fp,
                        priority_config_fingerprint=pri_fp,
                        computed_at=now,
                        data_source="simulated",
                    ))
                session.commit()
            except Exception:
                session.rollback()
                raise

    def _load_from_db(self) -> list[dict] | None:
        det_fp = config_fingerprint(self._det._config)
        pri_fp = config_fingerprint_priority(self._config)
        with db.session() as session:
            rows = session.exec(
                select(AssetPriorityRow)
                .where(
                    AssetPriorityRow.detection_config_fingerprint == det_fp,
                    AssetPriorityRow.priority_config_fingerprint == pri_fp,
                )
                .order_by(AssetPriorityRow.asset_id)
            ).all()
            if not rows:
                return None
            assets: list[dict] = []
            for r in rows:
                refs = [{**ref, "timestamp": _parse_utc(ref["timestamp"])} for ref in r.evidence_references]
                summary_item = {
                    "asset_id": r.asset_id,
                    "asset_type": r.asset_type,
                    "zone_id": r.zone_id,
                    "asset_status": r.asset_status,
                    "priority_score": r.priority_score,
                    "priority_category": r.priority_category,
                    "contributing_detection_count": r.contributing_detection_count,
                    "contributing_detection_ids": list(r.contributing_detection_ids),
                    "distinct_evidence_count": r.distinct_evidence_count,
                    "evidence_summary": r.evidence_summary,
                    "data_quality_summary": deepcopy(r.data_quality_summary),
                    "recommended_action": r.recommended_action,
                    "evidence_strength": r.evidence_strength,
                    "is_inspection_candidate": r.is_inspection_candidate,
                    "data_source": r.data_source,
                }
                detail_item = {
                    **summary_item,
                    "sensor_ids": list(r.sensor_ids),
                    "scoring_factors": deepcopy(r.scoring_factors),
                    "score_calculation": r.score_calculation,
                    "evidence_references": refs,
                    "neighbour_context": deepcopy(r.neighbour_context),
                    "limitations": list(LIMITATIONS),
                    "thresholds": {
                        "categories": {
                            "critical_min": self._config.categories.critical_min,
                            "high_min": self._config.categories.high_min,
                            "moderate_min": self._config.categories.moderate_min,
                        },
                        "min_usable_readings": self._config.min_usable_readings,
                    },
                }
                assets.append({
                    "asset_id": r.asset_id,
                    "asset_type": r.asset_type,
                    "zone_id": r.zone_id,
                    "status": r.asset_status,
                    "detections": r.contributing_detection_ids,  # length matches contributing_detection_count
                    "_result": _ScoreProxy(
                        score=r.priority_score,
                        category=r.priority_category,
                        evidence_strength=r.evidence_strength,
                    ),
                    "_summary_item": summary_item,
                    "_detail_item": detail_item,
                })
            return assets

    def _build(self, *, force_recompute: bool = False) -> list[dict]:
        if self._assets is not None and not force_recompute:
            return self._assets
        if not self._use_db:
            self._assets = self._compute_assets()
            return self._assets
        db.init()
        if not force_recompute:
            loaded = self._load_from_db()
            if loaded is not None:
                self._assets = loaded
                return self._assets
        assets = self._compute_assets()
        self._persist(assets)
        self._assets = assets
        return self._assets

    def ensure_persisted(self) -> dict:
        """Ensure asset priorities are computed and persisted in SQLite."""
        if self._use_db:
            self.reset_cache()
        assets = self._build()
        return {"total_prioritized_assets": len(assets), **self.config_info}

    def recompute(self) -> dict:
        """Recompute asset priorities from DB detections and replace persisted rows atomically."""
        assets = self._build(force_recompute=True)
        return {"total_prioritized_assets": len(assets), **self.config_info}

    def reset_cache(self) -> None:
        """Clear in-process cache so the next read reloads from SQLite."""
        self._assets = None

    # ---- rendering ---------------------------------------------------------------
    def _neighbours(self, asset_id: str) -> list[str]:
        """Related assets from the network topology (node<->pipe incidence, node<->node adjacency)."""
        pipes = self._net.list_pipelines()
        if asset_id.startswith("PL-"):
            pipe = next((p for p in pipes if p["id"] == asset_id), None)
            return sorted({pipe["from_node_id"], pipe["to_node_id"]}) if pipe else []
        out: set[str] = set()
        for p in pipes:
            if p["from_node_id"] == asset_id:
                out.update({p["to_node_id"], p["id"]})
            elif p["to_node_id"] == asset_id:
                out.update({p["from_node_id"], p["id"]})
        return sorted(out)

    def _recommended_action(self, a: dict) -> str:
        res = a["_result"]
        if res.category == "insufficient_evidence":
            return (f"Insufficient evidence: only {a['usable_readings']} usable readings. "
                    "Verify sensor operation and data collection before drawing conclusions.")
        if not a["detections"]:
            if a["status"] in ("degraded", "maintenance", "offline"):
                return (f"No sensor-level detections, but asset status is '{a['status']}'. "
                        "Confirm the status with operations records and keep monitoring.")
            return "No sensor-level detections. Continue routine monitoring."
        types = {d["anomaly_type"] for d in a["detections"]}
        parts = []
        if any(d["data_quality"] == "suspect" for d in a["detections"]):
            parts.append("Review suspect readings and verify the sensor")
        if res.category in ("critical", "high"):
            parts.append("Review the flagged readings and schedule a field inspection of this asset")
        else:
            parts.append("Review the flagged readings against neighbouring assets")
        if types & {"zero_flow", "flow_surge", "flow_deviation"}:
            parts.append("compare flow with neighbouring pipelines")
        if types & {"pressure_low", "pressure_high"}:
            parts.append("compare pressure with neighbouring nodes")
        return "; ".join(parts) + ". Detections are observations only, not confirmed faults (simulated)."

    def _render(self, a: dict, include_detail: bool) -> dict:
        if "_summary_item" in a:
            return deepcopy(a["_detail_item"] if include_detail else a["_summary_item"])
        return self._render_computed(a, include_detail)

    def _render_computed(self, a: dict, include_detail: bool) -> dict:
        res = a["_result"]
        dets = a["detections"]
        dq_counts = Counter(i["issue"] for i in a["issues"])
        excluded = sum(1 for i in a["issues"] if i["excluded_from_evidence"])
        item = {
            "asset_id": a["asset_id"],
            "asset_type": a["asset_type"],
            "zone_id": a["zone_id"],
            "asset_status": a["status"],
            "priority_score": res.score,
            "priority_category": res.category,
            "contributing_detection_count": len(dets),
            "contributing_detection_ids": res.contributing_ids,
            "distinct_evidence_count": res.distinct_items,
            "evidence_summary": (
                f"{len(dets)} sensor detection(s) on {len(a['sensor_ids'])} sensor(s); "
                f"{res.distinct_items} distinct evidence item(s) after de-duplication."
                if a["sensor_ids"] else "No sensors on this asset."
            ),
            "data_quality_summary": {
                "usable_readings": a["usable_readings"],
                "total_readings": a["total_readings"],
                "issues": len(a["issues"]),
                "excluded_from_evidence": excluded,
                "by_issue": dict(sorted(dq_counts.items())),
            },
            "recommended_action": self._recommended_action(a),
            "evidence_strength": res.evidence_strength,
            "is_inspection_candidate": res.category in ("critical", "high"),
            "data_source": "simulated",
        }
        if include_detail:
            item.update({
                "sensor_ids": a["sensor_ids"],
                "scoring_factors": [
                    {"name": f.name, "points": f.points, "detail": f.detail} for f in res.factors
                ],
                "score_calculation": self._calc_text(res),
                "evidence_references": [
                    {"detection_id": d["detection_id"], "sensor_id": d["sensor_id"],
                     "anomaly_type": d["anomaly_type"], "severity": d["severity"],
                     "timestamp": d["timestamp"], "persistent": d["persistent"]}
                    for d in dets
                ],
                "neighbour_context": [
                    {"related_id": n, "detection_count": self._det_count.get(n, 0)}
                    for n in self._neighbours(a["asset_id"])
                ],
                "limitations": LIMITATIONS,
                "thresholds": {
                    "categories": {"critical_min": self._config.categories.critical_min,
                                   "high_min": self._config.categories.high_min,
                                   "moderate_min": self._config.categories.moderate_min},
                    "min_usable_readings": self._config.min_usable_readings,
                },
            })
        return item

    @staticmethod
    def _calc_text(res) -> str:
        if res.score is None:
            return "No score: evidence is insufficient, so the priority score is not calculated."
        if not res.factors:
            return "Score 0: no detection evidence and no status contribution."
        parts = " + ".join(f"{f.name} {f.points:g}" for f in res.factors)
        return f"Score = min(100, {parts}) = {res.score:g}; category {res.category}."

    # ---- filtering, sorting, paging ------------------------------------------------
    def _filtered(self, *, zone_id, asset_type, category, evidence, min_score, max_score,
                  inspection_only, asset_id=None) -> list[dict]:
        self._build()
        if zone_id:
            self._det._sensors._check_zone(zone_id)
        if asset_type and asset_type not in ("node", "pipeline"):
            raise InvalidQueryError("asset_type must be 'node' or 'pipeline'")
        if category and category not in CATEGORIES:
            raise InvalidQueryError(f"category must be one of {list(CATEGORIES)}")
        if evidence and evidence not in ("insufficient", "low", "moderate", "full"):
            raise InvalidQueryError("evidence_strength must be one of ['insufficient', 'low', 'moderate', 'full']")
        if min_score is not None and max_score is not None and min_score > max_score:
            raise InvalidQueryError("min_score must be less than or equal to max_score")
        rows = []
        for a in self._assets:
            res = a["_result"]
            if asset_id and a["asset_id"] != asset_id:
                continue
            if zone_id and a["zone_id"] != zone_id:
                continue
            if asset_type and a["asset_type"] != asset_type:
                continue
            if category and res.category != category:
                continue
            if evidence and res.evidence_strength != evidence:
                continue
            if min_score is not None and (res.score is None or res.score < min_score):
                continue
            if max_score is not None and (res.score is None or res.score > max_score):
                continue
            if inspection_only and res.category not in ("critical", "high"):
                continue
            rows.append(a)
        return rows

    @staticmethod
    def _sort(rows: list[dict], sort: str, order: str) -> list[dict]:
        if sort not in SORT_FIELDS:
            raise InvalidQueryError(f"sort must be one of {list(SORT_FIELDS)}")
        if order not in ("asc", "desc"):
            raise InvalidQueryError("order must be 'asc' or 'desc'")
        desc = order == "desc"
        if sort == "priority_score":
            # Assets without a score always come last, in both orders. Ties break on asset_id.
            scored = [a for a in rows if a["_result"].score is not None]
            unscored = [a for a in rows if a["_result"].score is None]
            scored.sort(key=lambda a: a["asset_id"])
            scored.sort(key=lambda a: a["_result"].score, reverse=desc)
            unscored.sort(key=lambda a: a["asset_id"])
            return scored + unscored
        keys = {
            "contributing_detection_count": lambda a: len(a["detections"]),
            "zone_id": lambda a: a["zone_id"],
            "asset_id": lambda a: a["asset_id"],
        }
        ordered = sorted(rows, key=lambda a: a["asset_id"])
        return sorted(ordered, key=keys[sort], reverse=desc)

    @staticmethod
    def _page(rows, limit, offset):
        if not 1 <= limit <= MAX_LIMIT:
            raise InvalidQueryError(f"limit must be between 1 and {MAX_LIMIT}", details={"limit": limit})
        if offset < 0:
            raise InvalidQueryError("offset must be 0 or greater", details={"offset": offset})
        return rows[offset: offset + limit]

    # ---- public API ----------------------------------------------------------------
    def list_priorities(self, *, zone_id=None, asset_type=None, category=None, evidence_strength=None,
                        min_score=None, max_score=None, inspection_only=False, sort="priority_score",
                        order="desc", limit=DEFAULT_LIMIT, offset=0) -> dict:
        rows = self._filtered(zone_id=zone_id, asset_type=asset_type, category=category,
                              evidence=evidence_strength, min_score=min_score, max_score=max_score,
                              inspection_only=inspection_only)
        rows = self._sort(rows, sort, order)
        total = len(rows)
        page = self._page(rows, limit, offset)
        items = [self._render(a, include_detail=False) for a in page]
        return {"items": items, "count": len(items), "total": total, "limit": limit, "offset": offset,
                "sort": sort, "order": order, **self.config_info, "data_source": "simulated"}

    def zone_priorities(self, zone_id: str, **filters) -> dict:
        self._det._sensors._check_zone(zone_id)
        result = self.list_priorities(zone_id=zone_id, **filters)
        result["zone_id"] = zone_id
        return result

    def get_priority(self, asset_id: str) -> dict:
        self._build()
        for a in self._assets:
            if a["asset_id"] == asset_id:
                return self._render(a, include_detail=True)
        raise NotFoundError(f"Asset {asset_id} not found")

    def summary(self, *, zone_id=None, asset_type=None) -> dict:
        rows = self._filtered(zone_id=zone_id, asset_type=asset_type, category=None, evidence=None,
                              min_score=None, max_score=None, inspection_only=False)
        cats = {c: 0 for c in CATEGORIES}
        for a in rows:
            cats[a["_result"].category] += 1
        by_zone = Counter(a["zone_id"] for a in rows)
        by_type = Counter(a["asset_type"] for a in rows)
        top = self._sort([a for a in rows if a["_result"].score is not None], "priority_score", "desc")[:5]
        candidates = [a["asset_id"] for a in rows if a["_result"].category in ("critical", "high")]
        insufficient = [a["asset_id"] for a in rows if a["_result"].category == "insufficient_evidence"]
        return {
            "total_prioritized_assets": len(rows),
            "category_distribution": cats,
            "zone_distribution": {z: by_zone.get(z, 0) for z in sorted(by_zone)},
            "type_distribution": {t: by_type.get(t, 0) for t in ("node", "pipeline")},
            "inspection_candidates": {"count": len(candidates), "asset_ids": sorted(candidates)},
            "insufficient_evidence": {"count": len(insufficient), "asset_ids": sorted(insufficient)},
            "top_priorities": [
                {"asset_id": a["asset_id"], "asset_type": a["asset_type"], "zone_id": a["zone_id"],
                 "priority_score": a["_result"].score, "priority_category": a["_result"].category,
                 "evidence_strength": a["_result"].evidence_strength}
                for a in top
            ],
            "scope_note": "Relative triage ordering on SIMULATED data. Not failure probabilities, "
                          "not confirmed leaks, no leak locations.",
            **self.config_info,
            "data_source": "simulated",
        }


def config_fingerprint_priority(config: PriorityConfig) -> str:
    import hashlib
    return hashlib.sha256(repr(config).encode("utf-8")).hexdigest()[:12]


@lru_cache(maxsize=1)
def get_priority_service() -> PriorityService:
    return PriorityService()


priority_service = get_priority_service()
