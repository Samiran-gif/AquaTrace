"""Shared pytest configuration: isolate tests from the default on-disk database."""

import pytest

from app.db.database import db
from app.db.seed import seed_network


@pytest.fixture(scope="session", autouse=True)
def _isolated_test_db(tmp_path_factory):
    db_file = tmp_path_factory.mktemp("aquatrace_db") / "test_aquatrace.db"
    db.configure(f"sqlite:///{db_file.as_posix()}")
    db.init()
    with db.session() as session:
        seed_network(session)
    yield
    db.engine.dispose()
