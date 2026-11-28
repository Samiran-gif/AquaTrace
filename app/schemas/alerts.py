"""Alert workflow schemas (SIMULATED data).

Alerts surface high-priority detections as actionable operational items.
Alert status lifecycle: open -> acknowledged -> escalated -> resolved (or dismissed).
"""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

AlertStatus = Literal["open", "acknowledged", "escalated", "resolved", "dismissed"]
AlertSeverity = Literal["low", "medium", "high"]


class AlertRead(BaseModel):
    alert_id: str
    detection_id: str
    asset_id: str
    asset_type: Literal["node", "pipeline"]
    zone_id: str
    sensor_id: str
    anomaly_type: str
    severity: AlertSeverity
    status: AlertStatus
    title: str
    summary: str
    observed_value: float
    unit: str
    detected_at: datetime
    created_at: datetime
    updated_at: datetime
    acknowledged_by: str | None
    acknowledged_at: datetime | None
    resolved_by: str | None
    resolved_at: datetime | None
    notes: str | None
    related_inspection_id: str | None
    data_source: Literal["simulated"] = "simulated"


class AlertList(BaseModel):
    items: list[AlertRead]
    count: int
    total: int
    limit: int
    offset: int
    data_source: Literal["simulated"] = "simulated"


class AlertSummary(BaseModel):
    total: int
    by_status: dict[str, int]
    by_severity: dict[str, int]
    open_count: int
    acknowledged_count: int
    escalated_count: int
    resolved_count: int
    dismissed_count: int
    high_severity_open: int
    scope_note: str
    data_source: Literal["simulated"] = "simulated"


class AlertUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: AlertStatus | None = None
    notes: str | None = Field(default=None, max_length=2000)
