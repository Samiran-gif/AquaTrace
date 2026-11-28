"""Phase 2 placeholder: webhook endpoints (501)."""

from fastapi import APIRouter

from app.phase2.placeholders import not_implemented

router = APIRouter(prefix="/webhooks", tags=["webhooks (phase 2)"])


@router.post("", status_code=501)
def register_webhook() -> None:
    not_implemented("Webhook registration")


@router.post("/{webhook_id}/deliveries", status_code=501)
def deliver_webhook(webhook_id: str) -> None:
    not_implemented("Webhook delivery")
