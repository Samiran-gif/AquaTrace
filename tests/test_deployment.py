"""Deployment & SPA serving verification tests."""

from pathlib import Path

from fastapi.testclient import TestClient

from app.main import create_app


def test_health_and_api_404_preserved():
    with TestClient(create_app()) as client:
        h = client.get("/health")
        assert h.status_code == 200
        assert h.json()["status"] == "ok"

        missing = client.get("/api/v1/does-not-exist")
        assert missing.status_code == 404
        assert missing.json()["error"]["code"] == "not_found"


def test_spa_routes_served_when_dist_present():
    dist_index = Path(__file__).resolve().parent.parent / "frontend" / "dist" / "index.html"
    if not dist_index.is_file():
        return  # Skip if frontend has not been built yet

    with TestClient(create_app()) as client:
        for route in ("/", "/login", "/alerts", "/priorities"):
            res = client.get(route)
            assert res.status_code == 200
            assert "text/html" in res.headers.get("content-type", "")
