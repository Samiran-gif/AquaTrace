"""Idempotent seeding of the SIMULATED network, sensors and readings.

Source of truth is the existing generators (mock_network.py, sensor_generator.py). They are
not modified. Seeding:
- runs only when the network tables are empty (zones table has no rows);
- inserts everything in ONE transaction, so a failure leaves the database unchanged;
- never updates or deletes existing rows, so user data (inspections) is never touched.
"""

from sqlalchemy import func
from sqlmodel import Session, select

from app.db.models import NodeRow, PipelineRow, ReadingRow, SensorRow, ZoneRow
from app.db.codec import to_db_utc
from app.services.mock_network import build_mock_network
from app.services.sensor_generator import build_sensor_data

SEED_MARKER = "network"


def network_is_seeded(session: Session) -> bool:
    return session.exec(select(func.count()).select_from(ZoneRow)).one() > 0


def seed_network(session: Session) -> dict[str, int]:
    """Insert the simulated network and sensors if absent. Returns counts inserted (0s if skipped)."""
    if network_is_seeded(session):
        return {"zones": 0, "nodes": 0, "pipelines": 0, "sensors": 0, "readings": 0, "skipped": 1}

    net = build_mock_network()
    data = build_sensor_data(net)

    counts = {"zones": 0, "nodes": 0, "pipelines": 0, "sensors": 0, "readings": 0, "skipped": 0}
    try:
        for z in net.zones.values():
            session.add(ZoneRow(
                id=z["id"], name=z["name"], description=z["description"], status=z["status"],
                boundary=z["boundary"], node_count=z["node_count"], pipeline_count=z["pipeline_count"],
                total_length_m=z["total_length_m"], metadata_json=z["metadata"],
            ))
            counts["zones"] += 1
        session.flush()

        for n in net.nodes.values():
            session.add(NodeRow(
                id=n["id"], zone_id=n["zone_id"], node_type=n["node_type"], coordinates=n["coordinates"],
                elevation_m=n["elevation_m"], status=n["status"], metadata_json=n["metadata"],
            ))
            counts["nodes"] += 1
        session.flush()

        for p in net.pipelines.values():
            session.add(PipelineRow(
                id=p["id"], zone_id=p["zone_id"], from_node_id=p["from_node_id"], to_node_id=p["to_node_id"],
                material=p["material"], diameter_mm=p["diameter_mm"], installation_year=p["installation_year"],
                length_m=p["length_m"], status=p["status"], geometry=p["geometry"], metadata_json=p["metadata"],
            ))
            counts["pipelines"] += 1
        session.flush()

        for s in data.sensors.values():
            inst = dict(s["installation"])
            inst["installed_on"] = inst["installed_on"].isoformat()
            inst["calibration_due"] = inst["calibration_due"].isoformat()
            session.add(SensorRow(
                id=s["sensor_id"], sensor_type=s["sensor_type"], asset_id=s["asset_id"],
                asset_type=s["asset_type"], zone_id=s["zone_id"], unit=s["unit"], status=s["status"],
                installation=inst, metadata_json=s["metadata"],
            ))
            counts["sensors"] += 1
        session.flush()

        for sensor_id, rows in data.readings.items():
            for r in rows:
                session.add(ReadingRow(
                    id=r["reading_id"], sensor_id=sensor_id, timestamp=to_db_utc(r["timestamp"]),
                    value=r["value"], quality=r["quality"], unit=r["unit"], data_source=r["data_source"],
                ))
                counts["readings"] += 1
        session.commit()
    except Exception:
        session.rollback()
        raise
    return counts
