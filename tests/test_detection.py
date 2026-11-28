"""Phase 4 anomaly detection tests (SIMULATED data).

Unit tests use small synthetic series built here (clearly synthetic). API tests use the
simulated dataset from Phase 3; the expected values below were derived from that dataset.
"""

import json
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.detection.config import DEFAULT_CONFIG, DetectionConfig, FlowRule, PressureRule, RobustZConfig, config_fingerprint
from app.detection.engine import evaluate_sensor
from app.detection.rules import evaluate_rules
from app.detection.statistics import median, median_absolute_deviation, robust_center_and_scale, robust_z
from app.main import create_app
from app.services.detection import DetectionService
from app.services.sensor_generator import INTERVAL, WINDOW_START

API = "/api/v1"
UTC = timezone.utc


# ------------------------------------------------------------------ helpers

def _readings(values, *, sensor_type="flow", qualities=None, zone="ZN-01"):
    unit = "kPa" if sensor_type == "pressure" else "L/s"
    out = []
    for i, v in enumerate(values):
        q = (qualities or {}).get(i, "good")
        out.append({
            "reading_id": f"RD-T-{i}", "sensor_id": "SN-T-001", "asset_id": "PL-001", "zone_id": zone,
            "timestamp": WINDOW_START + INTERVAL * i, "value": v, "unit": unit, "quality": q,
            "data_source": "simulated",
        })
    return out


def _sensor(sensor_type="flow"):
    return {"sensor_id": "SN-T-001", "sensor_type": sensor_type, "asset_id": "PL-001", "zone_id": "ZN-01"}


def _run(values, *, sensor_type="flow", qualities=None, config=DEFAULT_CONFIG):
    return evaluate_sensor(_sensor(sensor_type), _readings(values, sensor_type=sensor_type, qualities=qualities), config)


def _flat(n=30, v=10.0):
    return [v] * n


@pytest.fixture(scope="module")
def client():
    from tests.conftest import make_auth_headers

    with TestClient(create_app()) as c:
        c.headers.update(make_auth_headers("operator"))
        yield c


@pytest.fixture(scope="module")
def service():
    return DetectionService()


def _err(response):
    body = response.json()
    assert set(body.keys()) == {"error"}
    assert set(body["error"].keys()) == {"code", "message", "details"}
    return body["error"]


# ------------------------------------------------------------ statistics

def test_median_and_mad_basic():
    assert median([1, 2, 3, 4]) == 2.5
    assert median_absolute_deviation([1, 2, 3, 4, 5], 3) == 1.0


def test_robust_scale_uses_consistency_constant_and_floor():
    center, scale = robust_center_and_scale([1, 2, 3, 4, 5], min_scale=0.1)
    assert center == 3.0
    assert scale == pytest.approx(1.4826)
    # Flat series: MAD is 0, so the configured floor applies.
    assert robust_center_and_scale([5.0] * 10, min_scale=0.2) == (5.0, 0.2)


def test_robust_z_is_signed():
    assert robust_z(13.0, 10.0, 1.5) == pytest.approx(2.0)
    assert robust_z(7.0, 10.0, 1.5) == pytest.approx(-2.0)


def test_median_rejects_empty():
    with pytest.raises(ValueError):
        median([])


# --------------------------------------------------------------- rules

def test_pressure_limits_are_strict_and_configurable():
    assert evaluate_rules("pressure", 200.0, None, DEFAULT_CONFIG) is None
    assert evaluate_rules("pressure", 600.0, None, DEFAULT_CONFIG) is None
    low = evaluate_rules("pressure", 199.9, None, DEFAULT_CONFIG)
    assert low.anomaly_type == "pressure_low" and low.limit == 200.0
    high = evaluate_rules("pressure", 600.1, None, DEFAULT_CONFIG)
    assert high.anomaly_type == "pressure_high"
    relaxed = DetectionConfig(pressure=PressureRule(low_kpa=150.0, high_kpa=900.0))
    assert evaluate_rules("pressure", 190.0, None, relaxed) is None


def test_zero_flow_only_in_context():
    hit = evaluate_rules("flow", 0.0, 10.0, DEFAULT_CONFIG)
    assert hit.anomaly_type == "zero_flow" and hit.score == 1.0
    # Low-flow context (baseline below the context minimum): zero flow is not flagged.
    assert evaluate_rules("flow", 0.0, 0.5, DEFAULT_CONFIG) is None
    assert evaluate_rules("flow", 0.0, None, DEFAULT_CONFIG) is None


def test_flow_surge_and_deviation_thresholds():
    assert evaluate_rules("flow", 14.9, 10.0, DEFAULT_CONFIG) is None
    surge = evaluate_rules("flow", 15.0, 10.0, DEFAULT_CONFIG)
    assert surge.anomaly_type == "flow_surge" and surge.score == pytest.approx(0.5)
    assert evaluate_rules("flow", 5.1, 10.0, DEFAULT_CONFIG) is None
    dev = evaluate_rules("flow", 5.0, 10.0, DEFAULT_CONFIG)
    assert dev.anomaly_type == "flow_deviation" and dev.score == pytest.approx(0.5)


def test_flow_rule_without_baseline_is_silent():
    assert evaluate_rules("flow", 50.0, None, DEFAULT_CONFIG) is None


# ------------------------------------------------------ rule detections (engine)

def test_surge_detection_schema_and_severity():
    values = _flat(); values[15] = 16.0
    dets, _ = _run(values)
    assert len(dets) == 1
    d = dets[0]
    assert d["anomaly_type"] == "flow_surge" and d["method"] == "rule"
    assert d["severity"] == "high"  # ratio 0.6 >= high_ratio 0.5
    assert d["baseline"]["type"] == "rolling_median" and d["baseline"]["value"] == 10.0
    assert d["scope"] == "sensor" and d["data_source"] == "simulated"
    assert d["detection_id"] == "DT-SN-T-001-0015"
    for key in ("sensor_id", "asset_id", "zone_id", "timestamp", "score", "observed_value",
                "explanation", "data_quality", "needs_inspection"):
        assert key in d


def test_zero_flow_detection_in_context():
    values = _flat(); values[15] = 0.0
    dets, _ = _run(values)
    assert [d["anomaly_type"] for d in dets] == ["zero_flow"]


def test_flow_deviation_detection():
    values = _flat(); values[15] = 4.0
    dets, _ = _run(values)
    assert dets[0]["anomaly_type"] == "flow_deviation"
    assert dets[0]["score"] == pytest.approx(0.6)


def test_pressure_rule_detection_and_explanation_mentions_simulated():
    values = _flat(30, 400.0); values[10] = 150.0
    dets, _ = _run(values, sensor_type="pressure")
    assert dets[0]["anomaly_type"] == "pressure_low"
    assert "simulated" in dets[0]["explanation"].lower()
    assert "not an engineering standard" in dets[0]["explanation"]


def test_configurable_threshold_changes_classification():
    values = _flat(30, 400.0); values[15] = 190.0
    default_dets, _ = _run(values, sensor_type="pressure")
    assert default_dets[0]["anomaly_type"] == "pressure_low"
    relaxed = DetectionConfig(pressure=PressureRule(low_kpa=150.0))
    relaxed_dets, _ = _run(values, sensor_type="pressure", config=relaxed)
    assert relaxed_dets[0]["anomaly_type"] == "statistical_outlier"


# --------------------------------------------------- statistical detection

def test_statistical_outlier_on_pressure_without_rule_breach():
    values = _flat(30, 400.0); values[15] = 550.0  # inside pressure limits
    dets, _ = _run(values, sensor_type="pressure")
    assert len(dets) == 1
    d = dets[0]
    assert d["anomaly_type"] == "statistical_outlier" and d["method"] == "robust_z"
    assert d["score"] == pytest.approx(50.0)  # (550-400) / max(1.4826*0, 3.0)
    assert d["severity"] == "medium"  # |z| >= 2 * z_threshold
    assert d["baseline"]["scale"] == 3.0


def test_statistical_low_severity_for_moderate_z():
    values = _flat(); values[15] = 11.5  # z = 1.5 / 0.2 = 7.5, rule surge not met (< +50%)
    dets, _ = _run(values)
    assert dets[0]["anomaly_type"] == "statistical_outlier"
    assert dets[0]["score"] == pytest.approx(7.5)
    assert dets[0]["severity"] == "low"


def test_minimum_baseline_samples_enforced():
    values = [10.0, 10.0, 10.0, 10.0, 11.5]  # 4 neighbours max, below min_neighbours=8
    dets, _ = _run(values)
    assert dets == []


def test_baseline_reports_neighbour_count():
    values = _flat(); values[15] = 11.5
    dets, _ = _run(values)
    assert dets[0]["baseline"]["neighbours"] == 12  # 6 each side


# ------------------------------------------------------------ persistence

def test_persistent_run_is_escalated_and_isolated_spike_is_not():
    values = _flat(40)
    for i in (10, 11, 12):
        values[i] = 11.5
    values[30] = 11.5  # isolated
    dets, _ = _run(values)
    by_index = {int(d["detection_id"][-4:]): d for d in dets}
    assert sorted(by_index) == [10, 11, 12, 30]
    for i in (10, 11, 12):
        assert by_index[i]["persistent"] is True
        assert by_index[i]["run_length"] == 3
        assert by_index[i]["severity"] == "medium"  # low escalated one level
        assert by_index[i]["needs_inspection"] is True
        assert "Severity escalated" in by_index[i]["explanation"]
    assert by_index[30]["persistent"] is False
    assert by_index[30]["run_length"] == 1
    assert by_index[30]["severity"] == "low"
    assert by_index[30]["needs_inspection"] is False


def test_run_below_minimum_length_is_not_persistent():
    values = _flat(40)
    values[10] = 11.5
    values[11] = 11.5  # run of 2, min is 3
    dets, _ = _run(values)
    assert len(dets) == 2 and not any(d["persistent"] for d in dets)


# ----------------------------------------------------------- data quality

def test_bad_run_is_not_evidence_and_is_reported():
    values = _flat(); values[5] = values[6] = values[7] = 10.0
    qualities = {5: "bad", 6: "bad", 7: "bad"}
    dets, issues = _run(values, qualities=qualities)
    assert dets == []
    assert len(issues) == 3
    assert all(i["issue"] == "bad_quality_value" and i["excluded_from_evidence"] for i in issues)


def test_missing_readings_are_not_flagged_nor_used_as_neighbours():
    values = _flat(); values[4] = values[5] = values[6] = None
    values[9] = 11.5
    qualities = {4: "missing", 5: "missing", 6: "missing"}
    dets, issues = _run(values, qualities=qualities)
    assert [d["detection_id"] for d in dets] == ["DT-SN-T-001-0009"]
    assert dets[0]["baseline"]["neighbours"] == 9  # 12 candidates minus 3 missing
    assert {i["issue"] for i in issues} == {"missing_value"}
    assert not any(d["observed_value"] is None for d in dets)


def test_suspect_readings_excluded_by_default_and_optionally_included():
    values = _flat(); values[15] = 11.5
    qualities = {15: "suspect"}
    dets, issues = _run(values, qualities=qualities)
    assert dets == []
    assert issues[0]["issue"] == "suspect_value" and issues[0]["excluded_from_evidence"] is True
    inclusive = DetectionConfig(include_suspect=True)
    dets2, issues2 = _run(values, qualities=qualities, config=inclusive)
    assert len(dets2) == 1 and dets2[0]["data_quality"] == "suspect"
    assert issues2[0]["excluded_from_evidence"] is False


def test_data_quality_issues_are_not_detections():
    values = _flat(); values[3] = None
    qualities = {3: "missing"}
    dets, issues = _run(values, qualities=qualities)
    assert dets == [] and len(issues) == 1


# --------------------------------------------------------------- config

def test_default_config_is_valid_and_fingerprint_is_stable():
    DEFAULT_CONFIG.validate()
    assert config_fingerprint(DEFAULT_CONFIG) == config_fingerprint(DetectionConfig())
    assert config_fingerprint(DEFAULT_CONFIG) != config_fingerprint(DetectionConfig(include_suspect=True))


@pytest.mark.parametrize("bad", [
    DetectionConfig(pressure=PressureRule(low_kpa=600.0, high_kpa=200.0)),
    DetectionConfig(pressure=PressureRule(low_kpa=0.0)),
    DetectionConfig(flow=FlowRule(surge_pct=0.0)),
    DetectionConfig(flow=FlowRule(deviation_pct=1.0)),
    DetectionConfig(flow=FlowRule(context_min_flow_lps=0.01)),
    DetectionConfig(robust_z=RobustZConfig(min_neighbours=20)),
])
def test_invalid_config_is_rejected(bad):
    with pytest.raises(ValueError):
        bad.validate()


# ------------------------------------------------- reproducibility / dedup

def test_engine_is_deterministic():
    a = DetectionService().list_detections(limit=500)
    b = DetectionService().list_detections(limit=500)
    assert a == b


def test_detection_ids_are_unique_and_sorted_by_time(service):
    items = service.list_detections(limit=500)["items"]
    ids = [d["detection_id"] for d in items]
    assert len(ids) == len(set(ids))
    stamps = [d["timestamp"] for d in items]
    assert stamps == sorted(stamps)


# ============================================================ API (simulated)

def test_openapi_lists_detection_paths(client):
    paths = client.get("/openapi.json").json()["paths"]
    for path in ("/api/v1/detections", "/api/v1/detections/summary",
                 "/api/v1/detections/{detection_id}", "/api/v1/zones/{zone_id}/detections"):
        assert path in paths


def test_list_detections_baseline_counts(client):
    body = client.get(f"{API}/detections", params={"limit": 500}).json()
    assert body["total"] == 4 and body["count"] == 4
    assert body["data_source"] == "simulated"
    assert body["engine_version"] and len(body["config_fingerprint"]) == 12
    ids = {d["sensor_id"] for d in body["items"]}
    assert ids == {"SN-PR-009", "SN-FL-006", "SN-PR-002", "SN-FL-001"}


def test_list_is_sorted_ascending_by_timestamp(client):
    items = client.get(f"{API}/detections").json()["items"]
    stamps = [d["timestamp"] for d in items]
    assert stamps == sorted(stamps)


def test_pagination(client):
    page = client.get(f"{API}/detections", params={"limit": 2, "offset": 0}).json()
    assert page["count"] == 2 and page["total"] == 4
    rest = client.get(f"{API}/detections", params={"limit": 2, "offset": 2}).json()
    assert rest["count"] == 2
    assert {d["detection_id"] for d in page["items"]}.isdisjoint({d["detection_id"] for d in rest["items"]})


@pytest.mark.parametrize("params,expected_total", [
    ({"zone_id": "ZN-01"}, 2),
    ({"zone_id": "ZN-02"}, 0),
    ({"sensor_id": "SN-FL-001"}, 1),
    ({"anomaly_type": "zero_flow"}, 1),
    ({"anomaly_type": "statistical_outlier"}, 0),
    ({"severity": "high"}, 3),
    ({"severity": "medium"}, 1),
    ({"severity": "low"}, 0),
    ({"detection_method": "robust_z"}, 0),
    ({"detection_method": "rule"}, 4),
    ({"zone_id": "ZN-01", "anomaly_type": "zero_flow"}, 0),
])
def test_filters(client, params, expected_total):
    body = client.get(f"{API}/detections", params=params).json()
    assert body["total"] == expected_total
    for d in body["items"]:
        for key, value in params.items():
            field = {"detection_method": "method"}.get(key, key)
            assert d[field] == value


def test_time_range_filter(client):
    r = client.get(f"{API}/detections", params={
        "start_time": "2026-11-25T14:00:00Z", "end_time": "2026-11-25T16:00:00Z"})
    body = r.json()
    assert body["total"] == 1 and body["items"][0]["sensor_id"] == "SN-PR-009"


def test_time_range_is_inclusive(client):
    r = client.get(f"{API}/detections", params={
        "start_time": "2026-11-25T15:00:00Z", "end_time": "2026-11-25T15:00:00Z"})
    assert r.json()["total"] == 1


def test_time_range_naive_datetime_is_utc(client):
    a = client.get(f"{API}/detections", params={"start_time": "2026-11-25T14:00:00"}).json()
    b = client.get(f"{API}/detections", params={"start_time": "2026-11-25T14:00:00Z"}).json()
    assert a["total"] == b["total"]


def test_invalid_time_range_rejected(client):
    r = client.get(f"{API}/detections", params={
        "start_time": "2026-11-26T00:00:00Z", "end_time": "2026-11-25T00:00:00Z"})
    assert r.status_code == 422 and _err(r)["code"] == "invalid_query"


def test_time_range_over_limit_rejected(client):
    r = client.get(f"{API}/detections", params={
        "start_time": "2026-11-01T00:00:00Z", "end_time": "2026-12-15T00:00:00Z"})
    assert r.status_code == 422 and _err(r)["code"] == "invalid_query"


def test_invalid_enum_filters_rejected(client):
    for params in ({"anomaly_type": "leak"}, {"severity": "critical"}, {"detection_method": "ml"}):
        r = client.get(f"{API}/detections", params=params)
        assert r.status_code == 422 and _err(r)["code"] == "validation_error"


def test_unknown_filter_targets_return_404(client):
    assert client.get(f"{API}/detections", params={"zone_id": "ZN-99"}).status_code == 404  # pattern ok, unknown zone
    assert client.get(f"{API}/detections", params={"zone_id": "ZN-1"}).status_code == 422  # pattern mismatch
    assert client.get(f"{API}/detections", params={"sensor_id": "SN-PR-099"}).status_code == 404
    assert _err(client.get(f"{API}/detections", params={"sensor_id": "SN-PR-099"}))["code"] == "not_found"


def test_get_detection_by_id(client):
    r = client.get(f"{API}/detections/DT-SN-FL-001-0200")
    assert r.status_code == 200
    d = r.json()
    assert d["anomaly_type"] == "flow_surge" and d["observed_value"] == 48.0
    assert d["data_source"] == "simulated" and d["scope"] == "sensor"


def test_get_detection_unknown_and_malformed(client):
    r = client.get(f"{API}/detections/DT-SN-FL-001-0999")
    assert r.status_code == 404 and _err(r)["code"] == "not_found"
    assert client.get(f"{API}/detections/nope").status_code == 422


def test_detection_detail_matches_list_item(client):
    listed = {d["detection_id"]: d for d in client.get(f"{API}/detections").json()["items"]}
    for det_id, item in listed.items():
        assert client.get(f"{API}/detections/{det_id}").json() == item


def test_zone_endpoint_is_consistent_with_global_list(client):
    global_items = client.get(f"{API}/detections").json()["items"]
    for zone in ("ZN-01", "ZN-02", "ZN-03"):
        r = client.get(f"{API}/zones/{zone}/detections")
        assert r.status_code == 200
        body = r.json()
        assert body["zone_id"] == zone
        expected = [d for d in global_items if d["zone_id"] == zone]
        assert body["items"] == expected[:100]
        assert body["total"] == len(expected)
        assert "no zone-level leak conclusion" in body["scope_note"].lower()


def test_zone_endpoint_unknown_zone(client):
    r = client.get(f"{API}/zones/ZN-99/detections")
    assert r.status_code == 404 and _err(r)["code"] == "not_found"
    r2 = client.get(f"{API}/zones/ZN-9/detections")
    assert r2.status_code == 422  # pattern mismatch


def test_zone_endpoint_applies_filters(client):
    r = client.get(f"{API}/zones/ZN-01/detections", params={"anomaly_type": "flow_surge"})
    assert r.json()["total"] == 1
    r2 = client.get(f"{API}/zones/ZN-01/detections", params={"severity": "low"})
    assert r2.json()["total"] == 0


def test_summary_totals_and_breakdowns(client):
    body = client.get(f"{API}/detections/summary").json()
    assert body["total_detections"] == 4
    assert sum(body["by_severity"].values()) == 4
    assert sum(body["by_anomaly_type"].values()) == 4
    assert sum(body["by_method"].values()) == 4
    assert body["by_anomaly_type"]["zero_flow"] == 1
    assert body["by_severity"] == {"low": 0, "medium": 1, "high": 3}
    assert body["needs_inspection"] == 3
    assert {z["zone_id"] for z in body["affected_zones"]} == {"ZN-01", "ZN-03"}
    assert sorted(s["sensor_id"] for s in body["affected_sensors"]) == sorted(
        ["SN-PR-009", "SN-FL-006", "SN-PR-002", "SN-FL-001"])


def test_summary_data_quality_reported_separately(client):
    body = client.get(f"{API}/detections/summary").json()
    dq = body["data_quality"]
    assert dq["total_issues"] == 150
    assert dq["excluded_from_evidence"] == 150
    assert dq["by_issue"] == {"bad_quality_value": 5, "missing_value": 92, "suspect_value": 53}
    assert sum(dq["by_sensor"].values()) == dq["total_issues"]
    # Data-quality issues must not be counted as detections.
    assert body["total_detections"] == 4


def test_summary_respects_filters(client):
    zone1 = client.get(f"{API}/detections/summary", params={"zone_id": "ZN-01"}).json()
    assert zone1["total_detections"] == 2
    assert all(z["zone_id"] == "ZN-01" for z in zone1["affected_zones"])
    assert zone1["data_quality"]["total_issues"] < 150
    tr = client.get(f"{API}/detections/summary", params={
        "start_time": "2026-11-25T14:00:00Z", "end_time": "2026-11-25T16:00:00Z"}).json()
    assert tr["total_detections"] == 1


def test_summary_does_not_contain_financial_or_volume_estimates(client):
    body = client.get(f"{API}/detections/summary").json()
    body.pop("scope_note")  # the disclaimer legitimately says "no leak locations"
    text = json.dumps(body).lower()
    for forbidden in ("saving", "cost", "revenue", "volume", "litre", "liter", "m3", "location"):
        assert forbidden not in text, forbidden


def test_summary_empty_filter_returns_zeros(client):
    body = client.get(f"{API}/detections/summary", params={"severity": "low"}).json()
    assert body["total_detections"] == 0
    assert body["affected_zones"] == [] and body["affected_sensors"] == []


def test_all_responses_labelled_simulated(client):
    urls = [f"{API}/detections", f"{API}/detections/summary", f"{API}/detections/DT-SN-FL-001-0200",
            f"{API}/zones/ZN-01/detections"]
    for url in urls:
        body = client.get(url).json()
        assert body["data_source"] == "simulated", url
    for d in client.get(f"{API}/detections").json()["items"]:
        assert d["data_source"] == "simulated"
        assert "simulated" in d["explanation"].lower()


def test_api_is_reproducible_across_app_instances():
    from tests.conftest import make_auth_headers

    headers = make_auth_headers("operator")
    with TestClient(create_app()) as c1, TestClient(create_app()) as c2:
        c1.headers.update(headers)
        c2.headers.update(headers)
        assert c1.get(f"{API}/detections", params={"limit": 500}).json() == \
            c2.get(f"{API}/detections", params={"limit": 500}).json()


def test_no_confirmed_leak_language(client):
    text = json.dumps(client.get(f"{API}/detections").json()).lower()
    assert "confirmed leak" not in text
    assert "leak_location" not in text


# ================================================ Phase 1–3 regression smoke

def test_phase1_health_and_items_still_work(client):
    assert client.get("/health").status_code == 200
    assert client.get(f"{API}/items").status_code == 200


def test_phase2_placeholders_still_501(client):
    r = client.post(f"{API}/files", json={})
    assert r.status_code == 501


def test_phase3_endpoints_still_work(client):
    assert client.get(f"{API}/sensors").json()["count"] == 18
    assert client.get(f"{API}/readings", params={"limit": 1}).json()["total"] == 18 * 288
    assert client.get(f"{API}/zones/ZN-01/readings/latest").status_code == 200
    assert client.get(f"{API}/zones").status_code == 200
