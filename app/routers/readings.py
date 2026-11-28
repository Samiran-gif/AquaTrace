"""Reading endpoints: global query and per-zone latest readings (SIMULATED data)."""

from datetime import datetime

from fastapi import APIRouter, Depends, Path, Query

from app.core.auth_deps import get_current_user
from app.schemas.sensors import (
    ASSET_ID_PATTERN,
    SENSOR_ID_PATTERN,
    LatestReadingsResponse,
    PagedReadings,
    ReadingQuality,
    SensorType,
    SortOrder,
)
from app.services.sensors import DEFAULT_LIMIT, MAX_LIMIT, sensor_service

router = APIRouter(tags=["readings"], dependencies=[Depends(get_current_user)])


@router.get("/readings", response_model=PagedReadings)
def list_readings(
    sensor_id: str | None = Query(default=None, pattern=SENSOR_ID_PATTERN, examples=["SN-FL-001"]),
    zone_id: str | None = Query(default=None, pattern=r"^ZN-\d{2}$", examples=["ZN-01"]),
    sensor_type: SensorType | None = Query(default=None),
    asset_id: str | None = Query(default=None, pattern=ASSET_ID_PATTERN, examples=["PL-001"]),
    start_time: datetime | None = Query(default=None, description="ISO 8601; inclusive"),
    end_time: datetime | None = Query(default=None, description="ISO 8601; inclusive"),
    quality: ReadingQuality | None = Query(default=None),
    sort: SortOrder = Query(default=SortOrder.asc, description="Sort by timestamp"),
    limit: int = Query(default=DEFAULT_LIMIT, ge=1, le=MAX_LIMIT),
    offset: int = Query(default=0, ge=0),
) -> dict:
    return sensor_service.query_readings(
        sensor_id=sensor_id, zone_id=zone_id, sensor_type=sensor_type.value if sensor_type else None,
        asset_id=asset_id, start=start_time, end=end_time,
        quality=quality.value if quality else None, sort=sort.value, limit=limit, offset=offset,
    )


@router.get("/zones/{zone_id}/readings/latest", response_model=LatestReadingsResponse)
def latest_zone_readings(
    zone_id: str = Path(pattern=r"^ZN-\d{2}$", examples=["ZN-01"]),
    sensor_type: SensorType | None = Query(default=None),
) -> dict:
    return sensor_service.latest_for_zone(zone_id, sensor_type=sensor_type.value if sensor_type else None)
