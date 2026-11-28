"""Phase 12 Checkpoint 3 tests: backend-enforced RBAC across all API endpoints."""

from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
import pytest

from app.core.auth_deps import require_admin
from app.core.errors import register_exception_handlers
from app.core.store import item_store
from app.db.models import UserRow
from app.main import create_app
from app.services.inspections import inspection_service
from tests.conftest import make_auth_headers


@pytest.fixture
def client():
    item_store.clear()
    inspection_service.reset()
    with TestClient(create_app()) as c:
        yield c
    item_store.clear()
    inspection_service.reset()


@pytest.mark.parametrize(
    "path",
    [
        "/api/v1/auth/me",
        "/api/v1/zones",
        "/api/v1/zones/ZN-01",
        "/api/v1/nodes",
        "/api/v1/nodes/ND-001",
        "/api/v1/pipelines",
        "/api/v1/pipelines/PL-001",
        "/api/v1/network/map",
        "/api/v1/sensors",
        "/api/v1/sensors/SN-PR-001",
        "/api/v1/sensors/SN-PR-001/readings",
        "/api/v1/readings",
        "/api/v1/zones/ZN-01/readings/latest",
        "/api/v1/detections",
        "/api/v1/detections/summary",
        "/api/v1/zones/ZN-01/detections",
        "/api/v1/priorities",
        "/api/v1/priorities/summary",
        "/api/v1/priorities/PL-001",
        "/api/v1/zones/ZN-01/priorities",
        "/api/v1/inspections",
        "/api/v1/inspections/summary",
        "/api/v1/zones/ZN-01/inspections",
        "/api/v1/analytics/overview",
        "/api/v1/analytics/zones",
        "/api/v1/analytics/zones/ZN-01",
        "/api/v1/analytics/trends",
        "/api/v1/analytics/insights",
        "/api/v1/items",
    ],
)
def test_anonymous_reads_rejected_with_401(client, path):
    r = client.get(path)
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "unauthorized"


@pytest.mark.parametrize(
    "method,path,body",
    [
        ("post", "/api/v1/auth/logout", None),
        ("post", "/api/v1/inspections", {"asset_id": "PL-001"}),
        ("patch", "/api/v1/inspections/INS-0001", {"notes": "hi"}),
        ("post", "/api/v1/items", {"name": "Widget"}),
        ("patch", "/api/v1/items/1", {"name": "Updated"}),
        ("delete", "/api/v1/items/1", None),
    ],
)
def test_anonymous_mutations_rejected_with_401(client, method, path, body):
    kwargs = {"json": body} if body is not None else {}
    r = getattr(client, method)(path, **kwargs)
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "unauthorized"


def test_public_health_remains_accessible(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_viewer_can_read_but_cannot_mutate(client):
    op_headers = make_auth_headers("operator")
    viewer_headers = make_auth_headers("viewer")

    # Seed one inspection and one item as operator
    ins = client.post("/api/v1/inspections", json={"asset_id": "PL-001"}, headers=op_headers)
    assert ins.status_code == 201
    ins_id = ins.json()["inspection_id"]

    item = client.post("/api/v1/items", json={"name": "Gauge"}, headers=op_headers)
    assert item.status_code == 201
    item_id = item.json()["id"]

    # Viewer reads succeed
    for path in (
        "/api/v1/zones",
        "/api/v1/network/map",
        "/api/v1/sensors",
        "/api/v1/detections?limit=5&offset=0",
        "/api/v1/priorities?zone_id=ZN-01",
        f"/api/v1/inspections/{ins_id}",
        "/api/v1/analytics/overview",
        "/api/v1/items",
    ):
        r = client.get(path, headers=viewer_headers)
        assert r.status_code == 200, f"Viewer read failed on {path}: {r.text}"

    # Viewer mutations return 403 forbidden
    for method, path, body in (
        ("post", "/api/v1/inspections", {"asset_id": "PL-001"}),
        ("patch", f"/api/v1/inspections/{ins_id}", {"notes": "unauthorized note"}),
        ("post", "/api/v1/items", {"name": "Blocked"}),
        ("patch", f"/api/v1/items/{item_id}", {"name": "Blocked"}),
        ("delete", f"/api/v1/items/{item_id}", None),
    ):
        kwargs = {"json": body} if body is not None else {}
        r = getattr(client, method)(path, headers=viewer_headers, **kwargs)
        assert r.status_code == 403, f"Expected 403 for viewer on {method} {path}, got {r.status_code}"
        assert r.json()["error"]["code"] == "forbidden"


def test_operator_and_admin_can_perform_operational_workflows(client):
    for role, asset_id in (("operator", "PL-001"), ("admin", "ND-001")):
        headers = make_auth_headers(role)
        created = client.post("/api/v1/inspections", json={"asset_id": asset_id}, headers=headers)
        assert created.status_code == 201
        ins_id = created.json()["inspection_id"]

        updated = client.patch(
            f"/api/v1/inspections/{ins_id}",
            json={"assigned_to": f"{role}-crew", "status": "assigned", "notes": "Checked"},
            headers=headers,
        )
        assert updated.status_code == 200
        assert updated.json()["status"] == "assigned"
        assert updated.json()["assigned_to"] == f"{role}-crew"


def test_require_admin_dependency_allows_admin_and_blocks_operator_and_viewer():
    mini_app = FastAPI()
    register_exception_handlers(mini_app)

    @mini_app.get("/admin-only")
    def _admin_only(user: UserRow = Depends(require_admin)):
        return {"username": user.username, "role": user.role}

    mini_client = TestClient(mini_app)
    assert mini_client.get("/admin-only").status_code == 401
    assert mini_client.get("/admin-only", headers=make_auth_headers("viewer")).status_code == 403
    assert mini_client.get("/admin-only", headers=make_auth_headers("operator")).status_code == 403
    r_admin = mini_client.get("/admin-only", headers=make_auth_headers("admin"))
    assert r_admin.status_code == 200
    assert r_admin.json()["role"] == "admin"


def test_authenticated_filters_pagination_and_analytics_regression(client):
    headers = make_auth_headers("viewer")
    d = client.get("/api/v1/detections", params={"limit": 10, "offset": 5}, headers=headers)
    assert d.status_code == 200
    assert d.json()["limit"] == 10
    assert d.json()["offset"] == 5

    p = client.get("/api/v1/priorities", params={"zone_id": "ZN-01"}, headers=headers)
    assert p.status_code == 200
    assert all(item["zone_id"] == "ZN-01" for item in p.json()["items"])

    ov = client.get("/api/v1/analytics/overview", headers=headers)
    assert ov.status_code == 200
    assert ov.json()["priorities"]["total_assets"] == 29
