"""Inspection workflow schemas (SIMULATED data). Tasks record planned work, never inspection findings."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

InspectionStatus = Literal["open", "assigned", "in_progress", "completed", "cancelled"]
PriorityCategory = Literal["critical", "high", "moderate", "low", "insufficient_evidence"]


class InspectionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    asset_id: str = Field(pattern=r"^(ND|PL)-\d{3}$", examples=["ND-009"])
    title: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    related_detection_ids: list[str] | None = Field(
        default=None, max_length=50,
        description="Optional. Must reference existing detections on this asset. Defaults to all of them.")
    assigned_to: str | None = Field(default=None, min_length=1, max_length=80)


class InspectionUpdate(BaseModel):
    """Permitted fields only. Snapshot fields (scores, detections, asset) are immutable."""

    model_config = ConfigDict(extra="forbid")

    status: InspectionStatus | None = None
    assigned_to: str | None = Field(default=None, min_length=1, max_length=80)
    unassign: bool = Field(default=False, description="Set true to clear assigned_to")
    notes: str | None = Field(default=None, max_length=2000, description="Appended to the note log")


class InspectionNote(BaseModel):
    timestamp: datetime
    text: str


class InspectionRead(BaseModel):
    inspection_id: str
    asset_id: str
    asset_type: Literal["node", "pipeline"]
    zone_id: str
    related_detection_ids: list[str]
    priority_score: float | None
    priority_category: PriorityCategory | None
    priority_snapshot_at: datetime | None
    title: str
    description: str
    recommended_action: str
    status: InspectionStatus
    created_at: datetime
    updated_at: datetime
    assigned_to: str | None
    notes: list[InspectionNote]
    completed_at: datetime | None
    origin: Literal["priority", "manual"]
    data_source: Literal["simulated"] = "simulated"


class InspectionList(BaseModel):
    items: list[InspectionRead]
    count: int
    total: int
    limit: int
    offset: int
    sort: str
    order: Literal["asc", "desc"]
    data_source: Literal["simulated"] = "simulated"


class ZoneInspectionList(InspectionList):
    zone_id: str


class InspectionSummary(BaseModel):
    total_tasks: int
    status_distribution: dict[str, int]
    zone_distribution: dict[str, int]
    priority_distribution: dict[str, int]
    active_count: int
    completed_count: int
    cancelled_count: int
    scope_note: str
    data_source: Literal["simulated"] = "simulated"
