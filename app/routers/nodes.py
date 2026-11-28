"""Network node endpoints (SIMULATED data)."""

from fastapi import APIRouter, Depends, Path, Query

from app.core.auth_deps import get_current_user
from app.schemas.network import (
    NODE_ID_PATTERN,
    ZONE_ID_PATTERN,
    AssetStatus,
    ListResponse,
    NodeRead,
    NodeType,
)
from app.services.network import network_service

router = APIRouter(prefix="/nodes", tags=["nodes"], dependencies=[Depends(get_current_user)])


@router.get("", response_model=ListResponse[NodeRead])
def list_nodes(
    zone_id: str | None = Query(default=None, pattern=ZONE_ID_PATTERN, examples=["ZN-01"]),
    node_type: NodeType | None = Query(default=None, description="Filter by node type"),
    status: AssetStatus | None = Query(default=None, description="Filter by node status"),
) -> dict:
    items = network_service.list_nodes(zone_id=zone_id, node_type=node_type, status=status)
    return {"items": items, "count": len(items)}


@router.get("/{node_id}", response_model=NodeRead)
def get_node(node_id: str = Path(pattern=NODE_ID_PATTERN, examples=["ND-001"])) -> dict:
    return network_service.get_node(node_id)
