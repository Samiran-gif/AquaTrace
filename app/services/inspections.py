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

import threading
from datetime import datetime, timezone
from itertools import count

from app.core.errors import ConflictError, InvalidQueryError, NotFoundError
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


class InspectionService:
    def __init__(self, priorities: PriorityService | None = None,
                 detections: DetectionService | None = None) -> None:
        self._priorities = priorities or priority_service
        self._detections = detections or detection_service
        self._tasks: dict[str, dict] = {}
        self._ids = count(1)
        self._lock = threading.RLock()

    # ---- helpers -----------------------------------------------------------------
    def reset(self) -> None:
        """Clear all tasks and restart the ID sequence (intended for tests)."""
        with self._lock:
            self._tasks.clear()
            self._ids = count(1)

    def _asset(self, asset_id: str) -> dict:
        """Return the priority record for an existing asset, or raise 404."""
        return self._priorities.get_priority(asset_id)

    def _asset_detections(self, asset_id: str) -> list[str]:
        self._detections._run()
        return sorted(d["detection_id"] for d in self._detections._detections if d["asset_id"] == asset_id)

    def _active_for(self, asset_id: str, exclude: str | None = None) -> str | None:
        for t in self._tasks.values():
            if t["asset_id"] == asset_id and t["status"] in ACTIVE and t["inspection_id"] != exclude:
                return t["inspection_id"]
        return None

    @staticmethod
    def _public(t: dict) -> dict:
        out = dict(t)
        out["notes"] = [dict(n) for n in t["notes"]]
        out["related_detection_ids"] = list(t["related_detection_ids"])
        return out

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

        with self._lock:
            existing = self._active_for(asset_id)
            if existing:
                raise ConflictError(
                    f"Asset {asset_id} already has an active inspection task ({existing})",
                    details={"inspection_id": existing})

            now = utcnow()
            score = asset["priority_score"]
            category = asset["priority_category"]
            has_score = score is not None
            inspection_id = f"INS-{next(self._ids):04d}"
            status = "assigned" if assigned_to else "open"
            task = {
                "inspection_id": inspection_id,
                "asset_id": asset_id,
                "asset_type": asset["asset_type"],
                "zone_id": asset["zone_id"],
                "related_detection_ids": refs,
                "priority_score": score,
                "priority_category": category,
                "priority_snapshot_at": now if (has_score or category) else None,
                "title": title or f"Inspect {asset_id}",
                "description": description or "",
                "recommended_action": asset["recommended_action"],
                "status": status,
                "created_at": now,
                "updated_at": now,
                "assigned_to": assigned_to,
                "notes": [],
                "completed_at": None,
                "origin": "priority" if refs else "manual",
                "data_source": "simulated",
            }
            self._tasks[inspection_id] = task
            return self._public(task)

    # ---- read ---------------------------------------------------------------------
    def get(self, inspection_id: str) -> dict:
        with self._lock:
            t = self._tasks.get(inspection_id)
            if t is None:
                raise NotFoundError(f"Inspection {inspection_id} not found")
            return self._public(t)

    @staticmethod
    def _sort_key(sort: str):
        if sort == "priority_score":
            # Unscored tasks sort last regardless of order (handled by caller).
            return lambda t: (t["priority_score"] is None, t["priority_score"] or 0.0)
        return lambda t: t[sort]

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

        with self._lock:
            rows = [t for t in self._tasks.values()
                    if (asset_id is None or t["asset_id"] == asset_id)
                    and (zone_id is None or t["zone_id"] == zone_id)
                    and (status is None or t["status"] == status)
                    and (priority_category is None or t["priority_category"] == priority_category)]
            rows.sort(key=lambda t: t["inspection_id"])  # deterministic tie-break
            if sort == "priority_score":
                scored = [t for t in rows if t["priority_score"] is not None]
                unscored = [t for t in rows if t["priority_score"] is None]
                scored.sort(key=lambda t: t["priority_score"], reverse=(order == "desc"))
                rows = scored + unscored
            else:
                rows.sort(key=lambda t: t[sort], reverse=(order == "desc"))
            total = len(rows)
            page = [self._public(t) for t in rows[offset: offset + limit]]
        return {"items": page, "count": len(page), "total": total, "limit": limit, "offset": offset,
                "sort": sort, "order": order, "data_source": "simulated"}

    def zone_list(self, zone_id: str, **filters) -> dict:
        self._priorities._det._sensors._check_zone(zone_id)
        result = self.list(zone_id=zone_id, **filters)
        result["zone_id"] = zone_id
        return result

    def summary(self) -> dict:
        with self._lock:
            rows = list(self._tasks.values())
        status_counts = {s: 0 for s in STATUSES}
        zones: dict[str, int] = {}
        priorities = {c: 0 for c in PRIORITY_CATEGORIES}
        for t in rows:
            status_counts[t["status"]] += 1
            zones[t["zone_id"]] = zones.get(t["zone_id"], 0) + 1
            key = t["priority_category"] or "insufficient_evidence"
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

        with self._lock:
            t = self._tasks.get(inspection_id)
            if t is None:
                raise NotFoundError(f"Inspection {inspection_id} not found")
            if t["status"] == "cancelled":
                raise ConflictError(f"Inspection {inspection_id} is cancelled and cannot be changed",
                                    details={"status": "cancelled"})

            now = utcnow()
            if status is not None and status != t["status"]:
                if status not in TRANSITIONS[t["status"]]:
                    raise ConflictError(
                        f"Invalid transition {t['status']} -> {status}",
                        details={"from": t["status"], "to": status,
                                 "allowed": list(TRANSITIONS[t["status"]])})
                # Any transition into an ACTIVE state (including reopening a completed task)
                # must not create a second active task for the same asset.
                if status in ACTIVE and t["status"] not in ACTIVE:
                    holder = self._active_for(t["asset_id"], exclude=inspection_id)
                    if holder:
                        raise ConflictError(
                            f"Asset {t['asset_id']} already has an active inspection task ({holder})",
                            details={"inspection_id": holder})

            # Resolve the FINAL assignee and status first, then validate once.
            new_assignee = t["assigned_to"]
            if assigned_to is not None:
                new_assignee = assigned_to
            if unassign:
                new_assignee = None
            final_status = status if status is not None else t["status"]
            if final_status == "assigned" and not new_assignee and status == "assigned":
                raise InvalidQueryError("Status 'assigned' requires assigned_to")
            if final_status == "completed" and not new_assignee:
                # Completion requires someone to have carried the work out.
                raise InvalidQueryError("Completing a task requires an assignee")
            if t["status"] == "completed" and (unassign or assigned_to is not None) and final_status == "completed":
                raise ConflictError("Completed tasks cannot be reassigned; reopen the task first",
                                    details={"status": "completed"})

            if status is not None and status != t["status"]:
                if status == "completed":
                    t["completed_at"] = now
                elif t["status"] == "completed":  # reopen
                    t["completed_at"] = None
                t["status"] = status
            if assigned_to is not None or unassign:
                t["assigned_to"] = new_assignee
                if t["status"] == "open" and new_assignee:
                    t["status"] = "assigned"
                elif t["status"] == "assigned" and not new_assignee:
                    t["status"] = "open"

            if notes is not None:
                t["notes"].append({"timestamp": now, "text": notes})
            t["updated_at"] = now
            return self._public(t)


inspection_service = InspectionService()
