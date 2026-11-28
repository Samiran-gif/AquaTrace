"""Tests for real-world geographical water infrastructure normalization and router."""

from fastapi.testclient import TestClient

from app.main import app
from app.services.geo_twin import normalize_overpass_elements


def test_normalize_overpass_elements_filters_and_formats_geojson():
    sample_elements = [
        {
            "type": "way",
            "id": 1001,
            "tags": {"man_made": "pipeline", "substance": "water", "material": "ductile_iron", "diameter": "300"},
            "geometry": [{"lat": 12.9716, "lon": 77.5946}, {"lat": 12.9726, "lon": 77.5956}],
        },
        {
            "type": "node",
            "id": 2002,
            "lat": 12.975,
            "lon": 77.601,
            "tags": {"man_made": "pumping_station", "name": "Central Booster Station"},
        },
        {
            "type": "node",
            "id": 3003,
            "lat": 12.98,
            "lon": 77.61,
            "tags": {"highway": "residential"},
        },
    ]

    features = normalize_overpass_elements(sample_elements)
    assert len(features) == 2
    assert features[0]["geometry"]["type"] == "LineString"
    assert features[0]["properties"]["category"] == "water_pipeline"
    assert features[0]["properties"]["isSimulated"] is False
    assert features[1]["geometry"]["type"] == "Point"
    assert features[1]["properties"]["category"] == "pumping_station"


def test_geo_water_infrastructure_validation_rejects_invalid_coords():
    client = TestClient(app)
    resp = client.get("/api/v1/geo/water-infrastructure", params={"lat": 120.0, "lon": 77.5})
    assert resp.status_code == 422
