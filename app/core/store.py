"""SQLite-backed item store used by Phase 1 endpoints."""

from datetime import datetime, timezone

from sqlalchemy import delete
from sqlmodel import select

from app.core.errors import NotFoundError
from app.db.codec import from_db_utc, to_db_utc
from app.db.database import db
from app.db.models import ItemRow


def _to_dict(row: ItemRow) -> dict:
    return {
        "id": row.id,
        "name": row.name,
        "description": row.description,
        "created_at": from_db_utc(row.created_at),
        "updated_at": from_db_utc(row.updated_at),
    }


class ItemStore:
    def list(self) -> list[dict]:
        with db.session() as session:
            rows = session.exec(select(ItemRow).order_by(ItemRow.id)).all()
            return [_to_dict(row) for row in rows]

    def get(self, item_id: int) -> dict:
        with db.session() as session:
            row = session.get(ItemRow, item_id)
            if row is None:
                raise NotFoundError(f"Item {item_id} not found")
            return _to_dict(row)

    def create(self, name: str, description: str | None) -> dict:
        now = to_db_utc(datetime.now(timezone.utc))
        with db.session() as session:
            try:
                row = ItemRow(name=name, description=description, created_at=now, updated_at=now)
                session.add(row)
                session.commit()
                session.refresh(row)
                return _to_dict(row)
            except Exception:
                session.rollback()
                raise

    def update(self, item_id: int, changes: dict) -> dict:
        with db.session() as session:
            try:
                row = session.get(ItemRow, item_id)
                if row is None:
                    raise NotFoundError(f"Item {item_id} not found")
                for key, value in changes.items():
                    setattr(row, key, value)
                row.updated_at = to_db_utc(datetime.now(timezone.utc))
                session.add(row)
                session.commit()
                session.refresh(row)
                return _to_dict(row)
            except Exception:
                session.rollback()
                raise

    def delete(self, item_id: int) -> None:
        with db.session() as session:
            try:
                row = session.get(ItemRow, item_id)
                if row is None:
                    raise NotFoundError(f"Item {item_id} not found")
                session.delete(row)
                session.commit()
            except Exception:
                session.rollback()
                raise

    def clear(self) -> None:
        """Remove all items (intended for tests)."""
        db.init()
        with db.session() as session:
            try:
                session.exec(delete(ItemRow))
                session.commit()
            except Exception:
                session.rollback()
                raise


item_store = ItemStore()
