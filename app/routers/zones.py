"""Zone endpoints (SIMULATED data)."""

from fastapi import APIRouter, Depends, Path, Query

from app.core.auth_deps import get_current_user
from app.schemas.network import ZONE_ID_PATTERN, AssetStatus, ListResponse, ZoneRead
from app.services.network import network_service

router = APIRouter(prefix="/zones", tags=["zones"], dependencies=[Depends(get_current_user)])


@router.get("", response_model=ListResponse[ZoneRead])
def list_zones(
    status: AssetStatus | None = Query(default=None, description="Filter by zone status"),
) -> dict:
    items = network_service.list_zones(status=status)
    return {"items": items, "count": len(items)}


@router.get("/{zone_id}", response_model=ZoneRead)
def get_zone(zone_id: str = Path(pattern=ZONE_ID_PATTERN, examples=["ZN-01"])) -> dict:
    return network_service.get_zone(zone_id)
