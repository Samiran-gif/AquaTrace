"""Tests for the Phase 13 alert workflow API (SIMULATED data)."""

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from tests.conftest import make_auth_headers


@pytest.fixture(scope="module")
def client(_isolated_test_db):
    with TestClient(create_app()) as c:
        yield c


@pytest.fixture(scope="module")
def viewer_headers(_isolated_test_db):
    return make_auth_headers("viewer")


@pytest.fixture(scope="module")
def operator_headers(_isolated_test_db):
    return make_auth_headers("operator")


@pytest.fixture(scope="module")
def _ensure_detections(client):
    """Ensure detection pipeline has run so alerts can be synced."""
    from app.services.detection import detection_service
    detection_service.ensure_persisted()


@pytest.fixture(scope="module")
def _ensure_alerts(client, _ensure_detections):
    """Force alert sync by hitting summary endpoint."""
    from app.services.alerts import alert_service
    return alert_service.summary()


class TestAlertSummary:
    def test_summary_requires_auth(self, client):
        r = client.get("/api/v1/alerts/summary")
        assert r.status_code == 401

    def test_viewer_can_get_summary(self, client, viewer_headers, _ensure_alerts):
        r = client.get("/api/v1/alerts/summary", headers=viewer_headers)
        assert r.status_code == 200
        body = r.json()
        assert "total" in body
        assert "by_severity" in body
        assert "by_status" in body
        assert "open_count" in body
        assert "high_severity_open" in body
        assert body["data_source"] == "simulated"

    def test_summary_has_expected_keys(self, client, viewer_headers, _ensure_alerts):
        r = client.get("/api/v1/alerts/summary", headers=viewer_headers)
        assert r.status_code == 200
        body = r.json()
        for key in ["total", "open_count", "acknowledged_count", "escalated_count",
                    "resolved_count", "dismissed_count", "high_severity_open"]:
            assert key in body, f"Missing key: {key}"


class TestAlertList:
    def test_list_requires_auth(self, client):
        r = client.get("/api/v1/alerts")
        assert r.status_code == 401

    def test_viewer_can_list(self, client, viewer_headers, _ensure_alerts):
        r = client.get("/api/v1/alerts", headers=viewer_headers)
        assert r.status_code == 200
        body = r.json()
        assert "items" in body
        assert "total" in body
        assert "count" in body

    def test_operator_can_list(self, client, operator_headers, _ensure_alerts):
        r = client.get("/api/v1/alerts", headers=operator_headers)
        assert r.status_code == 200

    def test_filter_by_severity(self, client, viewer_headers, _ensure_alerts):
        r = client.get("/api/v1/alerts?severity=high", headers=viewer_headers)
        assert r.status_code == 200
        body = r.json()
        for item in body["items"]:
            assert item["severity"] == "high"

    def test_filter_by_status(self, client, viewer_headers, _ensure_alerts):
        r = client.get("/api/v1/alerts?status=open", headers=viewer_headers)
        assert r.status_code == 200
        body = r.json()
        for item in body["items"]:
            assert item["status"] == "open"

    def test_pagination(self, client, viewer_headers, _ensure_alerts):
        r = client.get("/api/v1/alerts?limit=5&offset=0", headers=viewer_headers)
        assert r.status_code == 200
        body = r.json()
        assert len(body["items"]) <= 5

    def test_alert_fields(self, client, viewer_headers, _ensure_alerts):
        r = client.get("/api/v1/alerts?limit=1", headers=viewer_headers)
        assert r.status_code == 200
        items = r.json()["items"]
        if not items:
            pytest.skip("No alerts generated from simulated data")
        a = items[0]
        for field in ["alert_id", "detection_id", "asset_id", "zone_id", "sensor_id",
                      "anomaly_type", "severity", "status", "title", "summary",
                      "observed_value", "unit", "detected_at", "created_at", "updated_at"]:
            assert field in a, f"Missing field: {field}"


class TestAlertGetAndUpdate:
    def _get_first_open_alert_id(self, client, operator_headers) -> str | None:
        r = client.get("/api/v1/alerts?status=open&limit=1", headers=operator_headers)
        items = r.json()["items"]
        return items[0]["alert_id"] if items else None

    def test_get_alert_by_id(self, client, viewer_headers, operator_headers, _ensure_alerts):
        alert_id = self._get_first_open_alert_id(client, operator_headers)
        if not alert_id:
            pytest.skip("No open alerts available")
        r = client.get(f"/api/v1/alerts/{alert_id}", headers=viewer_headers)
        assert r.status_code == 200
        body = r.json()
        assert body["alert_id"] == alert_id

    def test_get_nonexistent_alert_returns_404(self, client, viewer_headers, _ensure_alerts):
        fake_id = "ALT-" + "a" * 16
        r = client.get(f"/api/v1/alerts/{fake_id}", headers=viewer_headers)
        assert r.status_code == 404

    def test_viewer_cannot_patch_alert(self, client, viewer_headers, operator_headers, _ensure_alerts):
        alert_id = self._get_first_open_alert_id(client, operator_headers)
        if not alert_id:
            pytest.skip("No open alerts available")
        r = client.patch(
            f"/api/v1/alerts/{alert_id}",
            json={"status": "acknowledged"},
            headers=viewer_headers,
        )
        assert r.status_code == 403

    def test_operator_can_acknowledge_alert(self, client, operator_headers, _ensure_alerts):
        alert_id = self._get_first_open_alert_id(client, operator_headers)
        if not alert_id:
            pytest.skip("No open alerts available")
        r = client.patch(
            f"/api/v1/alerts/{alert_id}",
            json={"status": "acknowledged", "notes": "Reviewing anomaly."},
            headers=operator_headers,
        )
        assert r.status_code == 200
        body = r.json()
        assert body["status"] == "acknowledged"
        assert body["acknowledged_by"] is not None
        assert body["notes"] is not None

    def test_operator_can_resolve_alert(self, client, operator_headers, _ensure_alerts):
        # Get any alert (acknowledged or open)
        for status in ("acknowledged", "open", "escalated"):
            r = client.get(f"/api/v1/alerts?status={status}&limit=1", headers=operator_headers)
            items = r.json()["items"]
            if items:
                alert_id = items[0]["alert_id"]
                break
        else:
            pytest.skip("No mutable alerts available")
        r = client.patch(
            f"/api/v1/alerts/{alert_id}",
            json={"status": "resolved", "notes": "Confirmed spurious; no action needed."},
            headers=operator_headers,
        )
        assert r.status_code == 200
        body = r.json()
        assert body["status"] == "resolved"

    def test_add_note_without_status_change(self, client, operator_headers, _ensure_alerts):
        r = client.get("/api/v1/alerts?status=open&limit=1", headers=operator_headers)
        items = r.json()["items"]
        if not items:
            pytest.skip("No open alerts available")
        alert_id = items[0]["alert_id"]
        r = client.patch(
            f"/api/v1/alerts/{alert_id}",
            json={"notes": "Scheduled for review."},
            headers=operator_headers,
        )
        assert r.status_code == 200
        body = r.json()
        assert "Scheduled for review." in (body["notes"] or "")
