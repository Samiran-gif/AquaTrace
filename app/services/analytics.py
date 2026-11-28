"""Read-only operational analytics (SIMULATED data).

This layer only aggregates output from existing services (network, sensors, detections,
priorities, inspections). It never changes detection rules, scoring or inspection state.

Insights are deterministic templates driven by explicit thresholds. They describe what the
data shows; they make no causal, leak or predictive claims.
"""

from collections import Counter
from datetime import datetime, timedelta

from app.core.errors import InvalidQueryError
from app.detection.engine import ANOMALY_TYPES, SEVERITIES
from app.services.detection import DetectionService, detection_service
from app.services.inspections import STATUSES, InspectionService, inspection_service
from app.services.network import NetworkService, network_service
from app.services.priority import CATEGORIES as PRIORITY_CATS
from app.services.priority import PriorityService, priority_service
from app.services.sensors import SensorService, sensor_service, to_utc

SIMULATED_NOTE = (
    "All figures are derived from a SIMULATED dataset (fictional network and generated sensor "
    "readings). They are not measurements of any real utility system."
)
READING_QUALITIES = ("good", "suspect", "bad", "missing")
TREND_BUCKETS = ("day",)
MAX_TREND_RANGE = timedelta(days=31)

# Insight thresholds (prototype settings, documented; not calibrated against real data).
ZONE_DETECTION_SHARE_HIGHLIGHT = 0.5   # a zone holding >= 50% of all detections is highlighted
ZONE_DETECTION_MIN_TOTAL = 4           # no concentration insight unless at least this many detections exist\nZONE_DETECTION_MIN_TOTAL = 4           # no concentration insight unless at least this many detections exist
MISSING_SHARE_WARNING = 0.02           # >= 2% missing readings in a sensor triggers a data-quality insight
SUSPECT_SHARE_WARNING = 0.01           # >= 1% suspect readings in a sensor triggers a data-quality insight


class AnalyticsService:
    def __init__(
        self,
        network: NetworkService | None = None,
        sensors: SensorService | None = None,
        detections: DetectionService | None = None,
        priorities: PriorityService | None = None,
        inspections: InspectionService | None = None,
    ) -> None:
        self._net = network or network_service
        self._sensors = sensors or sensor_service
        self._det = detections or detection_service
        self._pri = priorities or priority_service
        self._insp = inspections or inspection_service

    # ---- shared aggregates ---------------------------------------------------------
    def _zone_ids(self) -> list[str]:
        return sorted(z["id"] for z in self._net.list_zones())

    def _sensor_rows(self) -> list[dict]:
        return list(self._sensors.data.sensors.values())

    def _readings(self, sensor_id: str | None = None) -> list[dict]:
        data = self._sensors.data
        ids = [sensor_id] if sensor_id else sorted(data.readings)
        return [r for sid in ids for r in data.readings[sid]]

    def _quality_counts(self, readings: list[dict]) -> dict[str, int]:
        c = Counter(r["quality"] for r in readings)
        return {q: c.get(q, 0) for q in READING_QUALITIES}

    def _detections(self) -> list[dict]:
        self._det._run()
        return self._det._detections

    def _issues(self) -> list[dict]:
        self._det._run()
        return self._det._issues

    def _priority_rows(self) -> list[dict]:
        return self._pri.list_priorities(limit=500)["items"]

    def _tasks(self) -> list[dict]:
        return self._insp.list(limit=500)["items"]

    # ---- overview ------------------------------------------------------------------
    def overview(self) -> dict:
        nodes = self._net.list_nodes()
        pipes = self._net.list_pipelines()
        zones = self._net.list_zones()
        sensors = self._sensor_rows()
        readings = self._readings()
        dets = self._detections()
        pri = self._priority_rows()
        tasks = self._tasks()

        sensor_status = Counter(s["status"] for s in sensors)
        sensor_type = Counter(s["sensor_type"] for s in sensors)
        anomaly_type = Counter(d["anomaly_type"] for d in dets)
        severity = Counter(d["severity"] for d in dets)
        method = Counter(d["method"] for d in dets)
        category = Counter(r["priority_category"] for r in pri)
        task_status = Counter(t["status"] for t in tasks)

        return {
            "assets": {
                "nodes": len(nodes),
                "pipelines": len(pipes),
                "total": len(nodes) + len(pipes),
            },
            "zones": {"total": len(zones)},
            "sensors": {
                "total": len(sensors),
                "by_type": {k: sensor_type.get(k, 0) for k in ("flow", "pressure")},
                "by_status": {k: sensor_status.get(k, 0) for k in
                              ("operational", "degraded", "maintenance", "offline")},
            },
            "readings": {
                "total": len(readings),
                "by_quality": self._quality_counts(readings),
                "usable_share": round(self._quality_counts(readings)["good"] / len(readings), 4)
                if readings else None,
            },
            "anomalies": {
                "total": len(dets),
                "by_type": {k: anomaly_type.get(k, 0) for k in ANOMALY_TYPES},
                "by_severity": {k: severity.get(k, 0) for k in SEVERITIES},
                "by_method": {k: method.get(k, 0) for k in ("rule", "robust_z")},
                "data_quality_issues": len(self._issues()),
            },
            "priorities": {
                "total_assets": len(pri),
                "by_category": {k: category.get(k, 0) for k in PRIORITY_CATS},
            },
            "inspections": {
                "total": len(tasks),
                "by_status": {k: task_status.get(k, 0) for k in STATUSES},
            },
            "engine": {
                "detection_config_fingerprint": self._det.config_info["config_fingerprint"],
                "priority_config_fingerprint": self._pri.config_info["priority_config_fingerprint"],
            },
            "generated_from": "simulated",
            "note": SIMULATED_NOTE,
            "data_source": "simulated",
        }

    # ---- zones ----------------------------------------------------------------------
    def _zone_block(self, zone_id: str) -> dict:
        nodes = [n for n in self._net.list_nodes(zone_id=zone_id)]
        pipes = [p for p in self._net.list_pipelines(zone_id=zone_id)]
        sensors = [s for s in self._sensor_rows() if s["zone_id"] == zone_id]
        sensor_ids = {s["sensor_id"] for s in sensors}
        readings = [r for r in self._readings() if r["zone_id"] == zone_id]
        dets = [d for d in self._detections() if d["zone_id"] == zone_id]
        issues = [i for i in self._issues() if i["zone_id"] == zone_id]
        pri = [p for p in self._priority_rows() if p["zone_id"] == zone_id]
        tasks = [t for t in self._tasks() if t["zone_id"] == zone_id]

        assets = len(nodes) + len(pipes)
        asset_ids = {n["id"] for n in nodes} | {p["id"] for p in pipes}
        covered = {s["asset_id"] for s in sensors if s["asset_id"] in asset_ids}
        return {
            "assets": {"nodes": len(nodes), "pipelines": len(pipes), "total": assets},
            "sensors": {
                "total": len(sensors),
                "by_type": {k: sum(1 for s in sensors if s["sensor_type"] == k) for k in ("flow", "pressure")},
                "by_status": {k: sum(1 for s in sensors if s["status"] == k)
                              for k in ("operational", "degraded", "maintenance", "offline")},
                "assets_with_sensor": len(covered),
                "coverage_share": round(len(covered) / assets, 4) if assets else None,
            },
            "readings": {
                "total": len(readings),
                "by_quality": self._quality_counts(readings),
                "usable_share": round(self._quality_counts(readings)["good"] / len(readings), 4)
                if readings else None,
            },
            "anomalies": {
                "total": len(dets),
                "by_type": {k: sum(1 for d in dets if d["anomaly_type"] == k) for k in ANOMALY_TYPES},
                "by_severity": {k: sum(1 for d in dets if d["severity"] == k) for k in SEVERITIES},
                "data_quality_issues": len(issues),
            },
            "priorities": {
                "total_assets": len(pri),
                "by_category": {k: sum(1 for p in pri if p["priority_category"] == k) for k in PRIORITY_CATS},
                "inspection_candidates": sum(1 for p in pri if p["is_inspection_candidate"]),
            },
            "inspections": {
                "total": len(tasks),
                "by_status": {k: sum(1 for t in tasks if t["status"] == k) for k in STATUSES},
            },
            "_dets": dets,
        }

    @staticmethod
    def _public_zone(block: dict) -> dict:
        return {k: v for k, v in block.items() if not k.startswith("_")}

    def zones(self) -> dict:
        items = []
        for zid in self._zone_ids():
            block = self._zone_block(zid)
            items.append({"zone_id": zid, **self._public_zone(block)})
        return {"items": items, "count": len(items), "generated_from": "simulated",
                "note": SIMULATED_NOTE, "data_source": "simulated"}

    def zone(self, zone_id: str, recent_limit: int = 10) -> dict:
        self._sensors._check_zone(zone_id)
        block = self._zone_block(zone_id)
        recent = sorted(block["_dets"], key=lambda d: (d["timestamp"], d["detection_id"]), reverse=True)
        recent = [
            {"detection_id": d["detection_id"], "sensor_id": d["sensor_id"], "asset_id": d["asset_id"],
             "anomaly_type": d["anomaly_type"], "severity": d["severity"], "timestamp": d["timestamp"]}
            for d in recent[:recent_limit]
        ]
        return {
            "zone_id": zone_id,
            **self._public_zone(block),
            "recent_detections": recent,
            "generated_from": "simulated",
            "note": SIMULATED_NOTE,
            "data_source": "simulated",
        }

    # ---- trends ---------------------------------------------------------------------
    def trends(self, *, start=None, end=None, zone_id=None, sensor_id=None, bucket="day") -> dict:
        if bucket not in TREND_BUCKETS:
            raise InvalidQueryError(f"bucket must be one of {list(TREND_BUCKETS)}")
        if zone_id is not None:
            self._sensors._check_zone(zone_id)
        if sensor_id is not None:
            self._sensors._check_sensor(sensor_id)
        start, end = self._sensors._check_time_range(start, end)
        if start and end and end - start > MAX_TREND_RANGE:
            raise InvalidQueryError(f"Trend range must not exceed {MAX_TREND_RANGE.days} days")

        def in_range(ts: datetime) -> bool:
            return (start is None or ts >= start) and (end is None or ts <= end)

        def day(ts: datetime) -> str:
            return to_utc(ts).date().isoformat()

        dets = [d for d in self._detections()
                if (zone_id is None or d["zone_id"] == zone_id)
                and (sensor_id is None or d["sensor_id"] == sensor_id)
                and in_range(d["timestamp"])]

        readings = [r for r in self._readings(sensor_id)
                    if (zone_id is None or r["zone_id"] == zone_id) and in_range(r["timestamp"])]
        tasks = [t for t in self._tasks()
                 if (zone_id is None or t["zone_id"] == zone_id)]

        anomaly_days: dict[str, Counter] = {}
        for d in dets:
            anomaly_days.setdefault(day(d["timestamp"]), Counter())[d["anomaly_type"]] += 1
        reading_days: dict[str, Counter] = {}
        for r in readings:
            reading_days.setdefault(day(r["timestamp"]), Counter())[r["quality"]] += 1

        anomaly_series = [
            {"period": p, "total": sum(c.values()), "by_type": {k: c.get(k, 0) for k in ANOMALY_TYPES}}
            for p, c in sorted(anomaly_days.items())
        ]
        reading_series = [
            {"period": p, "total": sum(c.values()), "by_quality": {k: c.get(k, 0) for k in READING_QUALITIES},
             "usable_share": round(c.get("good", 0) / sum(c.values()), 4) if sum(c.values()) else None}
            for p, c in sorted(reading_days.items())
        ]

        completed = [t for t in tasks if t["completed_at"] is not None and in_range(t["completed_at"])]
        completion_days: dict[str, int] = {}
        for t in completed:
            completion_days[day(t["completed_at"])] = completion_days.get(day(t["completed_at"]), 0) + 1
        completion_series = [{"period": p, "completed": n} for p, n in sorted(completion_days.items())]

        return {
            "bucket": bucket,
            "range": {"start": start.isoformat() if start else None,
                      "end": end.isoformat() if end else None},
            "filters": {"zone_id": zone_id, "sensor_id": sensor_id},
            "anomaly_trend": anomaly_series,
            "reading_quality_trend": reading_series,
            "inspection_completion_trend": {
                "series": completion_series,
                "total_completed_in_range": len(completed),
                "note": "Counts tasks by completion date (UTC). Empty when no tasks have been completed.",
            },
            "generated_from": "simulated",
            "note": SIMULATED_NOTE,
            "data_source": "simulated",
        }

    # ---- insights -------------------------------------------------------------------
    def insights(self) -> dict:
        zones = self._zones_raw()
        total_dets = sum(z["anomalies"]["total"] for z in zones)
        items: list[dict] = []

        # 1. Zones with a disproportionate share of detections.
        if total_dets >= ZONE_DETECTION_MIN_TOTAL:
            for z in zones:
                share = z["anomalies"]["total"] / total_dets
                if share >= ZONE_DETECTION_SHARE_HIGHLIGHT and z["anomalies"]["total"] > 0:
                    items.append(self._insight(
                        "zone_detection_concentration", "info", z["zone_id"],
                        f"{z['zone_id']} holds {z['anomalies']['total']} of {total_dets} sensor-level detections "
                        f"({share:.0%}), a comparative count on simulated data; not evidence of a cause.",                        {"zone_id": z["zone_id"], "detections": z["anomalies"]["total"],
                         "total_detections": total_dets, "share": round(share, 4),
                         "min_total": ZONE_DETECTION_MIN_TOTAL,
                         "threshold_share": ZONE_DETECTION_SHARE_HIGHLIGHT}))

        # 2. Zones with higher-priority assets (comparative, not absolute).
        for z in zones:
            pc = z["priorities"]["by_category"]
            elevated = pc["critical"] + pc["high"] + pc["moderate"]
            if elevated:
                items.append(self._insight(
                    "zone_priority_elevated", "info", z["zone_id"],
                    f"{z['zone_id']} has {elevated} asset(s) in the critical, high or moderate categories "
                    f"(relative triage ordering, simulated).",
                    {"zone_id": z["zone_id"], "critical": pc["critical"], "high": pc["high"],
                     "moderate": pc["moderate"]}))

        # 3. Data-quality limitations per sensor.
        for sensor in sorted(self._sensor_rows(), key=lambda s: s["sensor_id"]):
            rs = self._readings(sensor["sensor_id"])
            if not rs:
                continue
            q = self._quality_counts(rs)
            missing_share = q["missing"] / len(rs)
            suspect_share = q["suspect"] / len(rs)
            if missing_share >= MISSING_SHARE_WARNING:
                items.append(self._insight(
                    "data_quality_missing", "warning", sensor["sensor_id"],
                    f"{sensor['sensor_id']} has {q['missing']} missing readings ({missing_share:.1%}); "
                    "missing readings are excluded and are not treated as evidence.",
                    {"sensor_id": sensor["sensor_id"], "missing": q["missing"], "share": round(missing_share, 4),
                     "threshold_share": MISSING_SHARE_WARNING}))
            if suspect_share >= SUSPECT_SHARE_WARNING:
                items.append(self._insight(
                    "data_quality_suspect", "warning", sensor["sensor_id"],
                    f"{sensor['sensor_id']} has {q['suspect']} suspect readings ({suspect_share:.1%}); "
                    "suspect readings are excluded from evidence by default.",
                    {"sensor_id": sensor["sensor_id"], "suspect": q["suspect"], "share": round(suspect_share, 4),
                     "threshold_share": SUSPECT_SHARE_WARNING}))

        # 4. Sensors that are not operational.
        for sensor in sorted(self._sensor_rows(), key=lambda s: s["sensor_id"]):
            if sensor["status"] != "operational":
                items.append(self._insight(
                    "sensor_status", "warning", sensor["sensor_id"],
                    f"{sensor['sensor_id']} reports status '{sensor['status']}'; its readings should be "
                    "interpreted with that in mind.",
                    {"sensor_id": sensor["sensor_id"], "status": sensor["status"]}))

        # 5. Assets with insufficient evidence.
        pri = self._priority_rows()
        insufficient = sorted(p["asset_id"] for p in pri if p["priority_category"] == "insufficient_evidence")
        if insufficient:
            items.append(self._insight(
                "insufficient_evidence_assets", "info", None,
                f"{len(insufficient)} asset(s) have insufficient usable readings for a priority score; "
                "they are not scored as risky.",
                {"count": len(insufficient), "asset_ids": insufficient}))

        # 6. Inspection workflow state.
        tasks = self._tasks()
        if not tasks:
            items.append(self._insight(
                "no_inspection_tasks", "info", None,
                "No inspection tasks exist yet. Tasks are created manually or from prioritised assets.",
                {"total": 0}))
        else:
            open_count = sum(1 for t in tasks if t["status"] in ("open", "assigned", "in_progress"))
            items.append(self._insight(
                "inspection_workload", "info", None,
                f"{open_count} of {len(tasks)} inspection task(s) are active (open, assigned or in progress).",
                {"active": open_count, "total": len(tasks)}))

        order = {"warning": 0, "info": 1}
        items.sort(key=lambda i: (order[i["level"]], i["rule"], i["subject"] or ""))
        return {
            "count": len(items),
            "items": items,
            "limitations": [
                "Simulated dataset: all insights describe fictional data.",
                "Insights are rule-based summaries of existing records. They are not causal findings.",
                "Detections are sensor-level observations. They do not confirm leaks or failures.",
                "No predictive or forecasting claims are made.",
            ],
            "thresholds": {
                "zone_detection_share": ZONE_DETECTION_SHARE_HIGHLIGHT,
                "missing_share": MISSING_SHARE_WARNING,
                "suspect_share": SUSPECT_SHARE_WARNING,
            },
            "generated_from": "simulated",
            "data_source": "simulated",
        }

    @staticmethod
    def _insight(rule: str, level: str, subject: str | None, text: str, evidence: dict) -> dict:
        return {"rule": rule, "level": level, "subject": subject, "text": text, "evidence": evidence,
                "data_source": "simulated"}

    def _zones_raw(self) -> list[dict]:
        out = []
        for zid in self._zone_ids():
            block = self._zone_block(zid)
            out.append({"zone_id": zid, **self._public_zone(block)})
        return out


analytics_service = AnalyticsService()
