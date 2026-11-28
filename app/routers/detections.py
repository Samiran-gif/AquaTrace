"""Detection endpoints (SIMULATED data). Results are sensor-level observations only.

Route order matters: /detections/summary is declared before /detections/{detection_id}.
"""

from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, Path, Query

from app.core.auth_deps import get_current_user
from app.schemas.detections import Detection, DetectionList, DetectionSummary, ZoneDetectionList
from app.schemas.network import ZONE_ID_PATTERN
from app.schemas.sensors import SENSOR_ID_PATTERN
from app.services.detection import DEFAULT_LIMIT, detection_service
from app.services.sensors import MAX_LIMIT

router = APIRouter(tags=["detections"], dependencies=[Depends(get_current_user)])

AnomalyType = Literal["pressure_low", "pressure_high", "flow_surge", "flow_deviation",
                      "zero_flow", "statistical_outlier"]
Severity = Literal["low", "medium", "high"]
DetectionMethod = Literal["rule", "robust_z"]
DETECTION_ID_PATTERN = r"^DT-SN-(PR|FL)-\d{3}-\d{4}$"

_ZONE = Query(default=None, pattern=ZONE_ID_PATTERN, examples=["ZN-01"])
_SENSOR = Query(default=None, pattern=SENSOR_ID_PATTERN, examples=["SN-FL-001"])


def _filters(sensor_id, anomaly_type, severity, detection_method, start_time, end_time) -> dict:
    return dict(sensor_id=sensor_id, anomaly_type=anomaly_type, severity=severity,
                method=detection_method, start=start_time, end=end_time)


@router.get("/detections", response_model=DetectionList)
def list_detections(
    zone_id: str | None = _ZONE,
    sensor_id: str | None = _SENSOR,
    anomaly_type: AnomalyType | None = Query(default=None),
    severity: Severity | None = Query(default=None),
    detection_method: DetectionMethod | None = Query(default=None),
    start_time: datetime | None = Query(default=None, description="ISO 8601; inclusive"),
    end_time: datetime | None = Query(default=None, description="ISO 8601; inclusive"),
    limit: int = Query(default=DEFAULT_LIMIT, ge=1, le=MAX_LIMIT),
    offset: int = Query(default=0, ge=0),
) -> dict:
    return detection_service.list_detections(
        limit=limit, offset=offset, zone_id=zone_id,
        **_filters(sensor_id, anomaly_type, severity, detection_method, start_time, end_time))


@router.get("/detections/summary", response_model=DetectionSummary)
def detections_summary(
    zone_id: str | None = _ZONE,
    sensor_id: str | None = _SENSOR,
    anomaly_type: AnomalyType | None = Query(default=None),
    severity: Severity | None = Query(default=None),
    detection_method: DetectionMethod | None = Query(default=None),
    start_time: datetime | None = Query(default=None, description="ISO 8601; inclusive"),
    end_time: datetime | None = Query(default=None, description="ISO 8601; inclusive"),
) -> dict:
    return detection_service.summary(
        zone_id=zone_id, **_filters(sensor_id, anomaly_type, severity, detection_method, start_time, end_time))


@router.get("/detections/{detection_id}", response_model=Detection)
def get_detection(detection_id: str = Path(pattern=DETECTION_ID_PATTERN, examples=["DT-SN-FL-001-0200"])) -> dict:
    return detection_service.get_detection(detection_id)


@router.get("/zones/{zone_id}/detections", response_model=ZoneDetectionList)
def zone_detections(
    zone_id: str = Path(pattern=ZONE_ID_PATTERN, examples=["ZN-01"]),
    sensor_id: str | None = _SENSOR,
    anomaly_type: AnomalyType | None = Query(default=None),
    severity: Severity | None = Query(default=None),
    detection_method: DetectionMethod | None = Query(default=None),
    start_time: datetime | None = Query(default=None, description="ISO 8601; inclusive"),
    end_time: datetime | None = Query(default=None, description="ISO 8601; inclusive"),
    limit: int = Query(default=DEFAULT_LIMIT, ge=1, le=MAX_LIMIT),
    offset: int = Query(default=0, ge=0),
) -> dict:
    return detection_service.zone_detections(
        zone_id=zone_id, limit=limit, offset=offset,
        **_filters(sensor_id, anomaly_type, severity, detection_method, start_time, end_time))
