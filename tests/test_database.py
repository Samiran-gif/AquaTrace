"""Phase 8 database infrastructure, seeding, relationships, and persistence tests."""

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlmodel import select

from app.config import get_settings
from app.core.store import ItemStore
from app.db.codec import from_db_utc, to_db_utc
from app.db.database import PROJECT_ROOT, Database, _resolve_url, db, get_session
from app.db.models import (
    InspectionNoteRow,
    InspectionRow,
    NodeRow,
    PipelineRow,
    ReadingRow,
    SensorRow,
    ZoneRow,
)
from app.db.seed import network_is_seeded, seed_network
from app.main import create_app
from app.services.inspections import InspectionService
from app.services.network import NetworkService
from app.services.sensors import SensorService


def _fresh_db(tmp_path, name: str = "unit.db") -> Database:
    url = f"sqlite:///{(tmp_path / name).as_posix()}"
    local_db = Database(url)
    local_db.init()
    return local_db


def test_init_is_idempotent(tmp_path):
    local_db = _fresh_db(tmp_path)
    local_db.init()
    with local_db.session() as session:
        assert network_is_seeded(session) is False
    local_db.engine.dispose()


def test_default_sqlite_url_resolves_to_repo_root():
    expected = (PROJECT_ROOT / "data" / "aquatrace.db").resolve().as_posix()
    assert PROJECT_ROOT.name == "phased-api"
    assert _resolve_url("sqlite:///./data/aquatrace.db") == f"sqlite:///{expected}"


def test_seed_counts_and_idempotency(tmp_path):
    local_db = _fresh_db(tmp_path)
    with local_db.session() as session:
        first = seed_network(session)
        assert first == {
            "zones": 3,
            "nodes": 12,
            "pipelines": 17,
            "sensors": 18,
            "readings": 18 * 288,
            "skipped": 0,
        }
        assert network_is_seeded(session) is True

        # Modify a zone name to verify subsequent seed does not overwrite existing data.
        zone = session.get(ZoneRow, "ZN-01")
        assert zone is not None
        zone.name = "Preserved Name"
        session.add(zone)
        session.commit()

        second = seed_network(session)
        assert second == {"zones": 0, "nodes": 0, "pipelines": 0, "sensors": 0, "readings": 0, "skipped": 1}
        assert session.get(ZoneRow, "ZN-01").name == "Preserved Name"
    local_db.engine.dispose()


def test_foreign_keys_and_cascade_delete(tmp_path):
    local_db = _fresh_db(tmp_path)
    with local_db.session() as session:
        seed_network(session)

        # Unknown zone_id must be rejected by PRAGMA foreign_keys=ON.
        session.add(
            NodeRow(
                id="ND-999",
                zone_id="ZN-99",
                node_type="junction",
                coordinates=[0.0, 0.0],
                elevation_m=10.0,
                status="operational",
                metadata_json={},
            )
        )
        with pytest.raises(IntegrityError):
            session.commit()
        session.rollback()

        # Unknown sensor_id on reading must be rejected.
        session.add(
            ReadingRow(
                id="RD-BAD-1",
                sensor_id="SN-PR-999",
                timestamp=datetime(2026, 11, 25, 0, 0),
                value=100.0,
                quality="good",
                unit="kPa",
            )
        )
        with pytest.raises(IntegrityError):
            session.commit()
        session.rollback()

        # Deleting an inspection cascades to its notes.
        now = datetime(2026, 11, 25, 0, 0)
        insp = InspectionRow(
            id="INS-9001",
            asset_id="ND-001",
            asset_type="node",
            zone_id="ZN-01",
            related_detection_ids=[],
            title="Test cascade",
            description="",
            recommended_action="Routine",
            status="open",
            created_at=now,
            updated_at=now,
            origin="manual",
        )
        session.add(insp)
        session.flush()
        session.add(InspectionNoteRow(inspection_id="INS-9001", timestamp=now, text="Note 1"))
        session.commit()

        session.delete(insp)
        session.commit()
        notes = session.exec(select(InspectionNoteRow).where(InspectionNoteRow.inspection_id == "INS-9001")).all()
        assert notes == []
    local_db.engine.dispose()


def test_relationships_traverse_graph(tmp_path):
    local_db = _fresh_db(tmp_path)
    with local_db.session() as session:
        seed_network(session)
        z1 = session.get(ZoneRow, "ZN-01")
        assert z1 is not None
        assert len(z1.nodes) == z1.node_count
        assert len(z1.pipelines) == z1.pipeline_count
        assert len(z1.sensors) > 0

        s1 = session.get(SensorRow, "SN-PR-001")
        assert s1 is not None
        assert s1.zone.id == "ZN-01"
        assert len(s1.readings) == 288
    local_db.engine.dispose()


def test_utc_codec_round_trip():
    plus_two = timezone(timedelta(hours=2))
    aware = datetime(2026, 11, 28, 14, 30, tzinfo=plus_two)
    stored = to_db_utc(aware)
    assert stored.tzinfo is None
    assert stored == datetime(2026, 11, 28, 12, 30)

    restored = from_db_utc(stored)
    assert restored == datetime(2026, 11, 28, 12, 30, tzinfo=timezone.utc)
    assert from_db_utc(None) is None


def test_get_session_dependency_yields_and_closes():
    gen = get_session()
    session = next(gen)
    assert session.exec(select(ZoneRow)).all()
    with pytest.raises(StopIteration):
        next(gen)


def test_item_store_persists_across_instances():
    store_a = ItemStore()
    store_a.clear()
    try:
        created = store_a.create("Persisted Valve", "SQLite backed")
        store_b = ItemStore()
        fetched = store_b.get(created["id"])
        assert fetched["name"] == "Persisted Valve"
        assert fetched["created_at"].tzinfo == timezone.utc
    finally:
        store_a.clear()


def test_inspection_service_persists_across_instances():
    svc_a = InspectionService()
    svc_a.reset()
    try:
        created = svc_a.create(asset_id="ND-001", title="Persist check", assigned_to="operator-1")
        assert created["inspection_id"] == "INS-0001"
        svc_a.update(created["inspection_id"], notes="Checked in DB")

        svc_b = InspectionService()
        loaded = svc_b.get("INS-0001")
        assert loaded["title"] == "Persist check"
        assert loaded["assigned_to"] == "operator-1"
        assert len(loaded["notes"]) == 1
        assert loaded["notes"][0]["text"] == "Checked in DB"

        second = svc_b.create(asset_id="ND-002", title="Second")
        assert second["inspection_id"] == "INS-0002"
    finally:
        svc_a.reset()


def test_network_and_sensor_services_read_from_db():
    net = NetworkService()
    assert len(net.list_zones()) == 3
    assert len(net.list_nodes()) == 12
    assert len(net.list_pipelines()) == 17

    sensors = SensorService()
    assert len(sensors.list_sensors()) == 18
    page = sensors.query_readings(sensor_id="SN-PR-001", limit=10, offset=0)
    assert page["total"] == 288
    assert page["count"] == 10
    assert page["items"][0]["timestamp"].tzinfo == timezone.utc


def test_app_lifespan_initializes_and_seeds_empty_db(tmp_path, monkeypatch):
    prev_url = db.url
    fresh_file = tmp_path / "lifespan.db"
    db.configure(f"sqlite:///{fresh_file.as_posix()}")
    try:
        from tests.conftest import make_auth_headers

        with TestClient(create_app()) as client:
            client.headers.update(make_auth_headers("operator"))
            r = client.get("/api/v1/zones")
            assert r.status_code == 200
            assert r.json()["count"] == 3
    finally:
        db.configure(prev_url)
        get_settings.cache_clear()
