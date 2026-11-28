"""Authentication endpoints: login, logout, and current user."""

from fastapi import APIRouter, Depends
from sqlmodel import Session

from app.core.auth_deps import get_current_session_and_user, get_current_user
from app.db.codec import from_db_utc
from app.db.database import get_session
from app.db.models import AuthSessionRow, UserRow
from app.schemas.auth import LoginRequest, LoginResponse, LogoutResponse, UserRead
from app.services.auth import auth_service

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, session: Session = Depends(get_session)) -> dict:
    user, raw_token, sess = auth_service.authenticate(
        session,
        identifier=payload.identifier,
        password=payload.password,
    )
    expires_at = from_db_utc(sess.expires_at)
    assert expires_at is not None
    return {
        "access_token": raw_token,
        "token_type": "bearer",
        "expires_at": expires_at,
        "user": auth_service.to_user_read_dict(user),
    }


@router.post("/logout", response_model=LogoutResponse)
def logout(
    auth_ctx: tuple[UserRow, AuthSessionRow] = Depends(get_current_session_and_user),
    session: Session = Depends(get_session),
) -> dict:
    _, sess = auth_ctx
    auth_service.revoke_session(session, sess)
    return {"revoked": True, "message": "Session revoked"}


@router.get("/me", response_model=UserRead)
def me(user: UserRow = Depends(get_current_user)) -> dict:
    return auth_service.to_user_read_dict(user)
