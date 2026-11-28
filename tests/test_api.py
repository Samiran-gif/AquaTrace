"""Endpoint tests for Phase 1 and Phase 2 placeholders."""

import pytest
from fastapi.testclient import TestClient

from app.core.store import item_store
from app.main import create_app
from tests.conftest import make_auth_headers


@pytest.fixture
def client():
    item_store.clear()
    with TestClient(create_app()) as c:
        c.headers.update(make_auth_headers("operator"))
        yield c
    item_store.clear()


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_create_and_get_item(client):
    r = client.post("/api/v1/items", json={"name": "Widget", "description": "A thing"})
    assert r.status_code == 201
    item = r.json()
    assert item["id"] == 1 and item["name"] == "Widget"

    r = client.get(f"/api/v1/items/{item['id']}")
    assert r.status_code == 200
    assert r.json()["description"] == "A thing"


def test_list_items(client):
    client.post("/api/v1/items", json={"name": "A"})
    client.post("/api/v1/items", json={"name": "B"})
    r = client.get("/api/v1/items")
    assert r.status_code == 200
    assert [i["name"] for i in r.json()] == ["A", "B"]


def test_update_item_partial(client):
    client.post("/api/v1/items", json={"name": "Old", "description": "keep"})
    r = client.patch("/api/v1/items/1", json={"name": "New"})
    assert r.status_code == 200
    body = r.json()
    assert body["name"] == "New" and body["description"] == "keep"


def test_delete_item(client):
    client.post("/api/v1/items", json={"name": "Gone"})
    assert client.delete("/api/v1/items/1").status_code == 204
    r = client.get("/api/v1/items/1")
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "not_found"


def test_get_missing_item_404(client):
    r = client.get("/api/v1/items/999")
    assert r.status_code == 404
    assert r.json()["error"]["message"] == "Item 999 not found"


def test_update_missing_item_404(client):
    assert client.patch("/api/v1/items/999", json={"name": "x"}).status_code == 404


def test_delete_missing_item_404(client):
    assert client.delete("/api/v1/items/999").status_code == 404


def test_validation_error_envelope(client):
    r = client.post("/api/v1/items", json={"name": ""})
    assert r.status_code == 422
    err = r.json()["error"]
    assert err["code"] == "validation_error"
    assert isinstance(err["details"], list)


def test_validation_name_too_long(client):
    r = client.post("/api/v1/items", json={"name": "x" * 101})
    assert r.status_code == 422


def test_unknown_route_404_envelope(client):
    r = client.get("/api/v1/nope")
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "not_found"


def test_method_not_allowed_envelope(client):
    r = client.put("/health")
    assert r.status_code == 405
    assert r.json()["error"]["code"] == "method_not_allowed"


def test_cors_preflight_allowed_origin(client):
    r = client.options(
        "/api/v1/items",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert r.status_code == 200
    assert r.headers["access-control-allow-origin"] == "http://localhost:3000"


def test_cors_rejects_unknown_origin(client):
    r = client.get("/health", headers={"Origin": "http://evil.example"})
    assert "access-control-allow-origin" not in r.headers


@pytest.mark.parametrize(
    "method,path",
    [
        ("post", "/api/v1/auth/register"),
        ("post", "/api/v1/auth/refresh"),
        ("post", "/api/v1/files"),
        ("get", "/api/v1/files/abc"),
        ("post", "/api/v1/webhooks"),
        ("post", "/api/v1/webhooks/abc/deliveries"),
    ],
)
def test_phase2_placeholders_return_501(client, method, path):
    r = getattr(client, method)(path)
    assert r.status_code == 501
    assert r.json()["error"]["code"] == "not_implemented"
