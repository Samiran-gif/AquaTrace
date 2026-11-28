"""FastAPI dependencies for bearer-token authentication."""

from typing import Callable

from fastapi import Depends, Header
from sqlmodel import Session

from app.core.errors import ForbiddenError, UnauthorizedError
from app.db.database import get_session
from app.db.models import AuthSessionRow, UserRow
from app.services.auth import auth_service


def _extract_bearer_token(authorization: str | None) -> str:
    if not authorization:
        raise UnauthorizedError("Authentication required")
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise UnauthorizedError("Invalid authorization header")
    return token.strip()


def get_current_session_and_user(
    authorization: str | None = Header(default=None),
    session: Session = Depends(get_session),
) -> tuple[UserRow, AuthSessionRow]:
    token = _extract_bearer_token(authorization)
    return auth_service.resolve_session(session, token)


def get_current_user(
    auth_ctx: tuple[UserRow, AuthSessionRow] = Depends(get_current_session_and_user),
) -> UserRow:
    user, _ = auth_ctx
    return user


def require_roles(*allowed_roles: str) -> Callable[[UserRow], UserRow]:
    """Return a FastAPI dependency enforcing that the authenticated user has an allowed role."""

    def _checker(user: UserRow = Depends(get_current_user)) -> UserRow:
        if user.role not in allowed_roles:
            raise ForbiddenError("Insufficient permissions for this operation")
        return user

    return _checker


require_operator = require_roles("operator", "admin")
require_admin = require_roles("admin")
