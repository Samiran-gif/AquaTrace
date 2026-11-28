"""Asset priority schemas (SIMULATED data). Priority is a relative triage ordering, never a failure probability."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class ScoringFactor(BaseModel):
    name: str
    points: float
    detail: str


class EvidenceReference(BaseModel):
    detection_id: str
    sensor_id: str
    anomaly_type: str
    severity: Literal["low", "medium", "high"]
    timestamp: datetime
    persistent: bool


class NeighbourContext(BaseModel):
    related_id: str = Field(description="Adjacent node or pipeline from the network topology")
    detection_count: int = Field(description="Detections on the related asset; context only, not added to score")


class DataQualitySummary(BaseModel):
    usable_readings: int
    total_readings: int
    issues: int
    excluded_from_evidence: int
    by_issue: dict[str, int]


class Thresholds(BaseModel):
    categories: dict[str, float]
    min_usable_readings: int


class PriorityItem(BaseModel):
    asset_id: str
    asset_type: Literal["node", "pipeline"]
    zone_id: str
    asset_status: str
    priority_score: float | None = Field(description="0-100 relative triage score; null when insufficient evidence")
    priority_category: Literal["critical", "high", "moderate", "low", "insufficient_evidence"]
    contributing_detection_count: int
    contributing_detection_ids: list[str]
    distinct_evidence_count: int
    evidence_summary: str
    data_quality_summary: DataQualitySummary
    recommended_action: str
    evidence_strength: Literal["insufficient", "low", "moderate", "full"]
    is_inspection_candidate: bool
    data_source: Literal["simulated"] = "simulated"


class PriorityDetail(PriorityItem):
    sensor_ids: list[str]
    scoring_factors: list[ScoringFactor]
    score_calculation: str
    evidence_references: list[EvidenceReference]
    neighbour_context: list[NeighbourContext]
    limitations: list[str]
    thresholds: Thresholds


class PriorityList(BaseModel):
    items: list[PriorityItem]
    count: int
    total: int
    limit: int
    offset: int
    sort: str
    order: Literal["asc", "desc"]
    engine_version: str
    detection_config_fingerprint: str
    priority_config_fingerprint: str
    data_source: Literal["simulated"] = "simulated"


class ZonePriorityList(PriorityList):
    zone_id: str


class NamedCount(BaseModel):
    count: int
    asset_ids: list[str]


class TopPriority(BaseModel):
    asset_id: str
    asset_type: str
    zone_id: str
    priority_score: float
    priority_category: str
    evidence_strength: str


class PrioritySummary(BaseModel):
    total_prioritized_assets: int
    category_distribution: dict[str, int]
    zone_distribution: dict[str, int]
    type_distribution: dict[str, int]
    inspection_candidates: NamedCount
    insufficient_evidence: NamedCount
    top_priorities: list[TopPriority]
    scope_note: str
    engine_version: str
    detection_config_fingerprint: str
    priority_config_fingerprint: str
    data_source: Literal["simulated"] = "simulated"
