"""Detection schemas (SIMULATED data). Anomaly results are sensor-level observations, never confirmed leaks."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.sensors import ReadingQuality


class Baseline(BaseModel):
    type: Literal["rolling_median", "none"]
    value: float | None = Field(description="Rolling median of valid neighbours; null if not computed")
    scale: float | None = Field(description="max(1.4826*MAD, min_scale); null if not computed")
    neighbours: int = Field(description="Valid neighbouring readings used")
    limit: float | None = Field(description="Absolute configured limit used by a rule, if any")


class Detection(BaseModel):
    detection_id: str
    sensor_id: str
    asset_id: str
    zone_id: str
    scope: Literal["sensor"] = "sensor"
    timestamp: datetime
    anomaly_type: Literal["pressure_low", "pressure_high", "flow_surge", "flow_deviation",
                          "zero_flow", "statistical_outlier"]
    severity: Literal["low", "medium", "high"]
    method: Literal["rule", "robust_z"]
    score: float
    observed_value: float
    unit: str
    baseline: Baseline
    explanation: str
    data_quality: ReadingQuality
    data_source: Literal["simulated"] = "simulated"
    needs_inspection: bool
    persistent: bool
    run_length: int
    run_start: datetime | None
    run_end: datetime | None


class DetectionList(BaseModel):
    items: list[Detection]
    count: int
    total: int
    limit: int
    offset: int
    engine_version: str
    config_fingerprint: str
    data_source: Literal["simulated"] = "simulated"


class ZoneDetectionList(DetectionList):
    zone_id: str
    scope_note: str


class NamedCount(BaseModel):
    zone_id: str | None = None
    sensor_id: str | None = None
    detection_count: int
    sensor_count: int | None = None


class DataQualitySummary(BaseModel):
    total_issues: int
    excluded_from_evidence: int
    by_issue: dict[str, int]
    by_sensor: dict[str, int]


class DetectionSummary(BaseModel):
    total_detections: int
    by_severity: dict[str, int]
    by_anomaly_type: dict[str, int]
    by_method: dict[str, int]
    needs_inspection: int
    persistent: int
    affected_zones: list[NamedCount]
    affected_sensors: list[NamedCount]
    data_quality: DataQualitySummary
    scope_note: str
    engine_version: str
    config_fingerprint: str
    data_source: Literal["simulated"] = "simulated"
