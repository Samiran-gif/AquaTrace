"""Detection query service (SIMULATED data). Routers call this; no logic lives in routes.

Detections are computed once per service instance from the shared simulated sensor dataset
and cached. The engine is deterministic, so the cached result is identical on every run.
"""

from collections import Counter
from datetime import datetime, timezone
from functools import lru_cache

from app.core.errors import InvalidQueryError, NotFoundError
from app.detection.config import DEFAULT_CONFIG, DetectionConfig, config_fingerprint
from app.detection.engine import ANOMALY_TYPES, ENGINE_VERSION, METHODS, SEVERITIES, evaluate_sensor
from app.services.sensors import MAX_LIMIT, MAX_RANGE, SensorService, sensor_service, to_utc

DEFAULT_LIMIT = 100
SEVERITY_ORDER = {"high": 0, "medium": 1, "low": 2}


class DetectionService:
    def __init__(self, sensors: SensorService | None = None, config: DetectionConfig = DEFAULT_CONFIG) -> None:
        self._sensors = sensors or sensor_service
        self._config = config
        self._detections: list[dict] | None = None
        self._issues: list[dict] | None = None

    # ---- computation ------------------------------------------------------------
    def _run(self) -> None:
        if self._detections is not None:
            return
        detections: list[dict] = []
        issues: list[dict] = []
        data = self._sensors.data
        for sensor_id in sorted(data.sensors):  # sorted => deterministic order
            found, quality = evaluate_sensor(data.sensors[sensor_id], data.readings[sensor_id], self._config)
            detections.extend(found)
            issues.extend(quality)
        detections.sort(key=lambda d: (d["timestamp"], d["sensor_id"], d["detection_id"]))
        self._detections, self._issues = detections, issues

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
