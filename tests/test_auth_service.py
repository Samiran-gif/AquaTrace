"""Phase 12 Checkpoint 2 tests: AuthService, login/logout/me endpoints, and admin bootstrap."""

from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
import pytest
from sqlmodel import select

from app.config import Settings
from app.core.errors import BadRequestError, ConflictError
from app.core.security import hash_session_token
from app.db.codec import to_db_utc
from app.db.database import db
from app.db.models import AuthSessionRow, UserRow
from app.main import create_app
from app.services.auth import auth_service


@pytest.fixture
def client():
    with TestClient(create_app()) as c:
        yield c


@pytest.fixture
def clean_auth_tables():
    with db.session() as session:
        for s in session.exec(select(AuthSessionRow)).all():
            session.delete(s)
        for u in session.exec(select(UserRow)).all():
            session.delete(u)
        session.commit()
    yield
    with db.session() as session:
        for s in session.exec(select(AuthSessionRow)).all():
            session.delete(s)
        for u in session.exec(select(UserRow)).all():
            session.delete(u)
        session.commit()


def test_login_success_by_username_and_email_and_session_persisted(client, clean_auth_tables):
    with db.session() as session:
        auth_service.create_user(
            session,
            username="op_alice",
            email="alice@aquatrace.local",
            password="StrongPassword123!",
            role="operator",
        )

    r1 = client.post(
        "/api/v1/auth/login",
        json={"identifier": "op_alice", "password": "StrongPassword123!"},
    )
    assert r1.status_code == 200
    body1 = r1.json()
    assert body1["token_type"] == "bearer"
    assert body1["user"]["username"] == "op_alice"
    assert body1["user"]["role"] == "operator"
    assert "password_hash" not in body1["user"]
    raw_token = body1["access_token"]

    # Token is persisted only as SHA-256 hash in DB
    with db.session() as session:
        sess = session.exec(
            select(AuthSessionRow).where(AuthSessionRow.token_hash == hash_session_token(raw_token))
        ).first()
        assert sess is not None
        assert sess.token_hash != raw_token

    # Email login also works
    r2 = client.post(
        "/api/v1/auth/login",
        json={"identifier": "ALICE@aquatrace.local", "password": "StrongPassword123!"},
    )
    assert r2.status_code == 200


def test_login_rejects_invalid_password_unknown_account_and_inactive_user(client, clean_auth_tables):
    with db.session() as session:
        auth_service.create_user(
            session,
            username="active_viewer",
            email="viewer@aquatrace.local",
            password="ViewerPassword1!",
            role="viewer",
            is_active=True,
        )
        auth_service.create_user(
            session,
            username="inactive_viewer",
            email="inactive@aquatrace.local",
            password="ViewerPassword1!",
            role="viewer",
            is_active=False,
        )

    r_bad_pw = client.post(
        "/api/v1/auth/login",
        json={"identifier": "active_viewer", "password": "WrongPassword!"},
    )
    r_unknown = client.post(
        "/api/v1/auth/login",
        json={"identifier": "nobody", "password": "WrongPassword!"},
    )
    r_inactive = client.post(
        "/api/v1/auth/login",
        json={"identifier": "inactive_viewer", "password": "ViewerPassword1!"},
    )

    for resp in (r_bad_pw, r_unknown, r_inactive):
        assert resp.status_code == 401
        assert resp.json()["error"]["code"] == "unauthorized"
        assert resp.json()["error"]["message"] == "Invalid credentials"


def test_me_and_logout_lifecycle(client, clean_auth_tables):
    with db.session() as session:
        auth_service.create_user(
            session,
            username="op_bob",
            email="bob@aquatrace.local",
            password="BobPassword123!",
            role="operator",
        )

    login_res = client.post(
        "/api/v1/auth/login",
        json={"identifier": "op_bob", "password": "BobPassword123!"},
    )
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    me_res = client.get("/api/v1/auth/me", headers=headers)
    assert me_res.status_code == 200
    assert me_res.json()["username"] == "op_bob"
    assert me_res.json()["role"] == "operator"
    assert "password_hash" not in me_res.json()

    logout_res = client.post("/api/v1/auth/logout", headers=headers)
    assert logout_res.status_code == 200
    assert logout_res.json()["revoked"] is True

    # Revoked token cannot be reused
    after_logout = client.get("/api/v1/auth/me", headers=headers)
    assert after_logout.status_code == 401
    assert after_logout.json()["error"]["code"] == "unauthorized"


def test_me_rejects_missing_malformed_expired_and_deactivated_user(client, clean_auth_tables):
    with db.session() as session:
        user = auth_service.create_user(
            session,
            username="op_carol",
            email="carol@aquatrace.local",
            password="CarolPassword1!",
            role="operator",
        )

    # Missing & malformed tokens
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/auth/me", headers={"Authorization": "Basic abc"}).status_code == 401
    assert client.get("/api/v1/auth/me", headers={"Authorization": "Bearer "}).status_code == 401
    assert client.get("/api/v1/auth/me", headers={"Authorization": "Bearer unknown-tok"}).status_code == 401

    login_res = client.post(
        "/api/v1/auth/login",
        json={"identifier": "op_carol", "password": "CarolPassword1!"},
    )
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Force session expiration in DB
    with db.session() as session:
        sess = session.exec(
            select(AuthSessionRow).where(AuthSessionRow.token_hash == hash_session_token(token))
        ).one()
        sess.expires_at = to_db_utc(datetime.now(timezone.utc) - timedelta(minutes=1))
        session.add(sess)
        session.commit()

    assert client.get("/api/v1/auth/me", headers=headers).status_code == 401

    # Fresh login, then deactivate user
    token2 = client.post(
        "/api/v1/auth/login",
        json={"identifier": "op_carol", "password": "CarolPassword1!"},
    ).json()["access_token"]
    with db.session() as session:
        u = session.get(UserRow, user.id)
        assert u is not None
        u.is_active = False
        session.add(u)
        session.commit()

    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token2}"}).status_code == 401


def test_duplicate_username_and_email_rejected(clean_auth_tables):
    with db.session() as session:
        auth_service.create_user(
            session,
            username="dup_user",
            email="dup@aquatrace.local",
            password="Password123!",
            role="viewer",
        )
        with pytest.raises(ConflictError):
            auth_service.create_user(
                session,
                username="DUP_USER",
                email="other@aquatrace.local",
                password="Password123!",
                role="viewer",
            )
        with pytest.raises(ConflictError):
            auth_service.create_user(
                session,
                username="other_user",
                email="DUP@aquatrace.local",
                password="Password123!",
                role="viewer",
            )


def test_bootstrap_admin_provisioning_and_idempotency(clean_auth_tables):
    with db.session() as session:
        # Missing config -> no-op
        assert auth_service.bootstrap_admin(session, Settings()) is None

        # Partial/invalid config -> BadRequestError
        partial = Settings(bootstrap_admin_username="admin1", bootstrap_admin_email=None, bootstrap_admin_password="pw")
        with pytest.raises(BadRequestError):
            auth_service.bootstrap_admin(session, partial)

        # Valid config -> creates initial admin
        valid = Settings(
            bootstrap_admin_username="sysadmin",
            bootstrap_admin_email="sysadmin@aquatrace.local",
            bootstrap_admin_password="AdminPassword123!",
        )
        created = auth_service.bootstrap_admin(session, valid)
        assert created is not None
        assert created.role == "admin"
        assert created.username == "sysadmin"

        # Repeated bootstrap -> safe no-op, does not overwrite existing admin
        different = Settings(
            bootstrap_admin_username="other_admin",
            bootstrap_admin_email="other@aquatrace.local",
            bootstrap_admin_password="DifferentPassword123!",
        )
        assert auth_service.bootstrap_admin(session, different) is None
        admins = session.exec(select(UserRow).where(UserRow.role == "admin")).all()
        assert len(admins) == 1
        assert admins[0].username == "sysadmin"
