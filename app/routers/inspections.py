"""Inspection workflow endpoints (SIMULATED data). Tasks are planned work, not findings.

Route order matters: /inspections/summary is declared before /inspections/{inspection_id}.
"""

from typing import Literal

from fastapi import APIRouter, Depends, Path, Query, status

from app.core.auth_deps import get_current_user, require_operator
from app.schemas.inspections import (
    InspectionCreate, InspectionList, InspectionRead, InspectionSummary, InspectionUpdate, ZoneInspectionList,
)
from app.schemas.network import ZONE_ID_PATTERN
from app.services.inspections import DEFAULT_LIMIT, MAX_LIMIT, inspection_service

router = APIRouter(tags=["inspections"])

INSPECTION_ID_PATTERN = r"^INS-\d{4,}$"
Status = Literal["open", "assigned", "in_progress", "completed", "cancelled"]
Category = Literal["critical", "high", "moderate", "low", "insufficient_evidence"]
SortField = Literal["created_at", "updated_at", "priority_score", "asset_id", "zone_id", "status"]
Order = Literal["asc", "desc"]


def _filters(asset_id, status_, priority_category, sort, order, limit, offset) -> dict:
    return dict(asset_id=asset_id, status=status_, priority_category=priority_category,
                sort=sort, order=order, limit=limit, offset=offset)


@router.post("/inspections", response_model=InspectionRead, status_code=status.HTTP_201_CREATED,
             dependencies=[Depends(require_operator)])
def create_inspection(payload: InspectionCreate) -> dict:
    return inspection_service.create(
        asset_id=payload.asset_id, title=payload.title, description=payload.description,
        related_detection_ids=payload.related_detection_ids, assigned_to=payload.assigned_to)


@router.get("/inspections", response_model=InspectionList, dependencies=[Depends(get_current_user)])
def list_inspections(
    asset_id: str | None = Query(default=None, pattern=r"^(ND|PL)-\d{3}$"),
    zone_id: str | None = Query(default=None, pattern=ZONE_ID_PATTERN),
    status_: Status | None = Query(default=None, alias="status"),
    priority_category: Category | None = Query(default=None),
    sort: SortField = Query(default="created_at"),
    order: Order = Query(default="desc"),
    limit: int = Query(default=DEFAULT_LIMIT, ge=1, le=MAX_LIMIT),
    offset: int = Query(default=0, ge=0),
) -> dict:
    return inspection_service.list(zone_id=zone_id,
                                   **_filters(asset_id, status_, priority_category, sort, order, limit, offset))


@router.get("/inspections/summary", response_model=InspectionSummary, dependencies=[Depends(get_current_user)])
def inspections_summary() -> dict:
    return inspection_service.summary()


@router.get("/inspections/{inspection_id}", response_model=InspectionRead, dependencies=[Depends(get_current_user)])
def get_inspection(inspection_id: str = Path(pattern=INSPECTION_ID_PATTERN, examples=["INS-0001"])) -> dict:
    return inspection_service.get(inspection_id)


@router.patch("/inspections/{inspection_id}", response_model=InspectionRead,
              dependencies=[Depends(require_operator)])
def update_inspection(payload: InspectionUpdate,
                      inspection_id: str = Path(pattern=INSPECTION_ID_PATTERN, examples=["INS-0001"])) -> dict:
    return inspection_service.update(
        inspection_id, status=payload.status, assigned_to=payload.assigned_to,
        unassign=payload.unassign, notes=payload.notes)


@router.get("/zones/{zone_id}/inspections", response_model=ZoneInspectionList, dependencies=[Depends(get_current_user)])
def zone_inspections(
    zone_id: str = Path(pattern=ZONE_ID_PATTERN, examples=["ZN-01"]),
    asset_id: str | None = Query(default=None, pattern=r"^(ND|PL)-\d{3}$"),
    status_: Status | None = Query(default=None, alias="status"),
    priority_category: Category | None = Query(default=None),
    sort: SortField = Query(default="created_at"),
    order: Order = Query(default="desc"),
    limit: int = Query(default=DEFAULT_LIMIT, ge=1, le=MAX_LIMIT),
    offset: int = Query(default=0, ge=0),
) -> dict:
    return inspection_service.zone_list(
        zone_id, **_filters(asset_id, status_, priority_category, sort, order, limit, offset))
