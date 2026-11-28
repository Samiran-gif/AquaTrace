"""Pipeline endpoints (SIMULATED data)."""

from fastapi import APIRouter, Depends, Path, Query

from app.core.auth_deps import get_current_user
from app.schemas.network import (
    PIPELINE_ID_PATTERN,
    ZONE_ID_PATTERN,
    AssetStatus,
    ListResponse,
    PipeMaterial,
    PipelineRead,
)
from app.services.network import network_service

router = APIRouter(prefix="/pipelines", tags=["pipelines"], dependencies=[Depends(get_current_user)])


@router.get("", response_model=ListResponse[PipelineRead])
def list_pipelines(
    zone_id: str | None = Query(default=None, pattern=ZONE_ID_PATTERN, examples=["ZN-01"]),
    status: AssetStatus | None = Query(default=None, description="Filter by pipeline status"),
    material: PipeMaterial | None = Query(default=None, description="Filter by pipe material"),
) -> dict:
    items = network_service.list_pipelines(zone_id=zone_id, status=status, material=material)
    return {"items": items, "count": len(items)}


@router.get("/{pipeline_id}", response_model=PipelineRead)
def get_pipeline(pipeline_id: str = Path(pattern=PIPELINE_ID_PATTERN, examples=["PL-001"])) -> dict:
    return network_service.get_pipeline(pipeline_id)
