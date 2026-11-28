"""Alert service: auto-generate alerts from persisted detections and manage their lifecycle."""

import secrets
from datetime import datetime, timezone
from typing import Literal

from sqlmodel import Session, func, select

from app.db.codec import from_db_utc, to_db_utc
from app.db.database import db
from app.db.models import AlertRow, DetectionRow, SensorRow
from app.core.errors import NotFoundError


def _get_asset_type(session: "Session", sensor_id: str) -> str:
    sensor = session.get(SensorRow, sensor_id)
    return sensor.asset_type if sensor else "node"

AlertStatus = Literal["open", "acknowledged", "escalated", "resolved", "dismissed"]

_ANOMALY_TITLES: dict[str, str] = {
    "pressure_low": "Low Pressure Anomaly",
    "pressure_high": "High Pressure Anomaly",
    "flow_surge": "Flow Surge Detected",
    "flow_deviation": "Flow Deviation",
    "zero_flow": "Zero Flow Condition",
    "statistical_outlier": "Statistical Outlier",
}


def _make_title(anomaly_type: str, severity: str, asset_id: str) -> str:
    base = _ANOMALY_TITLES.get(anomaly_type, anomaly_type.replace("_", " ").title())
    return f"[{severity.upper()}] {base} — {asset_id}"


def _make_summary(detection: DetectionRow) -> str:
    return (
        f"{detection.anomaly_type.replace('_', ' ').title()} detected on "
        f"{detection.asset_id} (sensor {detection.sensor_id}). "
        f"Observed: {detection.observed_value:.2f} {detection.unit}. "
        f"{detection.explanation}"
    )


class AlertService:
    """Manage alert lifecycle derived from persisted detections."""

    # Severities that auto-generate alerts
    ALERT_SEVERITIES = {"high", "medium"}

    def _sync_from_detections(self, session: Session) -> None:
        """Idempotently create AlertRow records for qualifying detections not yet alerted."""
        # Find detection IDs that already have alerts
        existing_det_ids = set(
            session.exec(select(AlertRow.detection_id)).all()
        )

        # Query qualifying detections: high/medium severity
        stmt = select(DetectionRow).where(
            DetectionRow.severity.in_(list(self.ALERT_SEVERITIES))
        )
        detections = session.exec(stmt).all()

        now_utc = datetime.now(timezone.utc)
        now_db = to_db_utc(now_utc)

        for det in detections:
            if det.id in existing_det_ids:
                continue
            asset_type = _get_asset_type(session, det.sensor_id)
            alert = AlertRow(
                id=f"ALT-{secrets.token_hex(8)}",
                detection_id=det.id,
                asset_id=det.asset_id,
                asset_type=asset_type,
                zone_id=det.zone_id,
                sensor_id=det.sensor_id,
                anomaly_type=det.anomaly_type,
                severity=det.severity,
                status="open",
                title=_make_title(det.anomaly_type, det.severity, det.asset_id),
                summary=_make_summary(det),
                observed_value=det.observed_value,
                unit=det.unit,
                detected_at=det.timestamp,
                created_at=now_db,
                updated_at=now_db,
            )
            session.add(alert)

        session.commit()

    def _to_dict(self, alert: AlertRow) -> dict:
        return {
            "alert_id": alert.id,
            "detection_id": alert.detection_id,
            "asset_id": alert.asset_id,
            "asset_type": alert.asset_type,
            "zone_id": alert.zone_id,
            "sensor_id": alert.sensor_id,
            "anomaly_type": alert.anomaly_type,
            "severity": alert.severity,
            "status": alert.status,
            "title": alert.title,
            "summary": alert.summary,
            "observed_value": alert.observed_value,
            "unit": alert.unit,
            "detected_at": from_db_utc(alert.detected_at),
            "created_at": from_db_utc(alert.created_at),
            "updated_at": from_db_utc(alert.updated_at),
            "acknowledged_by": alert.acknowledged_by,
            "acknowledged_at": from_db_utc(alert.acknowledged_at) if alert.acknowledged_at else None,
            "resolved_by": alert.resolved_by,
            "resolved_at": from_db_utc(alert.resolved_at) if alert.resolved_at else None,
            "notes": alert.notes,
            "related_inspection_id": alert.related_inspection_id,
            "data_source": "simulated",
        }

    def list_alerts(
        self,
        *,
        status: str | None = None,
        severity: str | None = None,
        zone_id: str | None = None,
        asset_id: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> dict:
        with db.session() as session:
            self._sync_from_detections(session)

            stmt = select(AlertRow)
            if status:
                stmt = stmt.where(AlertRow.status == status)
            if severity:
                stmt = stmt.where(AlertRow.severity == severity)
            if zone_id:
                stmt = stmt.where(AlertRow.zone_id == zone_id)
            if asset_id:
                stmt = stmt.where(AlertRow.asset_id == asset_id)

            total = session.exec(select(func.count()).select_from(stmt.subquery())).one()
            alerts = session.exec(
                stmt.order_by(AlertRow.detected_at.desc()).offset(offset).limit(limit)
            ).all()

            return {
                "items": [self._to_dict(a) for a in alerts],
                "count": len(alerts),
                "total": total,
                "limit": limit,
                "offset": offset,
                "data_source": "simulated",
            }

    def get_alert(self, alert_id: str) -> dict:
        with db.session() as session:
            alert = session.get(AlertRow, alert_id)
            if alert is None:
                raise NotFoundError(f"Alert '{alert_id}' not found")
            return self._to_dict(alert)

    def summary(self) -> dict:
        with db.session() as session:
            self._sync_from_detections(session)

            alerts = session.exec(select(AlertRow)).all()
            by_status: dict[str, int] = {}
            by_severity: dict[str, int] = {}
            high_open = 0
            for a in alerts:
                by_status[a.status] = by_status.get(a.status, 0) + 1
                by_severity[a.severity] = by_severity.get(a.severity, 0) + 1
                if a.severity == "high" and a.status == "open":
                    high_open += 1

            return {
                "total": len(alerts),
                "by_status": by_status,
                "by_severity": by_severity,
                "open_count": by_status.get("open", 0),
                "acknowledged_count": by_status.get("acknowledged", 0),
                "escalated_count": by_status.get("escalated", 0),
                "resolved_count": by_status.get("resolved", 0),
                "dismissed_count": by_status.get("dismissed", 0),
                "high_severity_open": high_open,
                "scope_note": "Alerts derived from high/medium severity sensor anomaly detections (simulated data).",
                "data_source": "simulated",
            }

    def update_alert(
        self,
        alert_id: str,
        *,
        status: str | None,
        notes: str | None,
        actor_username: str,
    ) -> dict:
        with db.session() as session:
            alert = session.get(AlertRow, alert_id)
            if alert is None:
                raise NotFoundError(f"Alert '{alert_id}' not found")

            now_db = to_db_utc(datetime.now(timezone.utc))

            if status is not None:
                alert.status = status
                if status in ("acknowledged", "escalated") and alert.acknowledged_by is None:
                    alert.acknowledged_by = actor_username
                    alert.acknowledged_at = now_db
                if status in ("resolved", "dismissed"):
                    if alert.resolved_by is None:
                        alert.resolved_by = actor_username
                        alert.resolved_at = now_db

            if notes is not None:
                existing = alert.notes or ""
                ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
                separator = "\n" if existing else ""
                alert.notes = f"{existing}{separator}[{ts} {actor_username}] {notes}"

            alert.updated_at = now_db
            session.add(alert)
            session.commit()
            session.refresh(alert)
            return self._to_dict(alert)


alert_service = AlertService()
