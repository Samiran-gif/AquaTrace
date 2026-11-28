"""Sensor and reading schemas (SIMULATED data).

Timestamps are UTC, serialized as ISO 8601 with a trailing 'Z', e.g. 2026-11-25T00:15:00Z.
"""

from datetime import date, datetime
from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.network import AssetStatus, RecordMetadata

SENSOR_ID_PATTERN = r"^SN-(PR|FL)-\d{3}$"
ASSET_ID_PATTERN = r"^(ND|PL)-\d{3}$"


class SensorType(str, Enum):
    flow = "flow"
    pressure = "pressure"


class ReadingQuality(str, Enum):
    good = "good"
    suspect = "suspect"
    bad = "bad"
    missing = "missing"


class SortOrder(str, Enum):
    asc = "asc"
    desc = "desc"


class SensorInstallation(BaseModel):
    installed_on: date
    model: str
    calibration_due: date


class SensorRead(BaseModel):
    sensor_id: str = Field(examples=["SN-PR-001"])
    sensor_type: SensorType
    asset_id: str = Field(examples=["ND-001"])
    asset_type: Literal["node", "pipeline"]
    zone_id: str = Field(examples=["ZN-01"])
    unit: str = Field(examples=["kPa"])
    status: AssetStatus
    installation: SensorInstallation
    metadata: RecordMetadata


class ReadingRead(BaseModel):
    reading_id: str
    sensor_id: str
    asset_id: str
    zone_id: str
    timestamp: datetime = Field(description="UTC, ISO 8601")
    value: float | None = Field(description="null when quality is 'missing'")
    unit: str
    quality: ReadingQuality
    data_source: Literal["simulated"] = "simulated"


class SensorList(BaseModel):
    items: list[SensorRead]
    count: int
    data_source: Literal["simulated"] = "simulated"


class PagedReadings(BaseModel):
    items: list[ReadingRead]
    count: int = Field(description="Items in this page")
    total: int = Field(description="Total matching readings before pagination")
    limit: int
    offset: int
    data_source: Literal["simulated"] = "simulated"


class LatestReadingsResponse(BaseModel):
    zone_id: str
    sensor_type: SensorType | None
    as_of: datetime | None = Field(description="Most recent timestamp across returned sensors")
    items: list[ReadingRead] = Field(description="Latest reading per sensor, sorted by sensor_id")
    count: int
    data_source: Literal["simulated"] = "simulated"
