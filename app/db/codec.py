"""Datetime codec. SQLite has no timezone type, so timestamps are stored as naive UTC and
re-attached as UTC on read. All values entering the database must already be UTC."""

from datetime import datetime, timezone


def to_db_utc(value: datetime) -> datetime:
    """Normalise to naive UTC for storage. Naive input is treated as UTC."""
    if value.tzinfo is None:
        return value
    return value.astimezone(timezone.utc).replace(tzinfo=None)


def from_db_utc(value: datetime | None) -> datetime | None:
    """Re-attach UTC to a value read from SQLite."""
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)
