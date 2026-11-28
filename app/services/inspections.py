"""Inspection workflow service (SIMULATED data). Routers call this; no logic lives in routes.

Tasks are planned work items. They never contain inspection findings: notes are free text
entered by a user, and the service never writes observations on its own.

Lifecycle (allowed transitions):
    open        -> assigned | in_progress | cancelled
    assigned    -> open | in_progress | completed | cancelled
    in_progress -> assigned | completed | cancelled
    completed   -> open                       (reopen; completed_at is cleared)
    cancelled   -> (terminal)

Rules:
- At most one ACTIVE task (open, assigned or in_progress) per asset. Completed and cancelled
  tasks do not block a new task.
- Priority score, category and related detection IDs are snapshotted at creation and never
  recomputed. Later scoring changes do not alter existing tasks.
- All timestamps are timezone-aware UTC.
"""

from datetime import datetime, timezone

from sqlalchemy import delete
from sqlmodel import Session, select

from app.core.errors import ConflictError, InvalidQueryError, NotFoundError
from app.db.codec import from_db_utc, to_db_utc
from app.db.database import db
from app.db.models import InspectionNoteRow, InspectionRow
from app.services.detection import DetectionService, detection_service
from app.services.priority import PriorityService, priority_service

ACTIVE = ("open", "assigned", "in_progress")
STATUSES = ("open", "assigned", "in_progress", "completed", "cancelled")
TRANSITIONS: dict[str, tuple[str, ...]] = {
    "open": ("assigned", "in_progress", "cancelled"),
    "assigned": ("open", "in_progress", "completed", "cancelled"),
    "in_progress": ("assigned", "completed", "cancelled"),
    "completed": ("open",),
    "cancelled": (),
}
SORT_FIELDS = ("created_at", "updated_at", "priority_score", "asset_id", "zone_id", "status")
PRIORITY_CATEGORIES = ("critical", "high", "moderate", "low", "insufficient_evidence")
DEFAULT_LIMIT = 100
MAX_LIMIT = 500
SCOPE_NOTE = ("Inspection tasks are planned operational work on SIMULATED data. They record "
              "no inspection findings and do not confirm any leak or failure.")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _to_dict(row: InspectionRow, notes: list[InspectionNoteRow]) -> dict:
    return {
        "inspection_id": row.id,
        "asset_id": row.asset_id,
        "asset_type": row.asset_type,
        "zone_id": row.zone_id,
        "related_detection_ids": list(row.related_detection_ids),
        "priority_score": row.priority_score,
        "priority_category": row.priority_category,
        "priority_snapshot_at": from_db_utc(row.priority_snapshot_at),
        "title": row.title,
        "description": row.description,
        "recommended_action": row.recommended_action,
        "status": row.status,
        "created_at": from_db_utc(row.created_at),
        "updated_at": from_db_utc(row.updated_at),
        "assigned_to": row.assigned_to,
        "notes": [{"timestamp": from_db_utc(n.timestamp), "text": n.text} for n in notes],
        "completed_at": from_db_utc(row.completed_at),
        "origin": row.origin,
        "data_source": row.data_source,
    }


class InspectionService:
    def __init__(self, priorities: PriorityService | None = None,
                 detections: DetectionService | None = None) -> None:
        self._priorities = priorities or priority_service
        self._detections = detections or detection_service

    # ---- helpers -----------------------------------------------------------------
    def reset(self) -> None:
        """Clear all tasks (intended for tests)."""
        db.init()
        with db.session() as session:
            try:
                session.exec(delete(InspectionNoteRow))
                session.exec(delete(InspectionRow))
                session.commit()
            except Exception:
                session.rollback()
                raise

    def _asset(self, asset_id: str) -> dict:
        """Return the priority record for an existing asset, or raise 404."""
        return self._priorities.get_priority(asset_id)

    def _asset_detections(self, asset_id: str) -> list[str]:
        self._detections._run()
        return sorted(d["detection_id"] for d in self._detections._detections if d["asset_id"] == asset_id)

    @staticmethod
    def _active_for(session: Session, asset_id: str, exclude: str | None = None) -> str | None:
        stmt = select(InspectionRow.id).where(
            InspectionRow.asset_id == asset_id,
            InspectionRow.status.in_(ACTIVE),
        )
        if exclude is not None:
            stmt = stmt.where(InspectionRow.id != exclude)
        return session.exec(stmt).first()

    @staticmethod
    def _next_id(session: Session) -> str:
        ids = session.exec(select(InspectionRow.id)).all()
        max_num = max((int(iid.split("-", 1)[1]) for iid in ids), default=0)
        return f"INS-{max_num + 1:04d}"

    @staticmethod
    def _notes_for(session: Session, inspection_id: str) -> list[InspectionNoteRow]:
        return list(
            session.exec(
                select(InspectionNoteRow)
                .where(InspectionNoteRow.inspection_id == inspection_id)
                .order_by(InspectionNoteRow.id)
            ).all()
        )

    # ---- create ------------------------------------------------------------------
    def create(self, *, asset_id: str, title: str | None = None, description: str | None = None,
               related_detection_ids: list[str] | None = None, assigned_to: str | None = None) -> dict:
        asset = self._asset(asset_id)  # 404 if the asset does not exist
        known = self._asset_detections(asset_id)
        if related_detection_ids is None:
            refs = known
        else:
            unique = sorted(set(related_detection_ids))
            if len(unique) != len(related_detection_ids):
                raise InvalidQueryError("related_detection_ids must not contain duplicates")
            unknown = [d for d in unique if d not in known]
            if unknown:
                raise InvalidQueryError(
                    f"Detections {unknown} do not exist on asset {asset_id}",
                    details={"asset_id": asset_id, "detection_ids": unknown})
            refs = unique

        with db.session() as session:
            try:
                existing = self._active_for(session, asset_id)
                if existing:
                    raise ConflictError(
                        f"Asset {asset_id} already has an active inspection task ({existing})",
                        details={"inspection_id": existing})

                now = to_db_utc(utcnow())
                score = asset["priority_score"]
                category = asset["priority_category"]
                has_score = score is not None
                inspection_id = self._next_id(session)
                status = "assigned" if assigned_to else "open"
                row = InspectionRow(
                    id=inspection_id,
                    asset_id=asset_id,
                    asset_type=asset["asset_type"],
                    zone_id=asset["zone_id"],
                    related_detection_ids=refs,
                    priority_score=score,
                    priority_category=category,
                    priority_snapshot_at=now if (has_score or category) else None,
                    title=title or f"Inspect {asset_id}",
                    description=description or "",
                    recommended_action=asset["recommended_action"],
                    status=status,
                    created_at=now,
                    updated_at=now,
                    assigned_to=assigned_to,
                    completed_at=None,
                    origin="priority" if refs else "manual",
                    data_source="simulated",
                )
                session.add(row)
                session.commit()
                session.refresh(row)
                return _to_dict(row, [])
            except Exception:
                session.rollback()
                raise

    # ---- read ---------------------------------------------------------------------
    def get(self, inspection_id: str) -> dict:
        with db.session() as session:
            row = session.get(InspectionRow, inspection_id)
            if row is None:
                raise NotFoundError(f"Inspection {inspection_id} not found")
            return _to_dict(row, self._notes_for(session, inspection_id))

    def list(self, *, asset_id=None, zone_id=None, status=None, priority_category=None,
             sort="created_at", order="desc", limit=DEFAULT_LIMIT, offset=0) -> dict:
        if sort not in SORT_FIELDS:
            raise InvalidQueryError(f"sort must be one of {list(SORT_FIELDS)}")
        if order not in ("asc", "desc"):
            raise InvalidQueryError("order must be 'asc' or 'desc'")
        if status is not None and status not in STATUSES:
            raise InvalidQueryError(f"status must be one of {list(STATUSES)}")
        if priority_category is not None and priority_category not in PRIORITY_CATEGORIES:
            raise InvalidQueryError(f"priority_category must be one of {list(PRIORITY_CATEGORIES)}")
        if not 1 <= limit <= MAX_LIMIT:
            raise InvalidQueryError(f"limit must be between 1 and {MAX_LIMIT}", details={"limit": limit})
        if offset < 0:
            raise InvalidQueryError("offset must be 0 or greater", details={"offset": offset})
        if zone_id is not None:
            self._priorities._det._sensors._check_zone(zone_id)
        if asset_id is not None:
            self._priorities._build()
            known = {a["asset_id"] for a in self._priorities._assets}
            if asset_id not in known:
                raise NotFoundError(f"Asset {asset_id} not found")

        with db.session() as session:
            stmt = select(InspectionRow)
            if asset_id is not None:
                stmt = stmt.where(InspectionRow.asset_id == asset_id)
            if zone_id is not None:
                stmt = stmt.where(InspectionRow.zone_id == zone_id)
            if status is not None:
                stmt = stmt.where(InspectionRow.status == status)
            if priority_category is not None:
                stmt = stmt.where(InspectionRow.priority_category == priority_category)
            db_rows = session.exec(stmt).all()
            notes_by_id: dict[str, list[InspectionNoteRow]] = {}
            if db_rows:
                ids = [r.id for r in db_rows]
                all_notes = session.exec(
                    select(InspectionNoteRow)
                    .where(InspectionNoteRow.inspection_id.in_(ids))
                    .order_by(InspectionNoteRow.id)
                ).all()
                for n in all_notes:
                    notes_by_id.setdefault(n.inspection_id, []).append(n)
            rows = [_to_dict(r, notes_by_id.get(r.id, [])) for r in db_rows]

        rows.sort(key=lambda t: t["inspection_id"])  # deterministic tie-break
        if sort == "priority_score":
            scored = [t for t in rows if t["priority_score"] is not None]
            unscored = [t for t in rows if t["priority_score"] is None]
            scored.sort(key=lambda t: t["priority_score"], reverse=(order == "desc"))
            rows = scored + unscored
        else:
            rows.sort(key=lambda t: t[sort], reverse=(order == "desc"))
        total = len(rows)
        page = rows[offset: offset + limit]
        return {"items": page, "count": len(page), "total": total, "limit": limit, "offset": offset,
                "sort": sort, "order": order, "data_source": "simulated"}

    def zone_list(self, zone_id: str, **filters) -> dict:
        self._priorities._det._sensors._check_zone(zone_id)
        result = self.list(zone_id=zone_id, **filters)
        result["zone_id"] = zone_id
        return result

    def summary(self) -> dict:
        with db.session() as session:
            rows = session.exec(select(InspectionRow)).all()
        status_counts = {s: 0 for s in STATUSES}
        zones: dict[str, int] = {}
        priorities = {c: 0 for c in PRIORITY_CATEGORIES}
        for t in rows:
            status_counts[t.status] += 1
            zones[t.zone_id] = zones.get(t.zone_id, 0) + 1
            key = t.priority_category or "insufficient_evidence"
            priorities[key] = priorities.get(key, 0) + 1
        active = sum(status_counts[s] for s in ACTIVE)
        return {
            "total_tasks": len(rows),
            "status_distribution": status_counts,
            "zone_distribution": {z: zones[z] for z in sorted(zones)},
            "priority_distribution": priorities,
            "active_count": active,
            "completed_count": status_counts["completed"],
            "cancelled_count": status_counts["cancelled"],
            "scope_note": SCOPE_NOTE,
            "data_source": "simulated",
        }

    # ---- update ---------------------------------------------------------------------
    def update(self, inspection_id: str, *, status=None, assigned_to=None, unassign=False, notes=None) -> dict:
        if assigned_to is not None and unassign:
            raise InvalidQueryError("assigned_to and unassign cannot be combined")
        if status is None and assigned_to is None and not unassign and notes is None:
            raise InvalidQueryError("No permitted fields supplied")

        with db.session() as session:
            try:
                row = session.get(InspectionRow, inspection_id)
                if row is None:
                    raise NotFoundError(f"Inspection {inspection_id} not found")
                if row.status == "cancelled":
                    raise ConflictError(f"Inspection {inspection_id} is cancelled and cannot be changed",
                                        details={"status": "cancelled"})

                now = to_db_utc(utcnow())
                if status is not None and status != row.status:
                    if status not in TRANSITIONS[row.status]:
                        raise ConflictError(
                            f"Invalid transition {row.status} -> {status}",
                            details={"from": row.status, "to": status,
                                     "allowed": list(TRANSITIONS[row.status])})
                    # Any transition into an ACTIVE state (including reopening a completed task)
                    # must not create a second active task for the same asset.
                    if status in ACTIVE and row.status not in ACTIVE:
                        holder = self._active_for(session, row.asset_id, exclude=inspection_id)
                        if holder:
                            raise ConflictError(
                                f"Asset {row.asset_id} already has an active inspection task ({holder})",
                                details={"inspection_id": holder})

                # Resolve the FINAL assignee and status first, then validate once.
                new_assignee = row.assigned_to
                if assigned_to is not None:
                    new_assignee = assigned_to
                if unassign:
                    new_assignee = None
                final_status = status if status is not None else row.status
                if final_status == "assigned" and not new_assignee and status == "assigned":
                    raise InvalidQueryError("Status 'assigned' requires assigned_to")
                if final_status == "completed" and not new_assignee:
                    # Completion requires someone to have carried the work out.
                    raise InvalidQueryError("Completing a task requires an assignee")
                if row.status == "completed" and (unassign or assigned_to is not None) and final_status == "completed":
                    raise ConflictError("Completed tasks cannot be reassigned; reopen the task first",
                                        details={"status": "completed"})

                if status is not None and status != row.status:
                    if status == "completed":
                        row.completed_at = now
                    elif row.status == "completed":  # reopen
                        row.completed_at = None
                    row.status = status
                if assigned_to is not None or unassign:
                    row.assigned_to = new_assignee
                    if row.status == "open" and new_assignee:
                        row.status = "assigned"
                    elif row.status == "assigned" and not new_assignee:
                        row.status = "open"

                if notes is not None:
                    session.add(InspectionNoteRow(inspection_id=inspection_id, timestamp=now, text=notes))
                row.updated_at = now
                session.add(row)
                session.commit()
                session.refresh(row)
                return _to_dict(row, self._notes_for(session, inspection_id))
            except Exception:
                session.rollback()
                raise


inspection_service = InspectionService()
