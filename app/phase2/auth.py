"""Phase 2 placeholder: remaining auth endpoints (501). Login moved to app/routers/auth.py."""

from fastapi import APIRouter

from app.phase2.placeholders import not_implemented

router = APIRouter(prefix="/auth", tags=["auth (phase 2)"])


@router.post("/register", status_code=501)
def register() -> None:
    not_implemented("User registration")


@router.post("/refresh", status_code=501)
def refresh_token() -> None:
    not_implemented("Token refresh")
