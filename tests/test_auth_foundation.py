"""Phase 12 Checkpoint 1 tests: auth models, security helpers, config, and error envelopes."""

from datetime import datetime, timedelta, timezone

from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest
from sqlalchemy.exc import IntegrityError

from app.config import Settings
from app.core.errors import ForbiddenError, UnauthorizedError, register_exception_handlers
from app.core.security import (
    generate_session_token,
    hash_password,
    hash_session_token,
    is_session_expired,
    session_expiry,
    verify_password,
)
from app.db.codec import to_db_utc
from app.db.database import Database
from app.db.models import AuthSessionRow, UserRow


def test_password_hash_and_verify():
    pw = "Correct-Horse-Battery-Staple-99"
    h = hash_password(pw)
    assert h.startswith("scrypt$")
    assert verify_password(pw, h) is True
    assert verify_password("wrong-password", h) is False
    assert verify_password("", h) is False
    assert verify_password(pw, "") is False
    assert verify_password(pw, "not-a-valid-hash") is False
    assert verify_password(pw, "scrypt$invalid_b64$invalid_b64") is False


def test_password_hash_uses_unique_salts():
    pw = "SamePassword123!"
    h1 = hash_password(pw)
    h2 = hash_password(pw)
    assert h1 != h2
    assert h1.split("$")[1] != h2.split("$")[1]
    assert verify_password(pw, h1) is True
    assert verify_password(pw, h2) is True


def test_hash_password_rejects_empty():
    with pytest.raises(ValueError):
        hash_password("")


def test_token_generation_and_hashing():
    t1 = generate_session_token()
    t2 = generate_session_token()
    assert t1 != t2
    assert len(t1) >= 32
    assert hash_session_token(t1) == hash_session_token(t1)
    assert hash_session_token(t1) != hash_session_token(t2)
    assert len(hash_session_token(t1)) == 64


def test_session_expiry_logic():
    base = datetime(2026, 11, 29, 0, 0, 0, tzinfo=timezone.utc)
    exp = session_expiry(now=base, ttl_minutes=60)
    assert exp == datetime(2026, 11, 29, 1, 0, 0, tzinfo=timezone.utc)
    assert is_session_expired(exp, now=base + timedelta(minutes=59)) is False
    assert is_session_expired(exp, now=base + timedelta(minutes=60)) is True
    # Naive UTC stored in SQLite should behave identically
    assert is_session_expired(to_db_utc(exp), now=to_db_utc(base + timedelta(minutes=61))) is True


def test_settings_auth_defaults_have_no_hardcoded_credentials():
    s = Settings()
    assert s.auth_token_ttl_minutes == 480
    assert s.bootstrap_admin_username is None
    assert s.bootstrap_admin_email is None
    assert s.bootstrap_admin_password is None


def test_user_and_session_models_constraints(tmp_path):
    test_db = Database(f"sqlite:///{(tmp_path / 'auth_foundation.db').as_posix()}")
    test_db.init()
    now = to_db_utc(datetime.now(timezone.utc))

    with test_db.session() as session:
        user = UserRow(
            id="USR-0001",
            username="operator1",
            email="operator1@aquatrace.local",
            password_hash=hash_password("Secret123!"),
            role="operator",
            is_active=True,
            created_at=now,
            updated_at=now,
        )
        session.add(user)
        session.commit()

        token_hash = hash_session_token(generate_session_token())
        sess = AuthSessionRow(
            id="SES-0001",
            user_id="USR-0001",
            token_hash=token_hash,
            created_at=now,
            expires_at=to_db_utc(session_expiry(now=now, ttl_minutes=30)),
        )
        session.add(sess)
        session.commit()

    # Invalid role violates CHECK constraint
    with pytest.raises(IntegrityError):
        with test_db.session() as session:
            session.add(
                UserRow(
                    id="USR-0002",
                    username="badrole",
                    email="badrole@aquatrace.local",
                    password_hash=hash_password("Secret123!"),
                    role="superuser",
                    is_active=True,
                    created_at=now,
                    updated_at=now,
                )
            )
            session.commit()

    # Duplicate username violates unique index
    with pytest.raises(IntegrityError):
        with test_db.session() as session:
            session.add(
                UserRow(
                    id="USR-0003",
                    username="operator1",
                    email="other@aquatrace.local",
                    password_hash=hash_password("Secret123!"),
                    role="viewer",
                    is_active=True,
                    created_at=now,
                    updated_at=now,
                )
            )
            session.commit()

    test_db.engine.dispose()


def test_unauthorized_and_forbidden_error_envelopes():
    mini_app = FastAPI()
    register_exception_handlers(mini_app)

    @mini_app.get("/test-401")
    def _unauth():
        raise UnauthorizedError("Authentication required")

    @mini_app.get("/test-403")
    def _forbid():
        raise ForbiddenError("Insufficient role")

    client = TestClient(mini_app)
    r401 = client.get("/test-401")
    assert r401.status_code == 401
    assert r401.json() == {
        "error": {"code": "unauthorized", "message": "Authentication required", "details": None}
    }

    r403 = client.get("/test-403")
    assert r403.status_code == 403
    assert r403.json() == {
        "error": {"code": "forbidden", "message": "Insufficient role", "details": None}
    }
