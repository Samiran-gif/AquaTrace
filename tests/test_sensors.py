"""Phase 3 sensor and reading API tests (all data SIMULATED)."""

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.services.sensor_generator import build_sensor_data
from app.services.sensors import MAX_RANGE, MAX_LIMIT, sensor_service

API = "/api/v1"
UTC = timezone.utc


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


def _parse(ts: str) -> datetime:
    assert ts.endswith("Z"), f"timestamp must be UTC with Z suffix: {ts}"
    return datetime.fromisoformat(ts.replace("Z", "+00:00"))


# ---------------------------------------------------------------- sensors

def test_list_sensors(client):
    r = client.get(f"{API}/sensors")
    assert r.status_code == 200
    body = r.json()
    assert body["count"] == len(body["items"]) == 18
    assert body["data_source"] == "simulated"


def test_sensor_detail_shape(client):
    r = client.get(f"{API}/sensors/SN-PR-001")
    assert r.status_code == 200
    s = r.json()
    for key in ("sensor_id", "sensor_type", "asset_id", "asset_type", "zone_id",
                "unit", "status", "installation", "metadata"):
        assert key in s
    assert s["sensor_type"] == "pressure" and s["unit"] == "kPa" and s["asset_type"] == "node"
    assert set(s["installation"]) == {"installed_on", "model", "calibration_due"}
    assert s["metadata"]["data_source"] == "simulated"


def test_flow_sensor_detail(client):
    s = client.get(f"{API}/sensors/SN-FL-001").json()
    assert s["sensor_type"] == "flow" and s["unit"] == "L/s" and s["asset_type"] == "pipeline"


def test_sensor_filter_by_zone_type_asset(client):
    items = client.get(f"{API}/sensors", params={"zone_id": "ZN-03"}).json()["items"]
    assert items and all(s["zone_id"] == "ZN-03" for s in items)

    items = client.get(f"{API}/sensors", params={"sensor_type": "flow"}).json()["items"]
    assert len(items) == 6 and all(s["sensor_type"] == "flow" for s in items)

    items = client.get(f"{API}/sensors", params={"asset_id": "ND-005"}).json()["items"]
    assert [s["sensor_id"] for s in items] == ["SN-PR-005"]


def test_sensor_detail_invalid_id(client):
    assert client.get(f"{API}/sensors/SN-XX-001").status_code == 422
    assert client.get(f"{API}/sensors/sensor-1").status_code == 422


def test_sensor_detail_unknown(client):
    r = client.get(f"{API}/sensors/SN-PR-999")
    assert r.status_code == 404
    assert _err(r)["code"] == "not_found"


def test_sensor_filter_invalid_type(client):
    r = client.get(f"{API}/sensors", params={"sensor_type": "temperature"})
    assert r.status_code == 422
    assert _err(r)["code"] == "validation_error"


def test_sensor_filter_unknown_zone_and_asset(client):
    assert client.get(f"{API}/sensors", params={"zone_id": "ZN-88"}).status_code == 404
    assert client.get(f"{API}/sensors", params={"asset_id": "ND-999"}).status_code == 404
    assert client.get(f"{API}/sensors", params={"asset_id": "XX-1"}).status_code == 422


# ---------------------------------------------------------------- per-sensor readings

def test_sensor_readings_shape_and_pagination(client):
    r = client.get(f"{API}/sensors/SN-PR-001/readings", params={"limit": 10})
    assert r.status_code == 200
    body = r.json()
    assert body["count"] == 10 and body["limit"] == 10 and body["offset"] == 0
    assert body["total"] == 288
    reading = body["items"][0]
    for key in ("reading_id", "sensor_id", "asset_id", "zone_id", "timestamp",
                "value", "unit", "quality", "data_source"):
        assert key in reading
    assert reading["data_source"] == "simulated"


def test_sensor_readings_pagination_pages_do_not_overlap(client):
    p1 = client.get(f"{API}/sensors/SN-FL-001/readings", params={"limit": 50, "offset": 0}).json()
    p2 = client.get(f"{API}/sensors/SN-FL-001/readings", params={"limit": 50, "offset": 50}).json()
    ids1 = {r["reading_id"] for r in p1["items"]}
    ids2 = {r["reading_id"] for r in p2["items"]}
    assert ids1.isdisjoint(ids2)
    assert p2["items"][0]["timestamp"] > p1["items"][-1]["timestamp"]


def test_sensor_readings_past_end_is_empty(client):
    body = client.get(f"{API}/sensors/SN-PR-001/readings", params={"offset": 10000}).json()
    assert body["items"] == [] and body["count"] == 0 and body["total"] == 288


def test_sensor_readings_sort_desc(client):
    items = client.get(f"{API}/sensors/SN-PR-001/readings",
                       params={"sort": "desc", "limit": 5}).json()["items"]
    stamps = [_parse(i["timestamp"]) for i in items]
    assert stamps == sorted(stamps, reverse=True)


def test_sensor_readings_timestamps_are_ascending_by_default(client):
    items = client.get(f"{API}/sensors/SN-PR-002/readings", params={"limit": 500}).json()["items"]
    stamps = [_parse(i["timestamp"]) for i in items]
    assert stamps == sorted(stamps)
    assert all(b - a == timedelta(minutes=15) for a, b in zip(stamps, stamps[1:]))


def test_sensor_readings_time_range(client):
    start, end = "2026-11-26T00:00:00Z", "2026-11-26T06:00:00Z"
    body = client.get(f"{API}/sensors/SN-PR-001/readings",
                      params={"start_time": start, "end_time": end, "limit": 500}).json()
    stamps = [_parse(i["timestamp"]) for i in body["items"]]
    assert stamps and all(_parse(start) <= s <= _parse(end) for s in stamps)
    assert len(stamps) == 25  # 6 h at 15 min, inclusive both ends


def test_sensor_readings_quality_filter(client):
    body = client.get(f"{API}/sensors/SN-PR-007/readings",
                      params={"quality": "missing", "limit": 500}).json()
    assert body["total"] == 4
    assert all(i["quality"] == "missing" and i["value"] is None for i in body["items"])


def test_sensor_readings_unknown_sensor(client):
    r = client.get(f"{API}/sensors/SN-PR-999/readings")
    assert r.status_code == 404


def test_sensor_readings_invalid_pagination(client):
    assert client.get(f"{API}/sensors/SN-PR-001/readings", params={"limit": 0}).status_code == 422
    assert client.get(f"{API}/sensors/SN-PR-001/readings",
                      params={"limit": MAX_LIMIT + 1}).status_code == 422
    assert client.get(f"{API}/sensors/SN-PR-001/readings", params={"offset": -1}).status_code == 422


# ---------------------------------------------------------------- global readings

def test_global_readings_default_limit_and_shape(client):
    body = client.get(f"{API}/readings").json()
    assert body["limit"] == 100 and body["count"] == 100
    assert body["total"] == 18 * 288
    assert body["data_source"] == "simulated"


def test_global_readings_filter_by_sensor_zone_type_asset(client):
    body = client.get(f"{API}/readings", params={"sensor_id": "SN-FL-005", "limit": 500}).json()
    assert body["total"] == 288 and all(r["sensor_id"] == "SN-FL-005" for r in body["items"])

    body = client.get(f"{API}/readings", params={"zone_id": "ZN-02", "sensor_type": "pressure",
                                                  "limit": 500}).json()
    assert body["total"] == 4 * 288
    assert all(r["zone_id"] == "ZN-02" for r in body["items"])

    body = client.get(f"{API}/readings", params={"asset_id": "PL-001", "limit": 5}).json()
    assert body["total"] == 288 and all(r["asset_id"] == "PL-001" for r in body["items"])


def test_global_readings_conflicting_filters_return_empty(client):
    body = client.get(f"{API}/readings",
                      params={"sensor_id": "SN-PR-001", "sensor_type": "flow"}).json()
    assert body["total"] == 0 and body["items"] == []


def test_global_readings_sorted_by_timestamp(client):
    items = client.get(f"{API}/readings", params={"zone_id": "ZN-01", "limit": 500}).json()["items"]
    stamps = [_parse(i["timestamp"]) for i in items]
    assert stamps == sorted(stamps)


def test_global_readings_time_range_and_invalid_range(client):
    body = client.get(f"{API}/readings", params={
        "start_time": "2026-11-25T00:00:00Z", "end_time": "2026-11-25T01:00:00Z", "limit": 500,
    }).json()
    assert body["total"] == 18 * 5

    r = client.get(f"{API}/readings", params={
        "start_time": "2026-11-27T00:00:00Z", "end_time": "2026-11-26T00:00:00Z",
    })
    assert r.status_code == 422
    assert _err(r)["code"] == "invalid_query"


def test_global_readings_range_too_large(client):
    r = client.get(f"{API}/readings", params={
        "start_time": "2026-01-01T00:00:00Z", "end_time": "2026-12-31T00:00:00Z",
    })
    assert r.status_code == 422
    assert _err(r)["code"] == "invalid_query"
    assert str(MAX_RANGE.days) in _err(r)["message"]


def test_global_readings_malformed_timestamp(client):
    r = client.get(f"{API}/readings", params={"start_time": "yesterday"})
    assert r.status_code == 422
    assert _err(r)["code"] == "validation_error"


def test_global_readings_unknown_references(client):
    assert client.get(f"{API}/readings", params={"sensor_id": "SN-PR-999"}).status_code == 404
    assert client.get(f"{API}/readings", params={"zone_id": "ZN-99"}).status_code == 404
    assert client.get(f"{API}/readings", params={"asset_id": "PL-999"}).status_code == 404


def test_global_readings_invalid_formats(client):
    assert client.get(f"{API}/readings", params={"sensor_id": "bad"}).status_code == 422
    assert client.get(f"{API}/readings", params={"zone_id": "north"}).status_code == 422
    assert client.get(f"{API}/readings", params={"limit": 10000}).status_code == 422
    assert client.get(f"{API}/readings", params={"quality": "great"}).status_code == 422


# ---------------------------------------------------------------- latest

def test_latest_zone_readings(client):
    body = client.get(f"{API}/zones/ZN-01/readings/latest").json()
    assert body["zone_id"] == "ZN-01" and body["sensor_type"] is None
    assert body["count"] == len(body["items"]) == 6  # 4 pressure + 2 flow per zone
    assert body["as_of"] == max(i["timestamp"] for i in body["items"])
    assert all(i["zone_id"] == "ZN-01" for i in body["items"])
    assert all(i["timestamp"] == "2026-11-27T23:45:00Z" for i in body["items"])


def test_latest_zone_readings_filter_by_type(client):
    body = client.get(f"{API}/zones/ZN-02/readings/latest", params={"sensor_type": "flow"}).json()
    assert body["sensor_type"] == "flow"
    assert body["count"] == 2 and all(i["sensor_id"].startswith("SN-FL") for i in body["items"])


def test_latest_zone_readings_invalid_and_unknown_zone(client):
    assert client.get(f"{API}/zones/bad/readings/latest").status_code == 422
    r = client.get(f"{API}/zones/ZN-99/readings/latest")
    assert r.status_code == 404
    assert _err(r)["code"] == "not_found"


def test_latest_zone_readings_invalid_type(client):
    assert client.get(f"{API}/zones/ZN-01/readings/latest",
                      params={"sensor_type": "ph"}).status_code == 422


# ---------------------------------------------------------------- data consistency

@pytest.fixture(scope="module")
def data():
    return build_sensor_data()


def test_sensor_asset_references_resolve(data):
    from app.services.network import network_service as net
    nodes = {n["id"]: n for n in net.list_nodes()}
    pipes = {p["id"]: p for p in net.list_pipelines()}
    for s in data.sensors.values():
        pool = nodes if s["asset_type"] == "node" else pipes
        assert s["asset_id"] in pool
        assert s["zone_id"] == pool[s["asset_id"]]["zone_id"]
        if s["sensor_type"] == "pressure":
            assert s["asset_type"] == "node" and s["unit"] == "kPa"
        else:
            assert s["asset_type"] == "pipeline" and s["unit"] == "L/s"


def test_each_reading_matches_its_sensor(data):
    for sid, rows in data.readings.items():
        sensor = data.sensors[sid]
        assert len(rows) == 288
        for r in rows:
            assert r["sensor_id"] == sid
            assert r["asset_id"] == sensor["asset_id"]
            assert r["zone_id"] == sensor["zone_id"]
            assert r["unit"] == sensor["unit"]
            assert r["data_source"] == "simulated"


def test_reading_ids_are_unique(data):
    ids = [r["reading_id"] for rows in data.readings.values() for r in rows]
    assert len(ids) == len(set(ids))


def test_readings_have_continuity_and_are_ordered(data):
    for sid, rows in data.readings.items():
        stamps = [r["timestamp"] for r in rows]
        assert stamps == sorted(stamps)
        assert len(set(stamps)) == len(stamps)
        assert all(b - a == timedelta(minutes=15) for a, b in zip(stamps, stamps[1:]))


def test_values_are_in_plausible_range_and_varied(data):
    # Abnormal values are deliberate simulated outliers (see ABNORMAL_READINGS), so they are excluded here.
    from app.services.sensor_generator import ABNORMAL_READINGS
    outliers = {(sid, idx) for (sid, idx) in ABNORMAL_READINGS}
    for sid, rows in data.readings.items():
        good = [r["value"] for i, r in enumerate(rows)
                if r["value"] is not None and (sid, i) not in outliers]
        assert good
        if data.sensors[sid]["sensor_type"] == "pressure":
            assert all(50 <= v <= 800 for v in good)
        assert max(good) - min(good) > 1.0  # not flat


def test_quality_values_and_missing_rules(data):
    allowed = {"good", "suspect", "bad", "missing"}
    for rows in data.readings.values():
        for r in rows:
            assert r["quality"] in allowed
            if r["quality"] == "missing":
                assert r["value"] is None
            else:
                assert isinstance(r["value"], float)


def test_scenarios_present(data):
    qualities = [r["quality"] for rows in data.readings.values() for r in rows]
    assert qualities.count("missing") > 0
    assert qualities.count("bad") > 0
    assert qualities.count("suspect") > 0


def test_zones_have_different_patterns(data):
    means = {}
    for sid, rows in data.readings.items():
        s = data.sensors[sid]
        if s["sensor_type"] != "pressure":
            continue
        vals = [r["value"] for r in rows if r["value"] is not None and r["quality"] == "good"]
        means.setdefault(s["zone_id"], []).append(sum(vals) / len(vals))
    avg = {z: sum(v) / len(v) for z, v in means.items()}
    assert len({round(v) for v in avg.values()}) == 3


def test_abnormal_readings_present_with_good_quality(data):
    spike = data.readings["SN-PR-009"][60]
    assert spike["value"] == 780.0 and spike["quality"] == "good"
    drop = data.readings["SN-PR-002"][150]
    assert drop["value"] == 95.0 and drop["quality"] == "good"


# ---------------------------------------------------------------- reproducibility

def test_generator_is_reproducible():
    a = build_sensor_data()
    b = build_sensor_data()
    assert a.sensors == b.sensors
    assert a.readings == b.readings


def test_service_matches_generator(data):
    svc_rows = sensor_service.sensor_readings("SN-FL-003", limit=500)["items"]
    assert svc_rows == data.readings["SN-FL-003"]


def test_data_source_labelled_simulated_everywhere(client):
    for path in ("/sensors", "/readings", "/zones/ZN-01/readings/latest"):
        assert client.get(f"{API}{path}").json()["data_source"] == "simulated"
