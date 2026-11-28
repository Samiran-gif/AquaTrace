"""Analytics schemas (SIMULATED data). Read-only aggregates over existing services."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class AnalyticsEngine(BaseModel):
    detection_config_fingerprint: str
    priority_config_fingerprint: str


class Overview(BaseModel):
    assets: dict[str, int]
    zones: dict[str, int]
    sensors: dict
    readings: dict
    anomalies: dict
    priorities: dict
    inspections: dict
    engine: AnalyticsEngine
    generated_from: Literal["simulated"] = "simulated"
    note: str
    data_source: Literal["simulated"] = "simulated"


class ZoneSummary(BaseModel):
    zone_id: str
    assets: dict[str, int]
    sensors: dict
    readings: dict
    anomalies: dict
    priorities: dict
    inspections: dict


class ZoneList(BaseModel):
    items: list[ZoneSummary]
    count: int
    generated_from: Literal["simulated"] = "simulated"
    note: str
    data_source: Literal["simulated"] = "simulated"


class RecentDetection(BaseModel):
    detection_id: str
    sensor_id: str
    asset_id: str
    anomaly_type: str
    severity: str
    timestamp: datetime


class ZoneDetail(ZoneSummary):
    recent_detections: list[RecentDetection]
    generated_from: Literal["simulated"] = "simulated"
    note: str
    data_source: Literal["simulated"] = "simulated"


class TrendRange(BaseModel):
    start: str | None
    end: str | None


class Trends(BaseModel):
    bucket: Literal["day"]
    range: TrendRange
    filters: dict[str, str | None]
    anomaly_trend: list[dict]
    reading_quality_trend: list[dict]
    inspection_completion_trend: dict
    generated_from: Literal["simulated"] = "simulated"
    note: str
    data_source: Literal["simulated"] = "simulated"


class Insight(BaseModel):
    rule: str
    level: Literal["info", "warning"]
    subject: str | None
    text: str
    evidence: dict
    data_source: Literal["simulated"] = "simulated"


class Insights(BaseModel):
    count: int
    items: list[Insight]
    limitations: list[str]
    thresholds: dict[str, float]
    generated_from: Literal["simulated"] = "simulated"
    data_source: Literal["simulated"] = "simulated"
