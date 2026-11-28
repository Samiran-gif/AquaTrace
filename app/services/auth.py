"""Authentication service: user creation, login, session validation, logout, and admin bootstrap."""

from datetime import datetime, timezone
import secrets

from sqlalchemy import func
from sqlmodel import Session, select

from app.config import Settings, get_settings
from app.core.errors import BadRequestError, ConflictError, UnauthorizedError
from app.core.security import (
    generate_session_token,
    hash_password,
    hash_session_token,
    is_session_expired,
    session_expiry,
    verify_password,
)
from app.db.codec import from_db_utc, to_db_utc
from app.db.models import AuthSessionRow, UserRow

VALID_ROLES = ("admin", "operator", "viewer")
_MIN_PASSWORD_LEN = 8
# Pre-computed dummy hash so unknown-user logins still execute scrypt verification.
_DUMMY_HASH = hash_password("aquatrace-dummy-timing-guard")


class AuthService:
    """Stateless DB-backed authentication and session management service."""

    def create_user(
        self,
        session: Session,
        *,
        username: str,
        email: str,
        password: str,
        role: str = "viewer",
        is_active: bool = True,
    ) -> UserRow:
        clean_username = username.strip()
        clean_email = email.strip().lower()

        if len(clean_username) < 3 or len(clean_username) > 64:
            raise BadRequestError("Username must be between 3 and 64 characters")
        if "@" not in clean_email or len(clean_email) < 5 or len(clean_email) > 255:
            raise BadRequestError("A valid email address is required")
        if len(password) < _MIN_PASSWORD_LEN:
            raise BadRequestError(f"Password must be at least {_MIN_PASSWORD_LEN} characters")
        if role not in VALID_ROLES:
            raise BadRequestError(f"Invalid role '{role}'. Must be one of: {', '.join(VALID_ROLES)}")

        existing_user = session.exec(
            select(UserRow).where(
                (func.lower(UserRow.username) == clean_username.lower())
                | (func.lower(UserRow.email) == clean_email)
            )
        ).first()
        if existing_user is not None:
            if existing_user.username.lower() == clean_username.lower():
                raise ConflictError(f"Username '{clean_username}' is already taken")
            raise ConflictError(f"Email '{clean_email}' is already registered")

        now = to_db_utc(datetime.now(timezone.utc))
        user = UserRow(
            id=f"USR-{secrets.token_hex(6)}",
            username=clean_username,
            email=clean_email,
            password_hash=hash_password(password),
            role=role,
            is_active=is_active,
            created_at=now,
            updated_at=now,
        )
        session.add(user)
        session.commit()
        session.refresh(user)
        return user

    def get_user_by_id(self, session: Session, user_id: str) -> UserRow | None:
        return session.get(UserRow, user_id)

    def get_user_by_identifier(self, session: Session, identifier: str) -> UserRow | None:
        clean = identifier.strip().lower()
        if not clean:
            return None
        return session.exec(
            select(UserRow).where(
                (func.lower(UserRow.username) == clean) | (func.lower(UserRow.email) == clean)
            )
        ).first()

    def authenticate(
        self,
        session: Session,
        *,
        identifier: str,
        password: str,
        ttl_minutes: int | None = None,
    ) -> tuple[UserRow, str, AuthSessionRow]:
        user = self.get_user_by_identifier(session, identifier)
        stored_hash = user.password_hash if user is not None else _DUMMY_HASH
        password_ok = verify_password(password, stored_hash)

        if user is None or not password_ok or not user.is_active:
            raise UnauthorizedError("Invalid credentials")

        now = datetime.now(timezone.utc)
        raw_token = generate_session_token()
        expires_at = session_expiry(now=now, ttl_minutes=ttl_minutes)
        sess = AuthSessionRow(
            id=f"SES-{secrets.token_hex(8)}",
            user_id=user.id,
            token_hash=hash_session_token(raw_token),
            created_at=to_db_utc(now),
            expires_at=to_db_utc(expires_at),
            revoked_at=None,
        )
        session.add(sess)
        session.commit()
        session.refresh(sess)
        return user, raw_token, sess

    def resolve_session(
        self,
        session: Session,
        raw_token: str,
        *,
        now: datetime | None = None,
    ) -> tuple[UserRow, AuthSessionRow]:
        if not raw_token:
            raise UnauthorizedError("Authentication required")

        token_hash = hash_session_token(raw_token)
        sess = session.exec(
            select(AuthSessionRow).where(AuthSessionRow.token_hash == token_hash)
        ).first()
        if sess is None or sess.revoked_at is not None or is_session_expired(sess.expires_at, now=now):
            raise UnauthorizedError("Invalid or expired session")

        user = session.get(UserRow, sess.user_id)
        if user is None or not user.is_active:
            raise UnauthorizedError("Invalid or expired session")

        return user, sess

    def revoke_session(self, session: Session, sess: AuthSessionRow) -> None:
        sess.revoked_at = to_db_utc(datetime.now(timezone.utc))
        session.add(sess)
        session.commit()

    def bootstrap_admin(
        self,
        session: Session,
        settings: Settings | None = None,
    ) -> UserRow | None:
        """Idempotently provision an initial admin from environment config.

        Returns the created UserRow, or None if not configured or an admin already exists.
        Never resets or replaces an existing administrator.
        """
        cfg = settings or get_settings()
        fields = (
            cfg.bootstrap_admin_username,
            cfg.bootstrap_admin_email,
            cfg.bootstrap_admin_password,
        )
        if all(not f for f in fields):
            return None
        if not all(fields):
            raise BadRequestError(
                "Incomplete bootstrap admin configuration: username, email, and password are all required"
            )

        existing_admin = session.exec(
            select(UserRow).where(UserRow.role == "admin")
        ).first()
        if existing_admin is not None:
            return None

        assert cfg.bootstrap_admin_username is not None
        assert cfg.bootstrap_admin_email is not None
        assert cfg.bootstrap_admin_password is not None
        return self.create_user(
            session,
            username=cfg.bootstrap_admin_username,
            email=cfg.bootstrap_admin_email,
            password=cfg.bootstrap_admin_password,
            role="admin",
            is_active=True,
        )

    @staticmethod
    def to_user_read_dict(user: UserRow) -> dict:
        created_at = from_db_utc(user.created_at)
        assert created_at is not None
        return {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "role": user.role,
            "is_active": user.is_active,
            "created_at": created_at,
        }


auth_service = AuthService()
