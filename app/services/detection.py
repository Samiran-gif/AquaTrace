"""Detection query service (SIMULATED data). Routers call this; no logic lives in routes.

Detections and data-quality issues are computed deterministically from the simulated sensor dataset
and persisted in SQLite (when using the default DB-backed sensor service and default config).
"""

from collections import Counter
from datetime import datetime, timezone
from functools import lru_cache

from sqlalchemy import delete, func
from sqlmodel import select

from app.core.errors import InvalidQueryError, NotFoundError
from app.db.codec import from_db_utc, to_db_utc
from app.db.database import db
from app.db.models import DataQualityIssueRow, DetectionRow
from app.detection.config import DEFAULT_CONFIG, DetectionConfig, config_fingerprint
from app.detection.engine import ANOMALY_TYPES, ENGINE_VERSION, METHODS, SEVERITIES, evaluate_sensor
from app.services.sensors import MAX_LIMIT, MAX_RANGE, SensorService, sensor_service, to_utc

DEFAULT_LIMIT = 100
SEVERITY_ORDER = {"high": 0, "medium": 1, "low": 2}


def _row_to_detection(row: DetectionRow) -> dict:
    return {
        "detection_id": row.id,
        "sensor_id": row.sensor_id,
        "asset_id": row.asset_id,
        "zone_id": row.zone_id,
        "scope": row.scope,
        "timestamp": from_db_utc(row.timestamp),
        "anomaly_type": row.anomaly_type,
        "severity": row.severity,
        "method": row.method,
        "score": row.score,
        "observed_value": row.observed_value,
        "unit": row.unit,
        "baseline": dict(row.baseline),
        "explanation": row.explanation,
        "data_quality": row.data_quality,
        "data_source": row.data_source,
        "needs_inspection": row.needs_inspection,
        "persistent": row.persistent,
        "run_length": row.run_length,
        "run_start": from_db_utc(row.run_start),
        "run_end": from_db_utc(row.run_end),
    }


def _row_to_issue(row: DataQualityIssueRow) -> dict:
    return {
        "issue_id": row.id,
        "sensor_id": row.sensor_id,
        "asset_id": row.asset_id,
        "zone_id": row.zone_id,
        "timestamp": from_db_utc(row.timestamp),
        "quality": row.quality,
        "issue": row.issue,
        "excluded_from_evidence": row.excluded_from_evidence,
        "data_source": row.data_source,
    }


class DetectionService:
    def __init__(self, sensors: SensorService | None = None, config: DetectionConfig = DEFAULT_CONFIG) -> None:
        self._use_db = sensors is None and config == DEFAULT_CONFIG
        self._sensors = sensors or sensor_service
        self._config = config
        self._detections: list[dict] | None = None
        self._issues: list[dict] | None = None

    # ---- computation & persistence ----------------------------------------------
    def _compute(self) -> tuple[list[dict], list[dict]]:
        detections: list[dict] = []
        issues: list[dict] = []
        data = self._sensors.data
        for sensor_id in sorted(data.sensors):  # sorted => deterministic order
            found, quality = evaluate_sensor(data.sensors[sensor_id], data.readings[sensor_id], self._config)
            detections.extend(found)
            issues.extend(quality)
        detections.sort(key=lambda d: (d["timestamp"], d["sensor_id"], d["detection_id"]))
        return detections, issues

    def _persist(self, detections: list[dict], issues: list[dict]) -> None:
        fp = config_fingerprint(self._config)
        with db.session() as session:
            try:
                session.exec(delete(DetectionRow))
                session.exec(delete(DataQualityIssueRow))
                for d in detections:
                    session.add(DetectionRow(
                        id=d["detection_id"],
                        sensor_id=d["sensor_id"],
                        asset_id=d["asset_id"],
                        zone_id=d["zone_id"],
                        scope=d["scope"],
                        timestamp=to_db_utc(d["timestamp"]),
                        anomaly_type=d["anomaly_type"],
                        severity=d["severity"],
                        method=d["method"],
                        score=d["score"],
                        observed_value=d["observed_value"],
                        unit=d["unit"],
                        baseline=dict(d["baseline"]),
                        explanation=d["explanation"],
                        data_quality=d["data_quality"],
                        data_source=d["data_source"],
                        needs_inspection=d["needs_inspection"],
                        persistent=d["persistent"],
                        run_length=d["run_length"],
                        run_start=to_db_utc(d["run_start"]) if d["run_start"] else None,
                        run_end=to_db_utc(d["run_end"]) if d["run_end"] else None,
                        engine_version=ENGINE_VERSION,
                        config_fingerprint=fp,
                    ))
                for i in issues:
                    session.add(DataQualityIssueRow(
                        id=i["issue_id"],
                        sensor_id=i["sensor_id"],
                        asset_id=i["asset_id"],
                        zone_id=i["zone_id"],
                        timestamp=to_db_utc(i["timestamp"]),
                        quality=i["quality"],
                        issue=i["issue"],
                        excluded_from_evidence=i["excluded_from_evidence"],
                        data_source=i["data_source"],
                        config_fingerprint=fp,
                    ))
                session.commit()
            except Exception:
                session.rollback()
                raise

    def _load_from_db(self) -> tuple[list[dict], list[dict]] | None:
        fp = config_fingerprint(self._config)
        with db.session() as session:
            det_count = session.exec(
                select(func.count()).select_from(DetectionRow).where(DetectionRow.config_fingerprint == fp)
            ).one()
            iss_count = session.exec(
                select(func.count()).select_from(DataQualityIssueRow).where(DataQualityIssueRow.config_fingerprint == fp)
            ).one()
            if det_count == 0 and iss_count == 0:
                return None
            det_rows = session.exec(
                select(DetectionRow)
                .where(DetectionRow.config_fingerprint == fp)
                .order_by(DetectionRow.timestamp, DetectionRow.sensor_id, DetectionRow.id)
            ).all()
            iss_rows = session.exec(
                select(DataQualityIssueRow)
                .where(DataQualityIssueRow.config_fingerprint == fp)
                .order_by(DataQualityIssueRow.sensor_id, DataQualityIssueRow.timestamp, DataQualityIssueRow.id)
            ).all()
            return [_row_to_detection(r) for r in det_rows], [_row_to_issue(r) for r in iss_rows]

    def _run(self, *, force_recompute: bool = False) -> None:
        if self._detections is not None and not force_recompute:
            return
        if not self._use_db:
            self._detections, self._issues = self._compute()
            return
        db.init()
        if not force_recompute:
            loaded = self._load_from_db()
            if loaded is not None:
                self._detections, self._issues = loaded
                return
        detections, issues = self._compute()
        self._persist(detections, issues)
        self._detections, self._issues = detections, issues

    def ensure_persisted(self) -> dict:
        """Ensure detections and quality issues are computed and persisted in SQLite."""
        if self._use_db:
            self.reset_cache()
        self._run()
        return {
            "detections": len(self._detections or []),
            "data_quality_issues": len(self._issues or []),
            **self.config_info,
        }

    def recompute(self) -> dict:
        """Recompute detections from current DB readings and replace persisted rows atomically."""
        self._run(force_recompute=True)
        return {
            "detections": len(self._detections or []),
            "data_quality_issues": len(self._issues or []),
            **self.config_info,
        }

    def reset_cache(self) -> None:
        """Clear in-process cache so the next read reloads from SQLite."""
        self._detections = None
        self._issues = None

    @property
    def config_info(self) -> dict:
        return {"engine_version": ENGINE_VERSION, "config_fingerprint": config_fingerprint(self._config)}

    # ---- validation -------------------------------------------------------------
    def _check_filters(self, zone_id, sensor_id, anomaly_type, severity, method, start, end) -> tuple:
        if zone_id is not None:
            self._sensors._check_zone(zone_id)
        if sensor_id is not None:
            self._sensors._check_sensor(sensor_id)
        if anomaly_type is not None and anomaly_type not in ANOMALY_TYPES:
            raise InvalidQueryError(f"anomaly_type must be one of {list(ANOMALY_TYPES)}")
        if severity is not None and severity not in SEVERITIES:
            raise InvalidQueryError(f"severity must be one of {list(SEVERITIES)}")
        if method is not None and method not in METHODS:
            raise InvalidQueryError(f"detection_method must be one of {list(METHODS)}")
        return self._sensors._check_time_range(start, end)

    # ---- filtering ----------------------------------------------------------------
    def _filtered(self, *, zone_id=None, sensor_id=None, anomaly_type=None, severity=None,
                  method=None, start=None, end=None) -> list[dict]:
        self._run()
        start, end = self._check_filters(zone_id, sensor_id, anomaly_type, severity, method, start, end)
        rows = []
        for d in self._detections:
            if zone_id and d["zone_id"] != zone_id:
                continue
            if sensor_id and d["sensor_id"] != sensor_id:
                continue
            if anomaly_type and d["anomaly_type"] != anomaly_type:
                continue
            if severity and d["severity"] != severity:
                continue
            if method and d["method"] != method:
                continue
            if start and d["timestamp"] < start:
                continue
            if end and d["timestamp"] > end:
                continue
            rows.append(d)
        return rows

    # ---- public API ---------------------------------------------------------------
    def list_detections(self, *, zone_id=None, sensor_id=None, anomaly_type=None, severity=None,
                        method=None, start=None, end=None, limit=DEFAULT_LIMIT, offset=0) -> dict:
        self._sensors._check_paging(limit, offset)
        rows = self._filtered(zone_id=zone_id, sensor_id=sensor_id, anomaly_type=anomaly_type,
                              severity=severity, method=method, start=start, end=end)
        page = [dict(d) for d in rows[offset: offset + limit]]
        return {"items": page, "count": len(page), "total": len(rows), "limit": limit, "offset": offset,
                **self.config_info, "data_source": "simulated"}

    def zone_detections(self, *, zone_id: str, **filters) -> dict:
        self._sensors._check_zone(zone_id)
        result = self.list_detections(zone_id=zone_id, **filters)
        result["zone_id"] = zone_id
        result["scope_note"] = "Sensor-level detections located in this zone. No zone-level leak conclusion is made."
        return result

    def get_detection(self, detection_id: str) -> dict:
        self._run()
        for d in self._detections:
            if d["detection_id"] == detection_id:
                return dict(d)
        raise NotFoundError(f"Detection {detection_id} not found")

    def summary(self, *, zone_id=None, sensor_id=None, anomaly_type=None, severity=None,
                method=None, start=None, end=None) -> dict:
        rows = self._filtered(zone_id=zone_id, sensor_id=sensor_id, anomaly_type=anomaly_type,
                              severity=severity, method=method, start=start, end=end)
        self._run()
        issues = self._issues
        if zone_id:
            issues = [i for i in issues if i["zone_id"] == zone_id]
        if sensor_id:
            issues = [i for i in issues if i["sensor_id"] == sensor_id]
        if start:
            issues = [i for i in issues if i["timestamp"] >= start]
        if end:
            issues = [i for i in issues if i["timestamp"] <= end]

        def counts(key: str, order: list[str]) -> dict[str, int]:
            c = Counter(d[key] for d in rows)
            return {k: c.get(k, 0) for k in order}

        zones = Counter(d["zone_id"] for d in rows)
        sensors = Counter(d["sensor_id"] for d in rows)
        zone_sensors: dict[str, set] = {}
        for d in rows:
            zone_sensors.setdefault(d["zone_id"], set()).add(d["sensor_id"])

        return {
            "total_detections": len(rows),
            "by_severity": counts("severity", list(SEVERITIES)),
            "by_anomaly_type": counts("anomaly_type", list(ANOMALY_TYPES)),
            "by_method": counts("method", list(METHODS)),
            "needs_inspection": sum(1 for d in rows if d["needs_inspection"]),
            "persistent": sum(1 for d in rows if d["persistent"]),
            "affected_zones": [
                {"zone_id": z, "detection_count": zones[z], "sensor_count": len(zone_sensors[z])}
                for z in sorted(zones)
            ],
            "affected_sensors": [
                {"sensor_id": s, "detection_count": sensors[s]} for s in sorted(sensors)
            ],
            "data_quality": {
                "total_issues": len(issues),
                "excluded_from_evidence": sum(1 for i in issues if i["excluded_from_evidence"]),
                "by_issue": dict(sorted(Counter(i["issue"] for i in issues).items())),
                "by_sensor": dict(sorted(Counter(i["sensor_id"] for i in issues).items())),
            },
            "scope_note": "All detections are sensor-level observations on SIMULATED data. "
                          "They are not confirmed physical leaks and carry no leak locations.",
            **self.config_info,
            "data_source": "simulated",
        }


@lru_cache(maxsize=1)
def get_detection_service() -> DetectionService:
    return DetectionService()


detection_service = get_detection_service()
