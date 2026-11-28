"""Shared pytest configuration: isolate tests from the default on-disk database."""

import pytest

from app.db.database import db
from app.db.seed import seed_network
from app.services.auth import auth_service


def make_auth_headers(role: str = "operator", username: str | None = None) -> dict[str, str]:
    """Create (or reuse) a test user for `role` and return Authorization Bearer headers."""
    uname = username or f"test_{role}"
    email = f"{uname}@aquatrace.local"
    password = "TestPassword123!"
    with db.session() as session:
        user = auth_service.get_user_by_identifier(session, uname)
        if user is None:
            auth_service.create_user(
                session,
                username=uname,
                email=email,
                password=password,
                role=role,
                is_active=True,
            )
        _, raw_token, _ = auth_service.authenticate(session, identifier=uname, password=password)
    return {"Authorization": f"Bearer {raw_token}"}


@pytest.fixture(scope="session", autouse=True)
def _isolated_test_db(tmp_path_factory):
    db_file = tmp_path_factory.mktemp("aquatrace_db") / "test_aquatrace.db"
    db.configure(f"sqlite:///{db_file.as_posix()}")
    db.init()
    with db.session() as session:
        seed_network(session)
    yield
    db.engine.dispose()
