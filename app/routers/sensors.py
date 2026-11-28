"""Sensor endpoints (SIMULATED data)."""

from datetime import datetime

from fastapi import APIRouter, Depends, Path, Query

from app.core.auth_deps import get_current_user
from app.schemas.sensors import (
    ASSET_ID_PATTERN,
    SENSOR_ID_PATTERN,
    PagedReadings,
    ReadingQuality,
    ReadingRead,
    SensorList,
    SensorRead,
    SensorType,
    SortOrder,
)
from app.services.sensors import DEFAULT_LIMIT, MAX_LIMIT, sensor_service

router = APIRouter(prefix="/sensors", tags=["sensors"], dependencies=[Depends(get_current_user)])


@router.get("", response_model=SensorList)
def list_sensors(
    zone_id: str | None = Query(default=None, pattern=r"^ZN-\d{2}$", examples=["ZN-01"]),
    sensor_type: SensorType | None = Query(default=None),
    asset_id: str | None = Query(default=None, pattern=ASSET_ID_PATTERN, examples=["ND-001"]),
) -> dict:
    items = sensor_service.list_sensors(zone_id=zone_id, sensor_type=sensor_type, asset_id=asset_id)
    return {"items": items, "count": len(items)}


@router.get("/{sensor_id}", response_model=SensorRead)
def get_sensor(sensor_id: str = Path(pattern=SENSOR_ID_PATTERN, examples=["SN-PR-001"])) -> dict:
    return sensor_service.get_sensor(sensor_id)


@router.get("/{sensor_id}/readings", response_model=PagedReadings)
def sensor_readings(
    sensor_id: str = Path(pattern=SENSOR_ID_PATTERN, examples=["SN-PR-001"]),
    start_time: datetime | None = Query(default=None, description="ISO 8601; inclusive"),
    end_time: datetime | None = Query(default=None, description="ISO 8601; inclusive"),
    quality: ReadingQuality | None = Query(default=None),
    sort: SortOrder = Query(default=SortOrder.asc, description="Sort by timestamp"),
    limit: int = Query(default=DEFAULT_LIMIT, ge=1, le=MAX_LIMIT),
    offset: int = Query(default=0, ge=0),
) -> dict:
    return sensor_service.sensor_readings(
        sensor_id, start=start_time, end=end_time, quality=quality.value if quality else None,
        sort=sort.value, limit=limit, offset=offset,
    )
