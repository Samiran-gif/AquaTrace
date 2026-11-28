"""Cryptographic helpers for password hashing and opaque bearer session tokens."""

import base64
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import secrets

from app.config import get_settings
from app.db.codec import from_db_utc

_SCRYPT_N = 16384
_SCRYPT_R = 8
_SCRYPT_P = 1
_SCRYPT_DKLEN = 32
_SALT_BYTES = 16


def hash_password(password: str) -> str:
    """Hash a plaintext password using scrypt with a fresh random salt."""
    if not password:
        raise ValueError("Password must not be empty")
    salt = secrets.token_bytes(_SALT_BYTES)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=_SCRYPT_N,
        r=_SCRYPT_R,
        p=_SCRYPT_P,
        dklen=_SCRYPT_DKLEN,
    )
    salt_b64 = base64.b64encode(salt).decode("ascii")
    hash_b64 = base64.b64encode(derived).decode("ascii")
    return f"scrypt${salt_b64}${hash_b64}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a stored scrypt hash in constant time."""
    if not password or not stored_hash:
        return False
    parts = stored_hash.split("$")
    if len(parts) != 3 or parts[0] != "scrypt":
        return False
    try:
        salt = base64.b64decode(parts[1], validate=True)
        expected = base64.b64decode(parts[2], validate=True)
    except Exception:
        return False
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=_SCRYPT_N,
        r=_SCRYPT_R,
        p=_SCRYPT_P,
        dklen=len(expected),
    )
    return hmac.compare_digest(derived, expected)


def generate_session_token() -> str:
    """Generate a high-entropy URL-safe opaque bearer token."""
    return secrets.token_urlsafe(32)


def hash_session_token(token: str) -> str:
    """Return the SHA-256 hex digest of a bearer token for DB storage/lookup."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def session_expiry(
    now: datetime | None = None,
    ttl_minutes: int | None = None,
) -> datetime:
    """Compute the UTC expiration timestamp for a new session."""
    base = from_db_utc(now) if now is not None else datetime.now(timezone.utc)
    assert base is not None
    minutes = ttl_minutes if ttl_minutes is not None else get_settings().auth_token_ttl_minutes
    return base + timedelta(minutes=minutes)


def is_session_expired(expires_at: datetime, now: datetime | None = None) -> bool:
    """Return True if the session expiration timestamp has elapsed."""
    exp_utc = from_db_utc(expires_at)
    now_utc = from_db_utc(now) if now is not None else datetime.now(timezone.utc)
    assert exp_utc is not None and now_utc is not None
    return now_utc >= exp_utc
