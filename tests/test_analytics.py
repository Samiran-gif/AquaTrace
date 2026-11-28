"""Phase 7 operational analytics tests (SIMULATED data).

Analytics is read-only. Expected values come from the Phase 3-6 simulated dataset. Inspection
tasks are reset per test so workflow-dependent figures are deterministic.
"""

import json
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.detection.engine import ANOMALY_TYPES, SEVERITIES
from app.main import create_app
from app.services.analytics import MISSING_SHARE_WARNING, SUSPECT_SHARE_WARNING, analytics_service
from app.services.inspections import inspection_service
from tests.conftest import make_auth_headers

API = "/api/v1/analytics"


@pytest.fixture(scope="module")
def client():
    with TestClient(create_app()) as c:
        c.headers.update(make_auth_headers("operator"))
        yield c


@pytest.fixture(autouse=True)
def _reset_inspections():
    inspection_service.reset()
    yield
    inspection_service.reset()


# ------------------------------------------------------------------ overview

def test_overview_asset_and_zone_totals(client):
    body = client.get(f"{API}/overview").json()
    assert body["assets"] == {"nodes": 12, "pipelines": 17, "total": 29}
    assert body["zones"] == {"total": 3}


def test_overview_sensor_totals_and_status(client):
    s = client.get(f"{API}/overview").json()["sensors"]
    assert s["total"] == 18
    assert s["by_type"] == {"flow": 6, "pressure": 12}
    assert s["by_status"] == {"operational": 15, "degraded": 1, "maintenance": 1, "offline": 1}
    assert sum(s["by_status"].values()) == s["total"]


def test_overview_readings_reconcile_to_total(client):
    r = client.get(f"{API}/overview").json()["readings"]
    assert r["total"] == 18 * 288 == 5184
    assert sum(r["by_quality"].values()) == r["total"]
    assert r["by_quality"] == {"good": 5034, "suspect": 53, "bad": 5, "missing": 92}
    assert r["usable_share"] == round(5034 / 5184, 4)


def test_overview_anomalies_match_phase4(client):
    a = client.get(f"{API}/overview").json()["anomalies"]
    assert a["total"] == 4
    assert a["by_type"]["pressure_high"] == 1 and a["by_type"]["zero_flow"] == 1
    assert a["by_type"]["pressure_low"] == 1 and a["by_type"]["flow_surge"] == 1
    assert set(a["by_type"]) == set(ANOMALY_TYPES)
    assert sum(a["by_severity"].values()) == 4 and set(a["by_severity"]) == set(SEVERITIES)
    assert a["by_method"] == {"rule": 4, "robust_z": 0}
    assert a["data_quality_issues"] == 150


def test_overview_priorities_match_phase5(client):
    p = client.get(f"{API}/overview").json()["priorities"]
    assert p["total_assets"] == 29
    assert p["by_category"] == {"critical": 0, "high": 0, "moderate": 3, "low": 15, "insufficient_evidence": 11}


def test_overview_inspections_empty_then_counts(client):
    assert client.get(f"{API}/overview").json()["inspections"]["total"] == 0
    client.post("/api/v1/inspections", json={"asset_id": "ND-009"})
    body = client.get(f"{API}/overview").json()["inspections"]
    assert body["total"] == 1 and body["by_status"]["open"] == 1


def test_overview_is_labelled_simulated(client):
    body = client.get(f"{API}/overview").json()
    assert body["data_source"] == "simulated" and body["generated_from"] == "simulated"
    assert "SIMULATED" in body["note"]


def test_overview_is_read_only(client):
    before = client.get("/api/v1/inspections/summary").json()
    client.get(f"{API}/overview")
    client.get(f"{API}/trends")
    client.get(f"{API}/insights")
    assert client.get("/api/v1/inspections/summary").json() == before


def test_overview_reproducible(client):
    assert client.get(f"{API}/overview").json() == client.get(f"{API}/overview").json()


# ------------------------------------------------------------------ zones

def test_zones_list_covers_all_zones(client):
    body = client.get(f"{API}/zones").json()
    assert body["count"] == 3
    assert [z["zone_id"] for z in body["items"]] == ["ZN-01", "ZN-02", "ZN-03"]


def test_zone_asset_counts_reconcile(client):
    items = {z["zone_id"]: z for z in client.get(f"{API}/zones").json()["items"]}
    assert items["ZN-01"]["assets"] == {"nodes": 4, "pipelines": 7, "total": 11}
    assert items["ZN-02"]["assets"] == {"nodes": 4, "pipelines": 7, "total": 11}
    assert items["ZN-03"]["assets"] == {"nodes": 4, "pipelines": 3, "total": 7}
    assert sum(z["assets"]["total"] for z in items.values()) == 29


def test_zone_sensor_coverage(client):
    z = client.get(f"{API}/zones/ZN-01").json()
    assert z["sensors"]["total"] == 6
    assert 0 < z["sensors"]["assets_with_sensor"] <= z["assets"]["total"]
    assert z["sensors"]["coverage_share"] == round(z["sensors"]["assets_with_sensor"] / z["assets"]["total"], 4)


def test_zone_sensor_totals_sum_to_global(client):
    items = client.get(f"{API}/zones").json()["items"]
    assert sum(z["sensors"]["total"] for z in items) == 18


def test_zone_detection_totals_sum_to_global(client):
    items = client.get(f"{API}/zones").json()["items"]
    assert sum(z["anomalies"]["total"] for z in items) == 4
    by_zone = {z["zone_id"]: z["anomalies"]["total"] for z in items}
    assert by_zone == {"ZN-01": 2, "ZN-02": 0, "ZN-03": 2}


def test_zone_detail_recent_detections_ordered_newest_first(client):
    z = client.get(f"{API}/zones/ZN-01").json()
    ts = [d["timestamp"] for d in z["recent_detections"]]
    assert ts == sorted(ts, reverse=True)
    assert all(d["detection_id"].startswith("DT-") for d in z["recent_detections"])


def test_zone_detail_has_priority_and_inspection_blocks(client):
    z = client.get(f"{API}/zones/ZN-03").json()
    assert z["priorities"]["total_assets"] == 7
    assert z["inspections"]["total"] == 0


def test_zone_detail_unknown_zone_404(client):
    assert client.get(f"{API}/zones/ZN-99").status_code == 404


def test_zone_detail_bad_pattern_422(client):
    assert client.get(f"{API}/zones/ZN-1").status_code == 422


def test_zone_reading_quality_indicators(client):
    r = client.get(f"{API}/zones/ZN-02").json()["readings"]
    assert sum(r["by_quality"].values()) == r["total"]


def test_zone_inspection_counts_reflect_workflow(client):
    client.post("/api/v1/inspections", json={"asset_id": "ND-009"})  # ZN-03
    z3 = client.get(f"{API}/zones/ZN-03").json()["inspections"]
    z1 = client.get(f"{API}/zones/ZN-01").json()["inspections"]
    assert z3["total"] == 1 and z3["by_status"]["open"] == 1
    assert z1["total"] == 0


def test_empty_zone_without_data_has_zero_detections_not_error(client):
    z = client.get(f"{API}/zones/ZN-02").json()
    assert z["anomalies"]["total"] == 0
    assert z["recent_detections"] == []


# ------------------------------------------------------------------ trends

def test_trends_default_bucket_and_shape(client):
    body = client.get(f"{API}/trends").json()
    assert body["bucket"] == "day"
    assert body["anomaly_trend"] and body["reading_quality_trend"]
    assert body["data_source"] == "simulated"


def test_anomaly_trend_totals_match_detections(client):
    series = client.get(f"{API}/trends").json()["anomaly_trend"]
    assert sum(p["total"] for p in series) == 4
    assert [p["period"] for p in series] == sorted(p["period"] for p in series)


def test_anomaly_trend_by_type_consistent(client):
    for p in client.get(f"{API}/trends").json()["anomaly_trend"]:
        assert sum(p["by_type"].values()) == p["total"]


def test_reading_trend_totals_match_window(client):
    series = client.get(f"{API}/trends").json()["reading_quality_trend"]
    assert sum(p["total"] for p in series) == 5184
    assert {p["period"] for p in series} == {"2026-11-25", "2026-11-26", "2026-11-27"}


def test_reading_trend_usable_share_bounded(client):
    for p in client.get(f"{API}/trends").json()["reading_quality_trend"]:
        assert p["usable_share"] is None or 0 <= p["usable_share"] <= 1


def test_trend_time_range_filters_inclusive(client):
    start = "2026-11-26T00:00:00Z"
    end = "2026-11-26T23:59:59Z"
    series = client.get(f"{API}/trends", params={"start_time": start, "end_time": end}).json()["anomaly_trend"]
    assert [p["period"] for p in series] == ["2026-11-26"]
    assert sum(p["total"] for p in series) == 2


def test_trend_range_with_no_data_is_empty(client):
    body = client.get(f"{API}/trends", params={"start_time": "2030-01-01T00:00:00Z",
                                               "end_time": "2030-01-02T00:00:00Z"}).json()
    assert body["anomaly_trend"] == [] and body["reading_quality_trend"] == []


def test_trend_zone_filter(client):
    series = client.get(f"{API}/trends", params={"zone_id": "ZN-02"}).json()["anomaly_trend"]
    assert series == []


def test_trend_sensor_filter(client):
    series = client.get(f"{API}/trends", params={"sensor_id": "SN-FL-001"}).json()["anomaly_trend"]
    assert sum(p["total"] for p in series) == 1


def test_trend_sensor_reading_totals(client):
    series = client.get(f"{API}/trends", params={"sensor_id": "SN-PR-001"}).json()["reading_quality_trend"]
    assert sum(p["total"] for p in series) == 288


def test_inspection_completion_trend_empty_without_completions(client):
    body = client.get(f"{API}/trends").json()["inspection_completion_trend"]
    assert body["series"] == [] and body["total_completed_in_range"] == 0


def test_inspection_completion_trend_counts_completion_day(client):
    iid = client.post("/api/v1/inspections", json={"asset_id": "ND-009", "assigned_to": "crew-a"}).json()["inspection_id"]
    client.patch(f"/api/v1/inspections/{iid}", json={"status": "completed"})
    body = client.get(f"{API}/trends").json()["inspection_completion_trend"]
    assert body["total_completed_in_range"] == 1
    assert sum(p["completed"] for p in body["series"]) == 1


def test_trend_rejects_inverted_range(client):
    r = client.get(f"{API}/trends", params={"start_time": "2026-11-27T00:00:00Z",
                                            "end_time": "2026-11-26T00:00:00Z"})
    assert r.status_code == 422


def test_trend_rejects_range_over_31_days(client):
    r = client.get(f"{API}/trends", params={"start_time": "2026-01-01T00:00:00Z",
                                            "end_time": "2026-03-01T00:00:00Z"})
    assert r.status_code == 422


def test_trend_rejects_unknown_bucket(client):
    assert client.get(f"{API}/trends", params={"bucket": "hour"}).status_code == 422


def test_trend_rejects_unknown_zone_and_sensor(client):
    assert client.get(f"{API}/trends", params={"zone_id": "ZN-99"}).status_code == 404
    assert client.get(f"{API}/trends", params={"sensor_id": "SN-PR-099"}).status_code == 404
    assert client.get(f"{API}/trends", params={"sensor_id": "SN-XX-999"}).status_code == 422  # bad pattern


def test_trend_rejects_bad_pattern(client):
    assert client.get(f"{API}/trends", params={"zone_id": "ZN-1"}).status_code == 422


def test_trend_naive_datetime_treated_as_utc(client):
    naive = client.get(f"{API}/trends", params={"start_time": "2026-11-26T00:00:00",
                                                "end_time": "2026-11-26T23:59:59"}).json()
    aware = client.get(f"{API}/trends", params={"start_time": "2026-11-26T00:00:00Z",
                                                "end_time": "2026-11-26T23:59:59Z"}).json()
    assert naive["anomaly_trend"] == aware["anomaly_trend"]


# ------------------------------------------------------------------ insights

def test_insights_shape_and_limitations(client):
    body = client.get(f"{API}/insights").json()
    assert body["count"] == len(body["items"]) > 0
    assert body["data_source"] == "simulated"
    assert any("not causal" in s for s in body["limitations"])
    assert set(body["thresholds"]) == {"zone_detection_share", "missing_share", "suspect_share"}


def test_insights_every_item_is_labelled_and_evidenced(client):
    for item in client.get(f"{API}/insights").json()["items"]:
        assert item["data_source"] == "simulated"
        assert item["level"] in ("info", "warning")
        assert item["evidence"]
        assert item["text"]


def test_insights_zone_concentration_uses_threshold(client):
    items = [i for i in client.get(f"{API}/insights").json()["items"]
             if i["rule"] == "zone_detection_concentration"]
    assert {i["subject"] for i in items} == {"ZN-01", "ZN-03"}
    for i in items:
        assert i["evidence"]["share"] >= 0.5


def test_insights_no_causal_or_predictive_language(client):
    # Limitation disclaimers mention "no predictive claims"; the check is for affirmative claims only.
    text = json.dumps(client.get(f"{API}/insights").json()).lower()
    for forbidden in ("caused by", "will fail", "confirmed leak", "leak detected", "is predicted to"):
        assert forbidden not in text


def test_insights_data_quality_warnings_use_thresholds(client):
    items = client.get(f"{API}/insights").json()["items"]
    for i in items:
        if i["rule"] == "data_quality_missing":
            assert i["evidence"]["share"] >= MISSING_SHARE_WARNING
        if i["rule"] == "data_quality_suspect":
            assert i["evidence"]["share"] >= SUSPECT_SHARE_WARNING


def test_insights_flag_non_operational_sensors(client):
    subjects = {i["subject"] for i in client.get(f"{API}/insights").json()["items"]
                if i["rule"] == "sensor_status"}
    assert subjects == {"SN-PR-005", "SN-FL-002", "SN-FL-004"}


def test_insights_report_insufficient_evidence_assets(client):
    item = next(i for i in client.get(f"{API}/insights").json()["items"]
                if i["rule"] == "insufficient_evidence_assets")
    assert item["evidence"]["count"] == 11 and len(item["evidence"]["asset_ids"]) == 11


def test_insights_empty_inspection_state(client):
    rules = {i["rule"] for i in client.get(f"{API}/insights").json()["items"]}
    assert "no_inspection_tasks" in rules and "inspection_workload" not in rules


def test_insights_inspection_workload_when_tasks_exist(client):
    client.post("/api/v1/inspections", json={"asset_id": "ND-009"})
    items = {i["rule"]: i for i in client.get(f"{API}/insights").json()["items"]}
    assert "no_inspection_tasks" not in items
    assert items["inspection_workload"]["evidence"] == {"active": 1, "total": 1}


def test_insights_are_deterministic(client):
    assert client.get(f"{API}/insights").json() == client.get(f"{API}/insights").json()


def test_insights_warnings_sorted_before_info(client):
    levels = [i["level"] for i in client.get(f"{API}/insights").json()["items"]]
    assert levels == sorted(levels, key=lambda lv: 0 if lv == "warning" else 1)


# ------------------------------------------------------------------ service-level checks

def test_service_zone_block_rejects_nothing_for_valid_zone():
    block = analytics_service.zone("ZN-01")
    assert block["zone_id"] == "ZN-01"


def test_service_trend_bucket_validation():
    from app.core.errors import InvalidQueryError
    with pytest.raises(InvalidQueryError):
        analytics_service.trends(bucket="week")


def test_service_trend_naive_range_is_utc():
    body = analytics_service.trends(start=datetime(2026, 11, 26), end=datetime(2026, 11, 26, 23, 59))
    assert body["range"]["start"].startswith("2026-11-26T00:00:00")


def test_empty_store_overview_has_no_division_errors():
    inspection_service.reset()
    body = analytics_service.overview()
    assert body["inspections"]["total"] == 0
    assert all(v == 0 for v in body["inspections"]["by_status"].values())


def test_regression_phase_endpoints_still_respond(client):
    for path in ("/api/v1/zones", "/api/v1/sensors", "/api/v1/detections", "/api/v1/priorities",
                 "/api/v1/inspections", "/health"):
        assert client.get(path).status_code == 200, path
