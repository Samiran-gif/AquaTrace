"""Analytics endpoints (SIMULATED data). Strictly read-only.

Route order matters: /analytics/zones is declared before /analytics/zones/{zone_id}.
"""

from datetime import datetime

from fastapi import APIRouter, Depends, Path, Query

from app.core.auth_deps import get_current_user
from app.schemas.analytics import Insights, Overview, ZoneDetail, ZoneList, Trends
from app.schemas.network import ZONE_ID_PATTERN
from app.schemas.sensors import SENSOR_ID_PATTERN
from app.services.analytics import analytics_service

router = APIRouter(prefix="/analytics", tags=["analytics"], dependencies=[Depends(get_current_user)])


@router.get("/overview", response_model=Overview)
def overview() -> dict:
    return analytics_service.overview()


@router.get("/zones", response_model=ZoneList)
def zones() -> dict:
    return analytics_service.zones()


@router.get("/zones/{zone_id}", response_model=ZoneDetail)
def zone(zone_id: str = Path(pattern=ZONE_ID_PATTERN, examples=["ZN-01"])) -> dict:
    return analytics_service.zone(zone_id)


@router.get("/trends", response_model=Trends)
def trends(
    start_time: datetime | None = Query(default=None, description="ISO 8601; inclusive"),
    end_time: datetime | None = Query(default=None, description="ISO 8601; inclusive"),
    zone_id: str | None = Query(default=None, pattern=ZONE_ID_PATTERN),
    sensor_id: str | None = Query(default=None, pattern=SENSOR_ID_PATTERN),
    bucket: str = Query(default="day"),
) -> dict:
    return analytics_service.trends(start=start_time, end=end_time, zone_id=zone_id,
                                    sensor_id=sensor_id, bucket=bucket)


@router.get("/insights", response_model=Insights)
def insights() -> dict:
    return analytics_service.insights()
