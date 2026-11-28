"""Alert workflow endpoints (SIMULATED data).

Route order: /alerts/summary before /alerts/{alert_id}.
GET  /alerts          — viewer+
GET  /alerts/summary  — viewer+
GET  /alerts/{id}     — viewer+
PATCH /alerts/{id}    — operator+
"""

from typing import Literal

from fastapi import APIRouter, Depends, Path, Query

from app.core.auth_deps import get_current_user, require_operator
from app.db.models import UserRow
from app.schemas.alerts import AlertList, AlertRead, AlertSummary, AlertUpdate
from app.services.alerts import alert_service

router = APIRouter(tags=["alerts"])

ALERT_ID_PATTERN = r"^ALT-[0-9a-f]{16}$"
AlertStatus = Literal["open", "acknowledged", "escalated", "resolved", "dismissed"]
AlertSeverity = Literal["low", "medium", "high"]


@router.get("/alerts/summary", response_model=AlertSummary, dependencies=[Depends(get_current_user)])
def alerts_summary() -> dict:
    return alert_service.summary()


@router.get("/alerts", response_model=AlertList, dependencies=[Depends(get_current_user)])
def list_alerts(
    status: AlertStatus | None = Query(default=None),
    severity: AlertSeverity | None = Query(default=None),
    zone_id: str | None = Query(default=None),
    asset_id: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> dict:
    return alert_service.list_alerts(
        status=status,
        severity=severity,
        zone_id=zone_id,
        asset_id=asset_id,
        limit=limit,
        offset=offset,
    )


@router.get("/alerts/{alert_id}", response_model=AlertRead, dependencies=[Depends(get_current_user)])
def get_alert(alert_id: str = Path(pattern=ALERT_ID_PATTERN)) -> dict:
    return alert_service.get_alert(alert_id)


@router.patch("/alerts/{alert_id}", response_model=AlertRead)
def update_alert(
    payload: AlertUpdate,
    alert_id: str = Path(pattern=ALERT_ID_PATTERN),
    actor: UserRow = Depends(require_operator),
) -> dict:
    return alert_service.update_alert(
        alert_id,
        status=payload.status,
        notes=payload.notes,
        actor_username=actor.username,
    )
