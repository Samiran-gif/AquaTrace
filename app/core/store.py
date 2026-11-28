"""In-memory item store used by Phase 1 endpoints. Replace with a database in later phases."""

import threading
from datetime import datetime, timezone
from itertools import count

from app.core.errors import NotFoundError


class ItemStore:
    def __init__(self) -> None:
        self._items: dict[int, dict] = {}
        self._ids = count(1)
        self._lock = threading.Lock()

    def list(self) -> list[dict]:
        with self._lock:
            return [dict(item) for item in self._items.values()]

    def get(self, item_id: int) -> dict:
        with self._lock:
            if item_id not in self._items:
                raise NotFoundError(f"Item {item_id} not found")
            return dict(self._items[item_id])

    def create(self, name: str, description: str | None) -> dict:
        with self._lock:
            item_id = next(self._ids)
            now = datetime.now(timezone.utc)
            item = {
                "id": item_id,
                "name": name,
                "description": description,
                "created_at": now,
                "updated_at": now,
            }
            self._items[item_id] = item
            return dict(item)

    def update(self, item_id: int, changes: dict) -> dict:
        with self._lock:
            if item_id not in self._items:
                raise NotFoundError(f"Item {item_id} not found")
            self._items[item_id].update(changes)
            self._items[item_id]["updated_at"] = datetime.now(timezone.utc)
            return dict(self._items[item_id])

    def delete(self, item_id: int) -> None:
        with self._lock:
            if item_id not in self._items:
                raise NotFoundError(f"Item {item_id} not found")
            del self._items[item_id]

    def clear(self) -> None:
        """Remove all items and reset the ID sequence (intended for tests)."""
        with self._lock:
            self._items.clear()
            self._ids = count(1)


item_store = ItemStore()
