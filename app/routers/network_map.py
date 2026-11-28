"""Combined map endpoint returning a GeoJSON FeatureCollection (SIMULATED data)."""

from fastapi import APIRouter, Depends, Query

from app.core.auth_deps import get_current_user
from app.schemas.network import ZONE_ID_PATTERN, AssetStatus, MapCollection
from app.services.network import network_service

router = APIRouter(prefix="/network", tags=["network map"], dependencies=[Depends(get_current_user)])


@router.get("/map", response_model=MapCollection)
def get_network_map(
    zone_id: str | None = Query(default=None, pattern=ZONE_ID_PATTERN, examples=["ZN-01"]),
    status: AssetStatus | None = Query(default=None, description="Applied to zones, pipelines and nodes"),
) -> dict:
    return network_service.map_collection(zone_id=zone_id, status=status)
