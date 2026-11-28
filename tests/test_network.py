"""Phase 2 network API tests: zones, pipelines, nodes, filters, map, errors, and mock-data consistency.

All data is SIMULATED.
"""

import pytest
from fastapi.testclient import TestClient

from app.core.geo import haversine_m
from app.main import create_app
from app.services.network import network_service

API = "/api/v1"


@pytest.fixture(scope="module")
def client():
    from tests.conftest import make_auth_headers

    with TestClient(create_app()) as c:
        c.headers.update(make_auth_headers("operator"))
        yield c


def _err(response):
    body = response.json()
    assert set(body.keys()) == {"error"}
    assert set(body["error"].keys()) == {"code", "message", "details"}
    return body["error"]


# ---------------------------------------------------------------- zones

def test_list_zones(client):
    r = client.get(f"{API}/zones")
    assert r.status_code == 200
    body = r.json()
    assert body["count"] == len(body["items"]) == 3
    assert body["data_source"] == "simulated"
    assert [z["id"] for z in body["items"]] == ["ZN-01", "ZN-02", "ZN-03"]


def test_zone_detail_shape(client):
    r = client.get(f"{API}/zones/ZN-02")
    assert r.status_code == 200
    z = r.json()
    for key in ("id", "name", "description", "status", "boundary", "node_count",
                "pipeline_count", "total_length_m", "metadata"):
        assert key in z
    assert z["boundary"]["type"] == "Polygon"
    assert z["metadata"]["data_source"] == "simulated"
    assert z["status"] == "degraded"


def test_zone_filter_by_status(client):
    r = client.get(f"{API}/zones", params={"status": "degraded"})
    assert r.status_code == 200
    assert [z["id"] for z in r.json()["items"]] == ["ZN-02"]


def test_zone_detail_invalid_id_format(client):
    r = client.get(f"{API}/zones/ZONE-1")
    assert r.status_code == 422
    assert _err(r)["code"] == "validation_error"


def test_zone_detail_unknown_id(client):
    r = client.get(f"{API}/zones/ZN-99")
    assert r.status_code == 404
    assert _err(r)["code"] == "not_found"


def test_zone_list_invalid_status_filter(client):
    r = client.get(f"{API}/zones", params={"status": "exploded"})
    assert r.status_code == 422
    assert _err(r)["code"] == "validation_error"


# ---------------------------------------------------------------- pipelines

def test_list_pipelines(client):
    r = client.get(f"{API}/pipelines")
    assert r.status_code == 200
    body = r.json()
    assert body["count"] == 17
    assert len(body["items"]) == 17


def test_pipeline_detail_shape(client):
    r = client.get(f"{API}/pipelines/PL-001")
    assert r.status_code == 200
    p = r.json()
    for key in ("id", "zone_id", "from_node_id", "to_node_id", "material", "diameter_mm",
                "installation_year", "length_m", "status", "geometry", "metadata"):
        assert key in p
    assert p["geometry"]["type"] == "LineString"
    assert len(p["geometry"]["coordinates"]) == 2


def test_pipeline_unknown_id(client):
    r = client.get(f"{API}/pipelines/PL-999")
    assert r.status_code == 404
    assert _err(r)["code"] == "not_found"


def test_pipeline_invalid_id_format(client):
    r = client.get(f"{API}/pipelines/pipe-1")
    assert r.status_code == 422


def test_pipeline_filter_by_zone(client):
    r = client.get(f"{API}/pipelines", params={"zone_id": "ZN-01"})
    assert r.status_code == 200
    items = r.json()["items"]
    assert items and all(p["zone_id"] == "ZN-01" for p in items)


def test_pipeline_filter_by_status_and_material(client):
    r = client.get(f"{API}/pipelines", params={"status": "maintenance"})
    assert [p["id"] for p in r.json()["items"]] == ["PL-013"]

    r = client.get(f"{API}/pipelines", params={"material": "hdpe", "zone_id": "ZN-03"})
    assert r.status_code == 200
    assert all(p["material"] == "hdpe" and p["zone_id"] == "ZN-03" for p in r.json()["items"])


def test_pipeline_filter_invalid_material(client):
    r = client.get(f"{API}/pipelines", params={"material": "wood"})
    assert r.status_code == 422


def test_pipeline_filter_unknown_zone(client):
    r = client.get(f"{API}/pipelines", params={"zone_id": "ZN-50"})
    assert r.status_code == 404


def test_pipeline_filter_malformed_zone(client):
    r = client.get(f"{API}/pipelines", params={"zone_id": "north"})
    assert r.status_code == 422


# ---------------------------------------------------------------- nodes

def test_list_nodes(client):
    r = client.get(f"{API}/nodes")
    assert r.status_code == 200
    body = r.json()
    assert body["count"] == 12


def test_node_detail_shape(client):
    r = client.get(f"{API}/nodes/ND-001")
    assert r.status_code == 200
    n = r.json()
    for key in ("id", "zone_id", "node_type", "coordinates", "elevation_m", "status", "metadata"):
        assert key in n
    assert len(n["coordinates"]) == 2


def test_node_unknown_id(client):
    r = client.get(f"{API}/nodes/ND-999")
    assert r.status_code == 404


def test_node_invalid_id_format(client):
    r = client.get(f"{API}/nodes/ND-1")
    assert r.status_code == 422


def test_node_filter_by_type(client):
    r = client.get(f"{API}/nodes", params={"node_type": "pump_station"})
    assert [n["id"] for n in r.json()["items"]] == ["ND-006"]


def test_node_filter_combined(client):
    r = client.get(f"{API}/nodes", params={"zone_id": "ZN-03", "node_type": "tank"})
    assert [n["id"] for n in r.json()["items"]] == ["ND-010"]


def test_node_filter_invalid_type(client):
    r = client.get(f"{API}/nodes", params={"node_type": "reservoir"})
    assert r.status_code == 422
    assert _err(r)["code"] == "validation_error"


def test_node_filter_unknown_zone(client):
    r = client.get(f"{API}/nodes", params={"zone_id": "ZN-77"})
    assert r.status_code == 404


# ---------------------------------------------------------------- map

def test_map_structure(client):
    r = client.get(f"{API}/network/map")
    assert r.status_code == 200
    fc = r.json()
    assert fc["type"] == "FeatureCollection"
    assert fc["data_source"] == "simulated"
    assert "SIMULATED" in fc["disclaimer"]
    assert fc["counts"] == {"zones": 3, "nodes": 12, "pipelines": 17}
    assert len(fc["features"]) == 32
    assert fc["bbox"] is not None and len(fc["bbox"]) == 4


def test_map_feature_structure(client):
    features = client.get(f"{API}/network/map").json()["features"]
    kinds = set()
    for f in features:
        assert f["type"] == "Feature"
        assert f["geometry"]["type"] in ("Point", "LineString", "Polygon")
        assert f["properties"]["kind"] in ("zone", "node", "pipeline")
        kinds.add(f["properties"]["kind"])
        assert f["properties"]["status"] in ("operational", "degraded", "maintenance", "offline")
    assert kinds == {"zone", "node", "pipeline"}


def test_map_filter_zone(client):
    fc = client.get(f"{API}/network/map", params={"zone_id": "ZN-01"}).json()
    assert fc["counts"]["zones"] == 1
    assert fc["counts"]["nodes"] == 4
    assert all(f["properties"].get("zone_id") == "ZN-01" for f in fc["features"])


def test_map_filter_status(client):
    fc = client.get(f"{API}/network/map", params={"status": "maintenance"}).json()
    ids = {f["id"] for f in fc["features"]}
    assert ids == {"PL-013", "ND-008"}
    assert fc["counts"] == {"zones": 0, "nodes": 1, "pipelines": 1}


def test_map_invalid_zone_filter(client):
    assert client.get(f"{API}/network/map", params={"zone_id": "bad"}).status_code == 422
    assert client.get(f"{API}/network/map", params={"zone_id": "ZN-99"}).status_code == 404


def test_map_invalid_status_filter(client):
    r = client.get(f"{API}/network/map", params={"status": "bogus"})
    assert r.status_code == 422


# ---------------------------------------------------------------- mock-data consistency

def test_ids_are_unique_and_prefixed():
    net = network_service._net
    assert all(k == v["id"] for k, v in net.zones.items())
    assert all(k == v["id"] for k, v in net.nodes.items())
    assert all(k == v["id"] for k, v in net.pipelines.items())
    assert all(k.startswith("ZN-") for k in net.zones)
    assert all(k.startswith("ND-") for k in net.nodes)
    assert all(k.startswith("PL-") for k in net.pipelines)


def test_pipeline_references_resolve():
    net = network_service._net
    for p in net.pipelines.values():
        assert p["zone_id"] in net.zones
        assert p["from_node_id"] in net.nodes
        assert p["to_node_id"] in net.nodes
        assert p["from_node_id"] != p["to_node_id"]


def test_pipeline_geometry_matches_nodes():
    net = network_service._net
    for p in net.pipelines.values():
        start, end = p["geometry"]["coordinates"]
        assert start == net.nodes[p["from_node_id"]]["coordinates"]
        assert end == net.nodes[p["to_node_id"]]["coordinates"]


def test_pipeline_length_matches_geometry():
    net = network_service._net
    for p in net.pipelines.values():
        (lon1, lat1), (lon2, lat2) = p["geometry"]["coordinates"]
        assert p["length_m"] == pytest.approx(haversine_m(lon1, lat1, lon2, lat2), abs=0.1)
        assert p["length_m"] > 0


def test_node_zone_and_zone_counts_are_consistent():
    net = network_service._net
    for n in net.nodes.values():
        assert n["zone_id"] in net.zones
    for z in net.zones.values():
        zone_nodes = [n for n in net.nodes.values() if n["zone_id"] == z["id"]]
        zone_pipes = [p for p in net.pipelines.values() if p["zone_id"] == z["id"]]
        assert z["node_count"] == len(zone_nodes)
        assert z["pipeline_count"] == len(zone_pipes)
        assert z["total_length_m"] == pytest.approx(sum(p["length_m"] for p in zone_pipes), abs=0.2)


def test_every_node_is_connected_to_some_pipeline():
    net = network_service._net
    connected = {p["from_node_id"] for p in net.pipelines.values()} | {
        p["to_node_id"] for p in net.pipelines.values()
    }
    assert connected == set(net.nodes)


def test_nodes_inside_their_zone_boundary():
    net = network_service._net
    for n in net.nodes.values():
        ring = net.zones[n["zone_id"]]["boundary"]["coordinates"][0]
        lon_min = min(p[0] for p in ring)
        lon_max = max(p[0] for p in ring)
        lat_min = min(p[1] for p in ring)
        lat_max = max(p[1] for p in ring)
        lon, lat = n["coordinates"]
        assert lon_min <= lon <= lon_max
        assert lat_min <= lat <= lat_max


def test_all_records_labelled_simulated(client):
    for path in ("zones", "pipelines", "nodes"):
        for item in client.get(f"{API}/{path}").json()["items"]:
            assert item["metadata"]["data_source"] == "simulated"
