"""Phase 9 detection & priority persistence, recompute, and regression tests."""

from datetime import timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func
from sqlmodel import select

from app.core.errors import InvalidQueryError, NotFoundError
from app.db.database import db
from app.db.models import AssetPriorityRow, DataQualityIssueRow, DetectionRow
from app.db.seed import seed_network
from app.main import create_app
from app.services.detection import DetectionService, detection_service
from app.services.priority import PriorityService, priority_service


def test_detections_and_issues_are_persisted_in_sqlite():
    svc = DetectionService()
    info = svc.ensure_persisted()
    assert info["detections"] > 0
    assert info["data_quality_issues"] > 0

    with db.session() as session:
        det_count = session.exec(select(func.count()).select_from(DetectionRow)).one()
        iss_count = session.exec(select(func.count()).select_from(DataQualityIssueRow)).one()
        assert det_count == info["detections"]
        assert iss_count == info["data_quality_issues"]


def test_priorities_are_persisted_in_sqlite():
    svc = PriorityService()
    info = svc.ensure_persisted()
    assert info["total_prioritized_assets"] == 29  # 12 nodes + 17 pipelines

    with db.session() as session:
        pri_count = session.exec(select(func.count()).select_from(AssetPriorityRow)).one()
        assert pri_count == 29


def test_reload_from_sqlite_after_cache_reset():
    det_svc = DetectionService()
    det_svc.ensure_persisted()
    expected_dets = det_svc.list_detections(limit=500)
    expected_summary = det_svc.summary()

    # Simulate process restart: clear cache and instantiate a fresh service.
    det_svc.reset_cache()
    fresh_det = DetectionService()
    reloaded_dets = fresh_det.list_detections(limit=500)
    reloaded_summary = fresh_det.summary()

    assert reloaded_dets == expected_dets
    assert reloaded_summary == expected_summary
    assert reloaded_dets["items"][0]["timestamp"].tzinfo == timezone.utc

    pri_svc = PriorityService()
    pri_svc.ensure_persisted()
    expected_pri = pri_svc.list_priorities(limit=500)
    expected_detail = pri_svc.get_priority("PL-001")

    pri_svc.reset_cache()
    fresh_pri = PriorityService()
    assert fresh_pri.list_priorities(limit=500) == expected_pri
    assert fresh_pri.get_priority("PL-001") == expected_detail


def test_persisted_results_match_fresh_computation_exactly():
    fresh_det = DetectionService()
    fresh_det.ensure_persisted()
    persisted_list = fresh_det.list_detections(limit=500)
    computed_dets, computed_issues = fresh_det._compute()
    assert persisted_list["total"] == len(computed_dets)
    assert [d["detection_id"] for d in persisted_list["items"]] == [
        d["detection_id"] for d in computed_dets
    ]
    assert len(fresh_det._issues) == len(computed_issues)

    fresh_pri = PriorityService()
    fresh_pri.ensure_persisted()
    assert fresh_pri.get_priority("PL-001")["priority_score"] is not None


def test_recompute_prevents_duplicates():
    det_svc = DetectionService()
    first = det_svc.recompute()
    second = det_svc.recompute()
    assert first == second

    with db.session() as session:
        det_count = session.exec(select(func.count()).select_from(DetectionRow)).one()
        iss_count = session.exec(select(func.count()).select_from(DataQualityIssueRow)).one()
        assert det_count == first["detections"]
        assert iss_count == first["data_quality_issues"]

    pri_svc = PriorityService()
    p_first = pri_svc.recompute()
    p_second = pri_svc.recompute()
    assert p_first == p_second

    with db.session() as session:
        pri_count = session.exec(select(func.count()).select_from(AssetPriorityRow)).one()
        assert pri_count == 29


def test_api_and_analytics_regression_with_persisted_phase9():
    from tests.conftest import make_auth_headers

    with TestClient(create_app()) as client:
        client.headers.update(make_auth_headers("operator"))
        d = client.get("/api/v1/detections")
        assert d.status_code == 200
        assert d.json()["total"] > 0

        ds = client.get("/api/v1/detections/summary")
        assert ds.status_code == 200
        assert ds.json()["total_detections"] == d.json()["total"]

        p = client.get("/api/v1/priorities")
        assert p.status_code == 200
        assert p.json()["total"] == 29

        ps = client.get("/api/v1/priorities/summary")
        assert ps.status_code == 200
        assert ps.json()["total_prioritized_assets"] == 29

        ov = client.get("/api/v1/analytics/overview")
        assert ov.status_code == 200
        assert ov.json()["anomalies"]["total"] == d.json()["total"]
        assert ov.json()["priorities"]["total_assets"] == 29

        ins = client.get("/api/v1/analytics/insights")
        assert ins.status_code == 200
        assert ins.json()["count"] > 0


def test_detection_and_priority_error_handling():
    det_svc = DetectionService()
    with pytest.raises(NotFoundError):
        det_svc.get_detection("DT-SN-FL-999-0001")
    with pytest.raises(InvalidQueryError):
        det_svc.list_detections(severity="extreme")

    pri_svc = PriorityService()
    with pytest.raises(NotFoundError):
        pri_svc.get_priority("PL-999")
    with pytest.raises(InvalidQueryError):
        pri_svc.list_priorities(min_score=80, max_score=20)


def test_lifespan_populates_fresh_db_even_with_warm_singleton_caches(tmp_path):
    # Warm the singleton caches against the current test DB.
    detection_service.ensure_persisted()
    priority_service.ensure_persisted()

    prev_url = db.url
    fresh_file = tmp_path / "fresh_phase9.db"
    db.configure(f"sqlite:///{fresh_file.as_posix()}")
    try:
        from tests.conftest import make_auth_headers

        with TestClient(create_app()) as client:
            client.headers.update(make_auth_headers("operator"))
            assert client.get("/api/v1/detections").status_code == 200
            assert client.get("/api/v1/priorities").status_code == 200
            with db.session() as session:
                assert session.exec(select(func.count()).select_from(DetectionRow)).one() > 0
                assert session.exec(select(func.count()).select_from(DataQualityIssueRow)).one() > 0
                assert session.exec(select(func.count()).select_from(AssetPriorityRow)).one() == 29
    finally:
        db.configure(prev_url)
        detection_service.reset_cache()
        priority_service.reset_cache()
