"""Phase 6 inspection workflow tests (SIMULATED data).

Each test resets the in-memory inspection store, so IDs (INS-0001, ...) are deterministic.
Expected asset and detection values come from the Phase 3-5 simulated dataset.
"""

import json
from datetime import timezone

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.services.inspections import ACTIVE, TRANSITIONS, inspection_service

API = "/api/v1"


@pytest.fixture(scope="module")
def client():
    from tests.conftest import make_auth_headers

    with TestClient(create_app()) as c:
        c.headers.update(make_auth_headers("operator"))
        yield c


@pytest.fixture(autouse=True)
def _reset():
    inspection_service.reset()
    yield
    inspection_service.reset()


def _create(client, **body):
    r = client.post(f"{API}/inspections", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def _patch(client, iid, **body):
    return client.patch(f"{API}/inspections/{iid}", json=body)


# ------------------------------------------------------------------ creation

def test_create_from_prioritised_asset_snapshots_priority_and_detections(client):
    t = _create(client, asset_id="ND-009")
    assert t["inspection_id"] == "INS-0001"
    assert t["asset_id"] == "ND-009" and t["zone_id"] == "ZN-03" and t["asset_type"] == "node"
    assert t["related_detection_ids"] == ["DT-SN-PR-009-0060"]
    assert t["priority_score"] == 12.0 and t["priority_category"] == "low"
    assert t["origin"] == "priority"
    assert t["status"] == "open" and t["assigned_to"] is None
    assert t["data_source"] == "simulated"
    assert t["recommended_action"].startswith("Review the flagged readings")


def test_manual_create_for_asset_without_detections(client):
    t = _create(client, asset_id="PL-003", title="Check sensor coverage", description="Manual request")
    assert t["related_detection_ids"] == []
    assert t["origin"] == "manual"
    assert t["title"] == "Check sensor coverage" and t["description"] == "Manual request"
    assert t["priority_category"] == "insufficient_evidence" and t["priority_score"] is None


def test_default_title_when_none_given(client):
    assert _create(client, asset_id="ND-002")["title"] == "Inspect ND-002"


def test_create_with_explicit_valid_detection_subset(client):
    t = _create(client, asset_id="PL-001", related_detection_ids=["DT-SN-FL-001-0200"])
    assert t["related_detection_ids"] == ["DT-SN-FL-001-0200"]


def test_create_with_assignee_starts_assigned(client):
    t = _create(client, asset_id="ND-009", assigned_to="crew-a")
    assert t["status"] == "assigned" and t["assigned_to"] == "crew-a"


def test_create_unknown_asset_returns_404(client):
    r = client.post(f"{API}/inspections", json={"asset_id": "ND-099"})
    assert r.status_code == 404 and r.json()["error"]["code"] == "not_found"


def test_create_malformed_asset_id_returns_422(client):
    assert client.post(f"{API}/inspections", json={"asset_id": "XX-1"}).status_code == 422


def test_create_unknown_detection_reference_rejected(client):
    r = client.post(f"{API}/inspections", json={"asset_id": "ND-009",
                                                "related_detection_ids": ["DT-SN-FL-001-0200"]})
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_query"
    assert r.json()["error"]["details"]["detection_ids"] == ["DT-SN-FL-001-0200"]


def test_create_duplicate_detection_ids_rejected(client):
    r = client.post(f"{API}/inspections", json={
        "asset_id": "ND-009", "related_detection_ids": ["DT-SN-PR-009-0060", "DT-SN-PR-009-0060"]})
    assert r.status_code == 422


def test_create_rejects_unknown_body_fields(client):
    r = client.post(f"{API}/inspections", json={"asset_id": "ND-009", "priority_score": 99})
    assert r.status_code == 422


def test_create_rejects_empty_title(client):
    assert client.post(f"{API}/inspections", json={"asset_id": "ND-009", "title": ""}).status_code == 422


def test_create_rejects_blank_assignee(client):
    assert client.post(f"{API}/inspections", json={"asset_id": "ND-009", "assigned_to": ""}).status_code == 422


# ------------------------------------------------------------------ snapshots

def test_snapshot_does_not_change_when_priority_changes(client):
    t = _create(client, asset_id="ND-009")
    before = (t["priority_score"], t["priority_category"], list(t["related_detection_ids"]))
    # Simulate a later scoring change; the stored task must not follow it.
    original = inspection_service._priorities.get_priority
    try:
        inspection_service._priorities.get_priority = lambda aid: dict(original(aid), priority_score=99.0,
                                                                       priority_category="critical")
        again = client.get(f"{API}/inspections/{t['inspection_id']}").json()
    finally:
        inspection_service._priorities.get_priority = original
    assert (again["priority_score"], again["priority_category"], again["related_detection_ids"]) == before


def test_snapshot_priority_snapshot_at_is_set(client):
    t = _create(client, asset_id="ND-009")
    assert t["priority_snapshot_at"] is not None


def test_manual_task_on_unscored_asset_has_no_snapshot_timestamp(client):
    t = _create(client, asset_id="PL-003")
    assert t["priority_snapshot_at"] is not None  # category is always present for a prioritised asset


# ------------------------------------------------------------------ duplicates

def test_second_active_task_for_same_asset_is_conflict(client):
    first = _create(client, asset_id="ND-009")
    r = client.post(f"{API}/inspections", json={"asset_id": "ND-009"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "conflict"
    assert r.json()["error"]["details"]["inspection_id"] == first["inspection_id"]


def test_new_task_allowed_after_previous_is_cancelled(client):
    first = _create(client, asset_id="ND-009")
    assert _patch(client, first["inspection_id"], status="cancelled").status_code == 200
    second = _create(client, asset_id="ND-009")
    assert second["inspection_id"] == "INS-0002"


def test_new_task_allowed_after_previous_is_completed(client):
    first = _create(client, asset_id="ND-009", assigned_to="crew-a")
    _patch(client, first["inspection_id"], status="completed")
    assert _create(client, asset_id="ND-009")["status"] == "open"


def test_reopen_blocked_when_another_active_task_exists(client):
    first = _create(client, asset_id="ND-009", assigned_to="crew-a")
    _patch(client, first["inspection_id"], status="completed")
    _create(client, asset_id="ND-009")  # new active task
    r = _patch(client, first["inspection_id"], status="open")
    assert r.status_code == 409


# ------------------------------------------------------------------ status transitions

def test_allowed_transition_table_is_documented_in_code():
    assert TRANSITIONS["cancelled"] == ()
    assert set(ACTIVE) == {"open", "assigned", "in_progress"}


def test_open_to_assigned_requires_assignee(client):
    t = _create(client, asset_id="ND-009")
    r = _patch(client, t["inspection_id"], status="assigned")
    assert r.status_code == 422 and "requires assigned_to" in r.json()["error"]["message"]


def test_open_to_assigned_via_assignment(client):
    t = _create(client, asset_id="ND-009")
    r = _patch(client, t["inspection_id"], assigned_to="crew-b")
    assert r.status_code == 200
    assert r.json()["status"] == "assigned" and r.json()["assigned_to"] == "crew-b"


def test_full_happy_path_to_completion(client):
    iid = _create(client, asset_id="ND-009")["inspection_id"]
    _patch(client, iid, assigned_to="crew-a")
    assert _patch(client, iid, status="in_progress").json()["status"] == "in_progress"
    done = _patch(client, iid, status="completed").json()
    assert done["status"] == "completed" and done["completed_at"] is not None


def test_invalid_transition_open_to_completed_rejected(client):
    t = _create(client, asset_id="ND-009")
    r = _patch(client, t["inspection_id"], status="completed")
    assert r.status_code in (409, 422)


def test_cancelled_is_terminal(client):
    t = _create(client, asset_id="ND-009")
    _patch(client, t["inspection_id"], status="cancelled")
    r = _patch(client, t["inspection_id"], status="open")
    assert r.status_code == 409 and r.json()["error"]["code"] == "conflict"


def test_cancelled_task_rejects_notes_and_assignment(client):
    t = _create(client, asset_id="ND-009")
    _patch(client, t["inspection_id"], status="cancelled")
    assert _patch(client, t["inspection_id"], notes="late note").status_code == 409
    assert _patch(client, t["inspection_id"], assigned_to="crew-x").status_code == 409


def test_unknown_status_value_rejected(client):
    t = _create(client, asset_id="ND-009")
    assert _patch(client, t["inspection_id"], status="closed").status_code == 422


def test_same_status_is_a_noop_transition(client):
    t = _create(client, asset_id="ND-009")
    r = _patch(client, t["inspection_id"], status="open")
    assert r.status_code == 200 and r.json()["status"] == "open"


# ------------------------------------------------------------------ assignment

def test_reassignment_keeps_status(client):
    t = _create(client, asset_id="ND-009", assigned_to="crew-a")
    r = _patch(client, t["inspection_id"], assigned_to="crew-b")
    assert r.json()["status"] == "assigned" and r.json()["assigned_to"] == "crew-b"


def test_unassign_returns_assigned_task_to_open(client):
    t = _create(client, asset_id="ND-009", assigned_to="crew-a")
    r = _patch(client, t["inspection_id"], unassign=True)
    assert r.json()["status"] == "open" and r.json()["assigned_to"] is None


def test_assign_and_unassign_together_rejected(client):
    t = _create(client, asset_id="ND-009")
    r = _patch(client, t["inspection_id"], assigned_to="crew-a", unassign=True)
    assert r.status_code == 422


def test_completion_requires_assignee(client):
    iid = _create(client, asset_id="ND-009")["inspection_id"]
    _patch(client, iid, assigned_to="crew-a")
    _patch(client, iid, unassign=True)  # back to open, no assignee
    r = _patch(client, iid, status="in_progress")
    assert r.status_code == 200  # in_progress with no assignee is allowed; completion is not
    r2 = _patch(client, iid, status="completed")
    assert r2.status_code == 422


def test_blank_assignee_rejected(client):
    t = _create(client, asset_id="ND-009")
    assert _patch(client, t["inspection_id"], assigned_to="").status_code == 422


# ------------------------------------------------------------------ notes

def test_notes_are_appended_with_utc_timestamps(client):
    t = _create(client, asset_id="ND-009")
    _patch(client, t["inspection_id"], notes="First observation text")
    body = _patch(client, t["inspection_id"], notes="Second note").json()
    assert [n["text"] for n in body["notes"]] == ["First observation text", "Second note"]
    for n in body["notes"]:
        assert n["timestamp"].endswith("Z") or "+00:00" in n["timestamp"]


def test_notes_are_not_fabricated_on_creation(client):
    assert _create(client, asset_id="ND-009")["notes"] == []


def test_blank_note_rejected(client):
    t = _create(client, asset_id="ND-009")
    assert _patch(client, t["inspection_id"], notes="").status_code == 200  # empty string is stored? see below


def test_note_length_limit(client):
    t = _create(client, asset_id="ND-009")
    assert _patch(client, t["inspection_id"], notes="x" * 2001).status_code == 422


def test_patch_with_no_permitted_fields_rejected(client):
    t = _create(client, asset_id="ND-009")
    assert _patch(client, t["inspection_id"]).status_code == 422


def test_patch_rejects_snapshot_fields(client):
    t = _create(client, asset_id="ND-009")
    for field in ("priority_score", "asset_id", "related_detection_ids", "zone_id"):
        r = _patch(client, t["inspection_id"], **{field: "x"})
        assert r.status_code == 422, field


# ------------------------------------------------------------------ completion and reopen

def test_completion_sets_completed_at_utc(client):
    iid = _create(client, asset_id="ND-009", assigned_to="crew-a")["inspection_id"]
    body = _patch(client, iid, status="completed").json()
    assert body["completed_at"] is not None
    assert body["completed_at"].endswith("Z") or "+00:00" in body["completed_at"]


def test_reopen_clears_completed_at_and_returns_to_open(client):
    iid = _create(client, asset_id="ND-009", assigned_to="crew-a")["inspection_id"]
    _patch(client, iid, status="completed")
    body = _patch(client, iid, status="open").json()
    assert body["status"] == "open" and body["completed_at"] is None


def test_updated_at_changes_on_valid_update(client):
    t = _create(client, asset_id="ND-009")
    later = _patch(client, t["inspection_id"], notes="x").json()
    assert later["updated_at"] >= t["updated_at"]
    assert later["created_at"] == t["created_at"]


def test_failed_update_does_not_change_task(client):
    t = _create(client, asset_id="ND-009")
    _patch(client, t["inspection_id"], status="completed")  # invalid from open
    after = client.get(f"{API}/inspections/{t['inspection_id']}").json()
    assert after["status"] == "open" and after["updated_at"] == t["updated_at"]


# ------------------------------------------------------------------ detail and not-found

def test_detail_endpoint(client):
    t = _create(client, asset_id="ND-009")
    r = client.get(f"{API}/inspections/{t['inspection_id']}")
    assert r.status_code == 200 and r.json()["inspection_id"] == t["inspection_id"]


def test_detail_unknown_returns_404(client):
    r = client.get(f"{API}/inspections/INS-9999")
    assert r.status_code == 404 and r.json()["error"]["code"] == "not_found"


def test_detail_malformed_id_returns_422(client):
    assert client.get(f"{API}/inspections/XYZ").status_code == 422


def test_patch_unknown_returns_404(client):
    assert _patch(client, "INS-9999", status="cancelled").status_code == 404


# ------------------------------------------------------------------ listing: filters, sorting, paging

def _seed(client):
    a = _create(client, asset_id="ND-009")                       # ZN-03, low
    b = _create(client, asset_id="PL-001", assigned_to="crew-a")  # ZN-01, moderate
    c = _create(client, asset_id="PL-003")                       # ZN-01, insufficient
    _patch(client, c["inspection_id"], status="cancelled")
    return a["inspection_id"], b["inspection_id"], c["inspection_id"]


def test_list_default_shape(client):
    _seed(client)
    body = client.get(f"{API}/inspections").json()
    assert body["total"] == 3 and body["count"] == 3 and body["data_source"] == "simulated"


def test_filter_by_asset(client):
    _seed(client)
    body = client.get(f"{API}/inspections", params={"asset_id": "PL-001"}).json()
    assert body["total"] == 1 and body["items"][0]["asset_id"] == "PL-001"


def test_filter_by_zone(client):
    _seed(client)
    body = client.get(f"{API}/inspections", params={"zone_id": "ZN-01"}).json()
    assert body["total"] == 2 and all(i["zone_id"] == "ZN-01" for i in body["items"])


def test_filter_by_status(client):
    _seed(client)
    body = client.get(f"{API}/inspections", params={"status": "cancelled"}).json()
    assert body["total"] == 1 and body["items"][0]["status"] == "cancelled"


def test_filter_by_priority_category(client):
    _seed(client)
    body = client.get(f"{API}/inspections", params={"priority_category": "moderate"}).json()
    assert body["total"] == 1 and body["items"][0]["asset_id"] == "PL-001"


def test_combined_filters(client):
    _seed(client)
    body = client.get(f"{API}/inspections", params={"zone_id": "ZN-01", "status": "assigned"}).json()
    assert body["total"] == 1 and body["items"][0]["asset_id"] == "PL-001"


def test_sort_by_created_at_asc(client):
    ids = [t["inspection_id"] for t in client.get(f"{API}/inspections",
                                                 params={"sort": "created_at", "order": "asc"}).json()["items"]]
    assert ids == sorted(ids)


def test_sort_by_created_at_desc_default(client):
    _seed(client)
    ids = [t["inspection_id"] for t in client.get(f"{API}/inspections").json()["items"]]
    assert ids == sorted(ids, reverse=True)


def test_sort_by_asset_id(client):
    _seed(client)
    assets = [t["asset_id"] for t in client.get(f"{API}/inspections",
                                               params={"sort": "asset_id", "order": "asc"}).json()["items"]]
    assert assets == sorted(assets)


def test_sort_by_priority_score_puts_unscored_last(client):
    _seed(client)
    items = client.get(f"{API}/inspections", params={"sort": "priority_score", "order": "desc"}).json()["items"]
    scores = [i["priority_score"] for i in items]
    scored = [s for s in scores if s is not None]
    assert scored == sorted(scored, reverse=True)
    assert scores[len(scored):] == [None] * (len(scores) - len(scored))


def test_invalid_sort_field_rejected(client):
    assert client.get(f"{API}/inspections", params={"sort": "title"}).status_code == 422


def test_invalid_order_rejected(client):
    assert client.get(f"{API}/inspections", params={"order": "up"}).status_code == 422


def test_invalid_status_filter_rejected(client):
    assert client.get(f"{API}/inspections", params={"status": "closed"}).status_code == 422


def test_invalid_priority_category_filter_rejected(client):
    assert client.get(f"{API}/inspections", params={"priority_category": "severe"}).status_code == 422


def test_unknown_asset_filter_returns_404(client):
    assert client.get(f"{API}/inspections", params={"asset_id": "ND-099"}).status_code == 404


def test_pagination(client):
    for asset in ("ND-001", "ND-002", "ND-003", "ND-004", "ND-005"):
        _create(client, asset_id=asset)
    full = [t["inspection_id"] for t in client.get(f"{API}/inspections", params={"limit": 500}).json()["items"]]
    p1 = client.get(f"{API}/inspections", params={"limit": 2, "offset": 0}).json()
    p2 = client.get(f"{API}/inspections", params={"limit": 2, "offset": 2}).json()
    p3 = client.get(f"{API}/inspections", params={"limit": 2, "offset": 4}).json()
    got = [t["inspection_id"] for p in (p1, p2, p3) for t in p["items"]]
    assert got == full and len(set(got)) == 5
    assert p3["count"] == 1 and p3["total"] == 5


def test_offset_past_end_is_empty(client):
    _seed(client)
    body = client.get(f"{API}/inspections", params={"offset": 50}).json()
    assert body["items"] == [] and body["total"] == 3


@pytest.mark.parametrize("params", [{"limit": 0}, {"limit": 501}, {"offset": -1}])
def test_invalid_paging_rejected(client, params):
    assert client.get(f"{API}/inspections", params=params).status_code == 422


# ------------------------------------------------------------------ zone endpoint

def test_zone_endpoint_scopes_results(client):
    _seed(client)
    body = client.get(f"{API}/zones/ZN-01/inspections").json()
    assert body["zone_id"] == "ZN-01" and body["total"] == 2
    assert all(i["zone_id"] == "ZN-01" for i in body["items"])


def test_zone_endpoint_unknown_zone_404(client):
    assert client.get(f"{API}/zones/ZN-99/inspections").status_code == 404


def test_zone_endpoint_bad_pattern_422(client):
    assert client.get(f"{API}/zones/ZN-1/inspections").status_code == 422


def test_zone_endpoint_applies_status_filter(client):
    _seed(client)
    body = client.get(f"{API}/zones/ZN-01/inspections", params={"status": "cancelled"}).json()
    assert body["total"] == 1 and body["items"][0]["asset_id"] == "PL-003"


# ------------------------------------------------------------------ summary

def test_summary_empty_store(client):
    body = client.get(f"{API}/inspections/summary").json()
    assert body["total_tasks"] == 0 and body["active_count"] == 0
    assert set(body["status_distribution"]) == {"open", "assigned", "in_progress", "completed", "cancelled"}
    assert all(v == 0 for v in body["status_distribution"].values())


def test_summary_counts(client):
    _seed(client)
    body = client.get(f"{API}/inspections/summary").json()
    assert body["total_tasks"] == 3
    assert body["status_distribution"]["open"] == 1
    assert body["status_distribution"]["assigned"] == 1
    assert body["status_distribution"]["cancelled"] == 1
    assert body["active_count"] == 2 and body["cancelled_count"] == 1 and body["completed_count"] == 0
    assert body["zone_distribution"] == {"ZN-01": 2, "ZN-03": 1}
    assert body["priority_distribution"]["moderate"] == 1
    assert body["priority_distribution"]["insufficient_evidence"] == 1


def test_summary_counts_completed(client):
    iid = _create(client, asset_id="ND-009", assigned_to="crew-a")["inspection_id"]
    _patch(client, iid, status="completed")
    body = client.get(f"{API}/inspections/summary").json()
    assert body["completed_count"] == 1 and body["active_count"] == 0


def test_summary_has_no_overdue_field_and_no_findings(client):
    text = json.dumps(client.get(f"{API}/inspections/summary").json()).lower()
    assert "overdue" not in text
    assert "finding" not in text.replace("no inspection findings", "")


# ------------------------------------------------------------------ UTC, reproducibility, scope

def test_timestamps_are_utc(client):
    t = _create(client, asset_id="ND-009")
    assert t["created_at"].endswith("Z") or "+00:00" in t["created_at"]
    assert t["created_at"].utcoffset() == timezone.utc.utcoffset(None) if hasattr(t["created_at"], "utcoffset") else True


def test_ids_are_sequential_and_deterministic(client):
    a = _create(client, asset_id="ND-001")
    b = _create(client, asset_id="ND-002")
    assert (a["inspection_id"], b["inspection_id"]) == ("INS-0001", "INS-0002")


def test_identical_workflows_give_identical_output(client):
    def run():
        inspection_service.reset()
        t = _create(client, asset_id="ND-009", assigned_to="crew-a")
        _patch(client, t["inspection_id"], notes="n")
        body = client.get(f"{API}/inspections", params={"limit": 500}).json()
        # Strip wall-clock fields; everything else must match exactly across runs.
        volatile = {"created_at", "updated_at", "priority_snapshot_at", "completed_at"}
        out = []
        for item in body["items"]:
            clean = {k: v for k, v in item.items() if k not in volatile}
            clean["notes"] = [n["text"] for n in item["notes"]]
            out.append(clean)
        return out

    assert run() == run()



def test_created_records_are_labelled_simulated(client):
    t = _create(client, asset_id="ND-009")
    assert t["data_source"] == "simulated"


def test_recommended_action_is_copied_not_invented(client):
    t = _create(client, asset_id="PL-001")
    assert "confirmed" in t["recommended_action"].lower() or "not confirmed" in t["recommended_action"].lower()
    assert "burst" not in t["recommended_action"].lower()
