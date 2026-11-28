"""Pydantic schemas for real-world geographical water infrastructure & geocoding."""

from typing import Any, Literal

from pydantic import BaseModel, Field


class GeocodeCandidate(BaseModel):
    display_name: str
    lat: float
    lon: float
    city: str | None = None
    locality: str | None = None
    postcode: str | None = None
    country: str | None = None
    source: Literal["OpenStreetMap Nominatim"] = "OpenStreetMap Nominatim"


class LayerProvenanceItem(BaseModel):
    layer: str
    source: str
    is_real: bool
    available: bool
    feature_count: int
    note: str | None = None


class WaterInfrastructureCollection(BaseModel):
    type: Literal["FeatureCollection"] = "FeatureCollection"
    center: tuple[float, float] = Field(description="[lon, lat]")
    radius_m: int
    fetched_at: str
    source: str = "OpenStreetMap Overpass API"
    external_available: bool = True
    error: str | None = None
    features: list[dict[str, Any]]
    provenance: list[LayerProvenanceItem]
