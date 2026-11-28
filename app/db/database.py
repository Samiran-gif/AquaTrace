"""Database engine, sessions and initialisation (SQLModel + SQLite).

- The URL comes from settings (APP_DATABASE_URL). Default: sqlite:///./data/aquatrace.db
- create_all() is idempotent and never drops tables. No destructive startup behaviour.
- Foreign keys are enforced on every SQLite connection (PRAGMA foreign_keys=ON).
"""

from pathlib import Path

from sqlalchemy import event
from sqlalchemy.engine import Engine
from sqlmodel import Session, SQLModel, create_engine

from app.config import get_settings

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent


def _resolve_url(url: str) -> str:
    """Make relative SQLite file paths absolute against the project root."""
    prefix = "sqlite:///"
    if url.startswith(prefix) and not url.startswith(prefix + ":memory:"):
        path = url[len(prefix):]
        p = Path(path)
        if not p.is_absolute():
            p = (PROJECT_ROOT / p).resolve()
            return prefix + p.as_posix()
    return url


def make_engine(url: str) -> Engine:
    resolved = _resolve_url(url)
    if resolved.startswith("sqlite:///") and ":memory:" not in resolved:
        Path(resolved[len("sqlite:///"):]).parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(
        resolved,
        connect_args={"check_same_thread": False},
    )

    @event.listens_for(engine, "connect")
    def _enable_foreign_keys(dbapi_connection, _record):  # pragma: no cover - trivial
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    return engine


class Database:
    """Holds one engine. Replaceable for tests via configure()."""

    def __init__(self, url: str | None = None) -> None:
        self.url = url or get_settings().database_url
        self.engine: Engine = make_engine(self.url)

    def configure(self, url: str) -> None:
        self.engine.dispose()
        self.url = url
        self.engine = make_engine(url)

    def init(self) -> None:
        """Create any missing tables. Safe to call repeatedly; never drops data."""
        # Import models so they register with SQLModel.metadata before create_all.
        from app.db import models  # noqa: F401

        SQLModel.metadata.create_all(self.engine)

    def session(self) -> Session:
        return Session(self.engine, expire_on_commit=False)


db = Database()


def get_session():
    """FastAPI dependency: one session per request, closed afterwards."""
    with db.session() as session:
        yield session
