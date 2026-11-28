"""Network schemas: enums, ID patterns, GeoJSON geometry models and response models."""

from enum import Enum
from typing import Any, Generic, Literal, TypeVar

from pydantic import BaseModel, Field

ZONE_ID_PATTERN = r"^ZN-\d{2}$"
NODE_ID_PATTERN = r"^ND-\d{3}$"
PIPELINE_ID_PATTERN = r"^PL-\d{3}$"


class AssetStatus(str, Enum):
    operational = "operational"
    degraded = "degraded"
    maintenance = "maintenance"
    offline = "offline"


class NodeType(str, Enum):
    source = "source"
    junction = "junction"
    valve = "valve"
    pump_station = "pump_station"
    tank = "tank"


class PipeMaterial(str, Enum):
    cast_iron = "cast_iron"
    ductile_iron = "ductile_iron"
    steel = "steel"
    pvc = "pvc"
    hdpe = "hdpe"


# ---- GeoJSON geometries ------------------------------------------------------

Position = tuple[float, float]  # [longitude, latitude]


class PointGeometry(BaseModel):
    type: Literal["Point"]
    coordinates: Position


class LineStringGeometry(BaseModel):
    type: Literal["LineString"]
    coordinates: list[Position]


class PolygonGeometry(BaseModel):
    type: Literal["Polygon"]
    coordinates: list[list[Position]]


# ---- Resource models -----------------------------------------------------------

class RecordMetadata(BaseModel):
    data_source: Literal["simulated"] = "simulated"
    notes: str | None = None


class ZoneRead(BaseModel):
    id: str = Field(examples=["ZN-01"])
    name: str
    description: str
    status: AssetStatus
    boundary: PolygonGeometry
    node_count: int
    pipeline_count: int
    total_length_m: float
    metadata: RecordMetadata


class PipelineRead(BaseModel):
    id: str = Field(examples=["PL-001"])
    zone_id: str
    from_node_id: str
    to_node_id: str
    material: PipeMaterial
    diameter_mm: int
    installation_year: int
    length_m: float
    status: AssetStatus
    geometry: LineStringGeometry
    metadata: RecordMetadata


class NodeRead(BaseModel):
    id: str = Field(examples=["ND-001"])
    zone_id: str
    node_type: NodeType
    coordinates: Position = Field(description="[longitude, latitude] (GeoJSON order)")
    elevation_m: float
    status: AssetStatus
    metadata: RecordMetadata


T = TypeVar("T")


class ListResponse(BaseModel, Generic[T]):
    items: list[T]
    count: int
    data_source: Literal["simulated"] = "simulated"


# ---- Map (GeoJSON FeatureCollection) ----------------------------------------------

class MapFeature(BaseModel):
    type: Literal["Feature"]
    id: str
    geometry: PointGeometry | LineStringGeometry | PolygonGeometry
    properties: dict[str, Any]


class MapCounts(BaseModel):
    zones: int
    nodes: int
    pipelines: int


class MapCollection(BaseModel):
    type: Literal["FeatureCollection"]
    features: list[MapFeature]
    bbox: tuple[float, float, float, float] | None
    data_source: Literal["simulated"] = "simulated"
    disclaimer: str
    counts: MapCounts
