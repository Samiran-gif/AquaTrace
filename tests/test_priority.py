"""Phase 5 asset priority tests (SIMULATED data).

Scoring and boundary tests use small synthetic inputs built here. API tests run against the
Phase 3 simulated dataset and the Phase 4 detections; no simulated data is modified.
"""

import json

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.main import create_app
from app.priority.config import CategoryBounds, PriorityConfig, SeverityPoints
from app.priority.scoring import category_for, distinct_evidence, evidence_strength, score_asset
from app.services.priority import CATEGORIES, PriorityService

API = "/api/v1"
CFG = PriorityConfig()


def _det(det_id, sensor="SN-FL-001", atype="flow_surge", severity="medium", persistent=False):
    return {"detection_id": det_id, "sensor_id": sensor, "anomaly_type": atype,
            "severity": severity, "persistent": persistent}


def _score(**kw):
    base = dict(status="operational", detections=[], usable_readings=500, config=CFG)
    base.update(kw)
    return score_asset(**base)


@pytest.fixture(scope="module")
def client():
    from tests.conftest import make_auth_headers

    with TestClient(create_app()) as c:
        c.headers.update(make_auth_headers("operator"))
        yield c


@pytest.fixture(scope="module")
def svc():
    return PriorityService()


# ------------------------------------------------------------------ configuration

def test_default_config_is_valid_and_documented_boundaries():
    CFG.validate()
    assert (CFG.categories.critical_min, CFG.categories.high_min, CFG.categories.moderate_min) == (70, 45, 20)


@pytest.mark.parametrize("bounds", [
    CategoryBounds(critical_min=40, high_min=45, moderate_min=20),   # critical below high
    CategoryBounds(critical_min=70, high_min=45, moderate_min=45),   # moderate equals high
    CategoryBounds(critical_min=101, high_min=45, moderate_min=20),  # above 100
    CategoryBounds(critical_min=70, high_min=45, moderate_min=0),    # zero lower bound
])
def test_invalid_category_bounds_rejected(bounds):
    with pytest.raises(ValueError):
        PriorityConfig(categories=bounds).validate()


def test_invalid_severity_points_rejected():
    with pytest.raises(ValueError):
        PriorityConfig(severity_points=SeverityPoints(low=5, medium=3, high=20)).validate()


def test_invalid_scalar_config_rejected():
    for bad in (
        PriorityConfig(persistence_bonus=-1),
        PriorityConfig(evidence_cap=0),
        PriorityConfig(min_usable_readings=0),
        PriorityConfig(evidence_moderate_usable=0),
        PriorityConfig(evidence_moderate_usable=500, evidence_full_usable=200),
        PriorityConfig(status_points={"degraded": -1.0}),
    ):
        with pytest.raises(ValueError):
            bad.validate()


# ------------------------------------------------------------------ categories and boundaries

@pytest.mark.parametrize("score,expected", [
    (100, "critical"), (70, "critical"), (69.99, "high"), (45, "high"),
    (44.99, "moderate"), (20, "moderate"), (19.99, "low"), (0, "low"), (None, "insufficient_evidence"),
])
def test_category_boundaries_are_inclusive_at_lower_bound(score, expected):
    assert category_for(score, CFG) == expected


@pytest.mark.parametrize("usable,expected", [
    (0, "insufficient"), (59, "insufficient"), (60, "low"), (99, "low"),
    (100, "moderate"), (199, "moderate"), (200, "full"),
])
def test_evidence_strength_boundaries(usable, expected):
    assert evidence_strength(usable, CFG) == expected


# ------------------------------------------------------------------ scoring

def test_no_evidence_and_operational_scores_zero_low():
    r = _score()
    assert r.score == 0.0 and r.category == "low" and r.factors == []


def test_single_medium_detection_scores_severity_points():
    r = _score(detections=[_det("D1", severity="medium")])
    assert r.score == CFG.severity_points.medium
    assert [f.name for f in r.factors] == ["severity"]


def test_severity_points_by_level():
    for sev, pts in (("low", 5), ("medium", 12), ("high", 20)):
        assert _score(detections=[_det("D1", severity=sev)]).score == pts


def test_duplicate_detections_from_same_sensor_and_type_count_once():
    dets = [_det(f"D{i}", severity="medium") for i in range(10)]
    r = _score(detections=dets)
    assert r.score == CFG.severity_points.medium
    assert r.distinct_items == 1
    assert len(r.contributing_ids) == 10  # raw count is still reported for transparency


def test_duplicate_keeps_strongest_severity():
    dets = [_det("D2", severity="low"), _det("D1", severity="high")]
    items = distinct_evidence(dets)
    assert len(items) == 1 and items[0]["severity"] == "high" and items[0]["detection_id"] == "D1"


def test_distinct_sensors_each_contribute():
    dets = [_det("D1", sensor="SN-FL-001"), _det("D2", sensor="SN-FL-002")]
    assert _score(detections=dets).score == 2 * CFG.severity_points.medium


def test_persistence_bonus_applied_once():
    dets = [_det("D1", persistent=True), _det("D2", sensor="SN-FL-002", persistent=True)]
    r = _score(detections=dets)
    names = [f.name for f in r.factors]
    assert names.count("persistence") == 1
    assert r.score == 2 * CFG.severity_points.medium + CFG.persistence_bonus


def test_multi_type_bonus_per_additional_type():
    dets = [_det("D1", atype="flow_surge"), _det("D2", atype="zero_flow"), _det("D3", atype="pressure_low")]
    r = _score(detections=dets)
    mt = [f for f in r.factors if f.name == "multi_type"]
    assert len(mt) == 1 and mt[0].points == 2 * CFG.multi_type_bonus


def test_evidence_cap_limits_detection_points():
    dets = [_det(f"D{i}", sensor=f"SN-X-{i:03d}", severity="high", atype="pressure_high") for i in range(10)]
    r = _score(detections=dets)
    assert any(f.name == "evidence_cap" for f in r.factors)
    evidence_total = sum(f.points for f in r.factors if f.name != "asset_status")
    assert evidence_total == CFG.evidence_cap


def test_status_contributes_and_is_capped():
    assert _score(status="degraded").score == CFG.status_points["degraded"]
    capped = PriorityConfig(status_points={"degraded": 50.0}, status_cap=8.0)
    assert _score(status="degraded", config=capped).score == 8.0


def test_total_score_never_exceeds_100():
    many = [_det(f"D{i}", sensor=f"SN-X-{i:03d}", severity="high", atype=t, persistent=True)
            for i, t in enumerate(["pressure_low", "pressure_high", "flow_surge", "zero_flow", "flow_deviation"])]
    r = _score(detections=many, status="degraded")
    assert r.score <= 100.0


# ------------------------------------------------------------------ evidence strength and quality

def test_insufficient_evidence_returns_no_score_even_with_detections():
    r = _score(detections=[_det("D1", severity="high")], usable_readings=10)
    assert r.score is None
    assert r.category == "insufficient_evidence"
    assert r.evidence_strength == "insufficient"
    assert r.factors == []


def test_missing_data_adds_no_risk():
    full = _score(usable_readings=500)
    sparse = _score(usable_readings=150)
    assert full.score == sparse.score == 0.0


def test_evidence_strength_is_separate_from_score():
    r = _score(detections=[_det("D1", severity="high")], usable_readings=120)
    assert r.score == CFG.severity_points.high and r.evidence_strength == "moderate"


def test_status_is_not_counted_as_evidence_for_insufficient_asset():
    r = _score(status="degraded", usable_readings=5)
    assert r.score is None


# ------------------------------------------------------------------ determinism of de-duplication

def test_distinct_evidence_is_order_independent():
    a = [_det("D2", severity="low"), _det("D1", severity="medium"), _det("D3", sensor="SN-FL-002")]
    b = list(reversed(a))
    assert distinct_evidence(a) == distinct_evidence(b)


def test_contributing_ids_are_sorted():
    r = _score(detections=[_det("DT-B"), _det("DT-A", sensor="SN-FL-002")])
    assert r.contributing_ids == sorted(r.contributing_ids)


# ------------------------------------------------------------------ service aggregation (simulated data)

def test_every_network_asset_is_scored_once(svc):
    rows = svc.list_priorities(limit=500)["items"]
    assert len(rows) == 29  # 12 nodes + 17 pipelines
    assert len({r["asset_id"] for r in rows}) == 29


def test_simulated_detections_map_to_their_assets(svc):
    by_id = {r["asset_id"]: r for r in svc.list_priorities(limit=500)["items"]}
    assert by_id["ND-009"]["contributing_detection_count"] == 1  # SN-PR-009 -> ND-009
    assert by_id["ND-002"]["contributing_detection_count"] == 1  # SN-PR-002 -> ND-002
    assert by_id["PL-001"]["contributing_detection_count"] == 1  # SN-FL-001 -> PL-001
    assert by_id["PL-017"]["contributing_detection_count"] == 1  # SN-FL-006 -> PL-017


def test_simulated_run_has_no_inspection_candidates(svc):
    s = svc.summary()
    assert s["inspection_candidates"]["count"] == 0
    assert s["category_distribution"]["critical"] == 0 and s["category_distribution"]["high"] == 0


def test_insufficient_evidence_assets_have_null_score(svc):
    rows = svc.list_priorities(limit=500)["items"]
    insuff = [r for r in rows if r["priority_category"] == "insufficient_evidence"]
    assert insuff and all(r["priority_score"] is None for r in insuff)
    assert all(r["evidence_strength"] == "insufficient" for r in insuff)


def test_missing_only_assets_are_insufficient_not_high_risk(svc):
    # PL-003 has no sensor at all: it must not be scored as risky.
    r = svc.get_priority("PL-003")
    assert r["priority_category"] == "insufficient_evidence" and r["priority_score"] is None


def test_neighbour_context_is_listed_but_not_added_to_score(svc):
    r = svc.get_priority("ND-009")
    assert r["priority_score"] == 12.0  # own evidence only
    assert all(n["related_id"] != "ND-009" for n in r["neighbour_context"])
    assert r["neighbour_context"], "node should list adjacent pipelines/nodes"


def test_pipeline_neighbours_are_its_endpoints(svc):
    # PL-001 runs ND-001 -> ND-005 (node ids are numbered column-major).
    r = svc.get_priority("PL-001")
    assert {n["related_id"] for n in r["neighbour_context"]} == {"ND-001", "ND-005"}


def test_scoring_is_reproducible_across_service_instances():
    a = PriorityService().list_priorities(limit=500)
    b = PriorityService().list_priorities(limit=500)
    assert json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True)


def test_detail_explanations_are_deterministic_templates(svc):
    r = svc.get_priority("PL-001")
    assert r["score_calculation"].startswith("Score = min(100,")
    assert r["data_source"] == "simulated"
    assert any("not a failure probability" in s for s in r["limitations"])


# ------------------------------------------------------------------ recommended actions

def test_action_never_claims_confirmed_fault(svc):
    for row in svc.list_priorities(limit=500)["items"]:
        text = row["recommended_action"].lower()
        assert "confirmed leak" not in text.replace("not confirmed", "")
        assert "burst" not in text and "failed" not in text


def test_action_for_insufficient_evidence_asks_for_sensor_verification(svc):
    r = svc.get_priority("PL-003")
    assert "Verify sensor operation" in r["recommended_action"]


def test_action_for_degraded_asset_without_detections_mentions_status(svc):
    r = svc.get_priority("ND-012")  # degraded node, no detections
    assert "degraded" in r["recommended_action"]


def test_action_for_flow_detection_suggests_neighbouring_pipeline_comparison(svc):
    r = svc.get_priority("PL-001")
    assert "neighbouring pipelines" in r["recommended_action"]


def test_action_for_pressure_detection_suggests_neighbouring_node_comparison(svc):
    r = svc.get_priority("ND-009")
    assert "neighbouring nodes" in r["recommended_action"]


# ------------------------------------------------------------------ API: list, filters, sorting, paging

def test_list_endpoint_shape(client):
    r = client.get(f"{API}/priorities")
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 29 and body["count"] == 29 and body["data_source"] == "simulated"
    assert {"priority_config_fingerprint", "detection_config_fingerprint", "engine_version"} <= body.keys()
    item = body["items"][0]
    for key in ("asset_id", "asset_type", "zone_id", "priority_score", "priority_category",
                "contributing_detection_count", "contributing_detection_ids", "evidence_summary",
                "data_quality_summary", "recommended_action", "evidence_strength", "data_source"):
        assert key in item


def test_filter_by_zone(client):
    body = client.get(f"{API}/priorities", params={"zone_id": "ZN-03"}).json()
    assert body["total"] == 7 and all(i["zone_id"] == "ZN-03" for i in body["items"])


def test_filter_by_asset_type(client):
    body = client.get(f"{API}/priorities", params={"asset_type": "node", "limit": 500}).json()
    assert body["total"] == 12 and all(i["asset_type"] == "node" for i in body["items"])


def test_filter_by_category(client):
    body = client.get(f"{API}/priorities", params={"category": "insufficient_evidence"}).json()
    assert body["total"] == 11 and all(i["priority_category"] == "insufficient_evidence" for i in body["items"])


def test_filter_by_evidence_strength(client):
    body = client.get(f"{API}/priorities", params={"evidence_strength": "moderate"}).json()
    assert body["total"] == 1 and body["items"][0]["asset_id"] == "PL-010"


def test_filter_by_score_range_excludes_unscored(client):
    body = client.get(f"{API}/priorities", params={"min_score": 10, "limit": 500}).json()
    assert body["total"] > 0 and all(i["priority_score"] is not None and i["priority_score"] >= 10
                                     for i in body["items"])


def test_inspection_only_returns_empty_on_simulated_data(client):
    body = client.get(f"{API}/priorities", params={"inspection_only": "true"}).json()
    assert body["total"] == 0 and body["items"] == []


def test_sort_by_score_desc_puts_unscored_last(client):
    items = client.get(f"{API}/priorities", params={"limit": 500}).json()["items"]
    scores = [i["priority_score"] for i in items]
    scored = [s for s in scores if s is not None]
    assert scored == sorted(scored, reverse=True)
    assert scores[len(scored):] == [None] * (len(scores) - len(scored))


def test_sort_by_asset_id_ascending(client):
    ids = [i["asset_id"] for i in client.get(f"{API}/priorities",
                                              params={"sort": "asset_id", "order": "asc", "limit": 500}).json()["items"]]
    assert ids == sorted(ids)


def test_sort_by_zone_id_descending(client):
    zones = [i["zone_id"] for i in client.get(f"{API}/priorities",
                                              params={"sort": "zone_id", "order": "desc", "limit": 500}).json()["items"]]
    assert zones == sorted(zones, reverse=True)


def test_pagination_pages_are_disjoint_and_complete(client):
    full = [i["asset_id"] for i in client.get(f"{API}/priorities", params={"limit": 500}).json()["items"]]
    p1 = client.get(f"{API}/priorities", params={"limit": 10, "offset": 0}).json()
    p2 = client.get(f"{API}/priorities", params={"limit": 10, "offset": 10}).json()
    p3 = client.get(f"{API}/priorities", params={"limit": 10, "offset": 20}).json()
    got = [i["asset_id"] for p in (p1, p2, p3) for i in p["items"]]
    assert got == full and len(set(got)) == 29
    assert p3["count"] == 9 and p3["total"] == 29


def test_offset_past_end_returns_empty_page(client):
    body = client.get(f"{API}/priorities", params={"offset": 1000}).json()
    assert body["items"] == [] and body["total"] == 29


def test_list_is_reproducible_over_http(client):
    a = client.get(f"{API}/priorities", params={"limit": 500}).json()
    b = client.get(f"{API}/priorities", params={"limit": 500}).json()
    assert a == b


# ------------------------------------------------------------------ API: detail

def test_detail_endpoint_has_factors_and_references(client):
    r = client.get(f"{API}/priorities/PL-001")
    assert r.status_code == 200
    body = r.json()
    assert body["asset_id"] == "PL-001"
    assert body["scoring_factors"] and body["scoring_factors"][0]["name"] == "severity"
    assert body["evidence_references"][0]["detection_id"].startswith("DT-SN-FL-001-")
    assert body["limitations"] and body["thresholds"]["min_usable_readings"] == 60
    assert any("not a failure probability" in s for s in body["limitations"])
    assert body["sensor_ids"] == ["SN-FL-001"]


def test_detail_unknown_asset_returns_404(client):
    r = client.get(f"{API}/priorities/ND-099")
    assert r.status_code == 404 and r.json()["error"]["code"] == "not_found"


def test_detail_malformed_asset_id_returns_422(client):
    assert client.get(f"{API}/priorities/XX-1").status_code == 422
    assert client.get(f"{API}/priorities/nope").status_code == 422


# ------------------------------------------------------------------ API: zone endpoint

def test_zone_endpoint_scopes_to_zone(client):
    body = client.get(f"{API}/zones/ZN-02/priorities", params={"limit": 500}).json()
    assert body["zone_id"] == "ZN-02"
    assert body["total"] == 11 and all(i["zone_id"] == "ZN-02" for i in body["items"])


def test_zone_endpoint_unknown_zone_returns_404(client):
    assert client.get(f"{API}/zones/ZN-99/priorities").status_code == 404


def test_zone_endpoint_bad_zone_pattern_returns_422(client):
    assert client.get(f"{API}/zones/ZN-1/priorities").status_code == 422


def test_zone_endpoint_applies_filters(client):
    body = client.get(f"{API}/zones/ZN-01/priorities", params={"category": "moderate"}).json()
    assert body["total"] >= 1 and all(i["priority_category"] == "moderate" for i in body["items"])


# ------------------------------------------------------------------ API: validation

@pytest.mark.parametrize("params", [
    {"category": "severe"},
    {"asset_type": "valve"},
    {"evidence_strength": "strong"},
    {"sort": "risk"},
    {"order": "up"},
    {"min_score": -1},
    {"max_score": 101},
    {"limit": 0},
    {"limit": 501},
    {"offset": -1},
    {"zone_id": "ZN-1"},
    {"zone_id": "ZN-99"},
])
def test_invalid_list_params_rejected(client, params):
    r = client.get(f"{API}/priorities", params=params)
    assert r.status_code in (404, 422)


def test_min_score_greater_than_max_score_rejected(client):
    r = client.get(f"{API}/priorities", params={"min_score": 50, "max_score": 10})
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_query"


def test_error_envelope_shape(client):
    body = client.get(f"{API}/priorities", params={"sort": "risk"}).json()
    assert set(body["error"]) == {"code", "message", "details"}


# ------------------------------------------------------------------ API: summary

def test_summary_structure(client):
    body = client.get(f"{API}/priorities/summary").json()
    assert body["total_prioritized_assets"] == 29
    assert set(body["category_distribution"]) == set(CATEGORIES)
    assert body["category_distribution"]["insufficient_evidence"] == 11
    assert body["zone_distribution"] == {"ZN-01": 11, "ZN-02": 11, "ZN-03": 7}
    assert body["type_distribution"] == {"node": 12, "pipeline": 17}
    assert body["inspection_candidates"] == {"count": 0, "asset_ids": []}
    assert body["insufficient_evidence"]["count"] == 11
    assert body["data_source"] == "simulated"


def test_summary_top_priorities_are_ordered_and_scored(client):
    top = client.get(f"{API}/priorities/summary").json()["top_priorities"]
    assert len(top) == 5
    scores = [t["priority_score"] for t in top]
    assert scores == sorted(scores, reverse=True)
    assert all(t["priority_score"] is not None for t in top)


def test_summary_zone_filter(client):
    body = client.get(f"{API}/priorities/summary", params={"zone_id": "ZN-03"}).json()
    assert body["total_prioritized_assets"] == 7 and set(body["zone_distribution"]) == {"ZN-03"}


def test_summary_type_filter(client):
    body = client.get(f"{API}/priorities/summary", params={"asset_type": "pipeline"}).json()
    assert body["total_prioritized_assets"] == 17 and body["type_distribution"] == {"node": 0, "pipeline": 17}


def test_summary_has_no_financial_or_volume_fields(client):
    text = json.dumps(client.get(f"{API}/priorities/summary").json()).lower()
    for forbidden in ("saving", "cost", "volume", "probability", "leak_location", "currency"):
        assert forbidden not in text


def test_summary_route_not_shadowed_by_asset_route(client):
    assert client.get(f"{API}/priorities/summary").status_code == 200


def test_schema_rejects_unknown_category():
    from app.schemas.priorities import PriorityItem
    with pytest.raises(ValidationError):
        PriorityItem(asset_id="PL-001", asset_type="pipeline", zone_id="ZN-01", asset_status="operational",
                     priority_score=1.0, priority_category="severe", contributing_detection_count=0,
                     contributing_detection_ids=[], distinct_evidence_count=0, evidence_summary="x",
                     data_quality_summary={"usable_readings": 0, "total_readings": 0, "issues": 0,
                                           "excluded_from_evidence": 0, "by_issue": {}},
                     recommended_action="x", evidence_strength="full", is_inspection_candidate=False)
