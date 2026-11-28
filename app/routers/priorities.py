"""Asset priority endpoints (SIMULATED data). Results are triage ordering aids, not failure probabilities.

Route order matters: /priorities/summary is declared before /priorities/{asset_id}.
"""

from typing import Literal

from fastapi import APIRouter, Depends, Path, Query

from app.core.auth_deps import get_current_user
from app.schemas.network import ZONE_ID_PATTERN
from app.schemas.priorities import PriorityDetail, PriorityList, PrioritySummary, ZonePriorityList
from app.services.priority import DEFAULT_LIMIT, MAX_LIMIT, priority_service

router = APIRouter(tags=["priorities"], dependencies=[Depends(get_current_user)])

ASSET_ID_PATTERN = r"^(ND|PL)-\d{3}$"
AssetType = Literal["node", "pipeline"]
Category = Literal["critical", "high", "moderate", "low", "insufficient_evidence"]
EvidenceStrength = Literal["insufficient", "low", "moderate", "full"]
SortField = Literal["priority_score", "asset_id", "zone_id", "contributing_detection_count"]
Order = Literal["asc", "desc"]

_ZONE = Query(default=None, pattern=ZONE_ID_PATTERN, examples=["ZN-01"])


def _filters(asset_type, category, evidence_strength, min_score, max_score, inspection_only,
             sort, order, limit, offset) -> dict:
    return dict(asset_type=asset_type, category=category, evidence_strength=evidence_strength,
                min_score=min_score, max_score=max_score, inspection_only=inspection_only,
                sort=sort, order=order, limit=limit, offset=offset)


@router.get("/priorities", response_model=PriorityList)
def list_priorities(
    zone_id: str | None = _ZONE,
    asset_type: AssetType | None = Query(default=None),
    category: Category | None = Query(default=None),
    evidence_strength: EvidenceStrength | None = Query(default=None),
    min_score: float | None = Query(default=None, ge=0, le=100),
    max_score: float | None = Query(default=None, ge=0, le=100),
    inspection_only: bool = Query(default=False, description="Only critical and high categories"),
    sort: SortField = Query(default="priority_score"),
    order: Order = Query(default="desc"),
    limit: int = Query(default=DEFAULT_LIMIT, ge=1, le=MAX_LIMIT),
    offset: int = Query(default=0, ge=0),
) -> dict:
    return priority_service.list_priorities(
        zone_id=zone_id,
        **_filters(asset_type, category, evidence_strength, min_score, max_score,
                   inspection_only, sort, order, limit, offset))


@router.get("/priorities/summary", response_model=PrioritySummary)
def priorities_summary(
    zone_id: str | None = _ZONE,
    asset_type: AssetType | None = Query(default=None),
) -> dict:
    return priority_service.summary(zone_id=zone_id, asset_type=asset_type)


@router.get("/priorities/{asset_id}", response_model=PriorityDetail)
def get_priority(asset_id: str = Path(pattern=ASSET_ID_PATTERN, examples=["PL-001"])) -> dict:
    return priority_service.get_priority(asset_id)


@router.get("/zones/{zone_id}/priorities", response_model=ZonePriorityList)
def zone_priorities(
    zone_id: str = Path(pattern=ZONE_ID_PATTERN, examples=["ZN-01"]),
    asset_type: AssetType | None = Query(default=None),
    category: Category | None = Query(default=None),
    evidence_strength: EvidenceStrength | None = Query(default=None),
    min_score: float | None = Query(default=None, ge=0, le=100),
    max_score: float | None = Query(default=None, ge=0, le=100),
    inspection_only: bool = Query(default=False),
    sort: SortField = Query(default="priority_score"),
    order: Order = Query(default="desc"),
    limit: int = Query(default=DEFAULT_LIMIT, ge=1, le=MAX_LIMIT),
    offset: int = Query(default=0, ge=0),
) -> dict:
    return priority_service.zone_priorities(
        zone_id,
        **_filters(asset_type, category, evidence_strength, min_score, max_score,
                   inspection_only, sort, order, limit, offset))
