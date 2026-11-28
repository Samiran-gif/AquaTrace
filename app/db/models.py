"""SQLModel table definitions (SIMULATED data).

Design notes:
- Primary keys keep the existing public ID formats (ZN-01, ND-001, PL-001, SN-PR-001, ...).
- Enum-like fields are stored as strings using the existing values, validated by the services
  and schemas. A CHECK constraint is added where the value set is fixed.
- Geometry, metadata and installation details are JSON columns (SQLite JSON1), which keeps the
  shape the API already returns and avoids premature normalisation.
- Timestamps are timezone-aware UTC. SQLite does not store tzinfo, so values are stored as UTC
  naive datetimes and re-attached as UTC when read (see app/db/codec.py).
- Detections, data-quality issues and priority scores are NOT stored. They are deterministic
  functions of the stored readings and network and are recomputed by their services.
"""

from datetime import datetime
from typing import Optional

from pydantic import NaiveDatetime
from sqlalchemy import CheckConstraint, Column, Index
from sqlalchemy.types import JSON
from sqlmodel import Field, Relationship, SQLModel


class ZoneRow(SQLModel, table=True):
    __tablename__ = "zones"

    id: str = Field(primary_key=True, max_length=16)
    name: str
    description: str
    status: str = Field(index=True)
    boundary: dict = Field(sa_column=Column(JSON, nullable=False))
    node_count: int
    pipeline_count: int
    total_length_m: float
    metadata_json: dict = Field(sa_column=Column("metadata", JSON, nullable=False))

    __table_args__ = (
        CheckConstraint("status IN ('operational','maintenance','degraded','offline')", name="ck_zones_status"),
    )

    nodes: list["NodeRow"] = Relationship(back_populates="zone")
    pipelines: list["PipelineRow"] = Relationship(back_populates="zone")
    sensors: list["SensorRow"] = Relationship(back_populates="zone")


class NodeRow(SQLModel, table=True):
    __tablename__ = "nodes"

    id: str = Field(primary_key=True, max_length=16)
    zone_id: str = Field(foreign_key="zones.id", index=True)
    node_type: str
    coordinates: list = Field(sa_column=Column(JSON, nullable=False))
    elevation_m: float
    status: str = Field(index=True)
    metadata_json: dict = Field(sa_column=Column("metadata", JSON, nullable=False))

    __table_args__ = (
        CheckConstraint("status IN ('operational','maintenance','degraded','offline')", name="ck_nodes_status"),
    )

    zone: Optional[ZoneRow] = Relationship(back_populates="nodes")


class PipelineRow(SQLModel, table=True):
    __tablename__ = "pipelines"

    id: str = Field(primary_key=True, max_length=16)
    zone_id: str = Field(foreign_key="zones.id", index=True)
    from_node_id: str = Field(foreign_key="nodes.id", index=True)
    to_node_id: str = Field(foreign_key="nodes.id", index=True)
    material: str
    diameter_mm: int
    installation_year: int
    length_m: float
    status: str = Field(index=True)
    geometry: dict = Field(sa_column=Column(JSON, nullable=False))
    metadata_json: dict = Field(sa_column=Column("metadata", JSON, nullable=False))

    __table_args__ = (
        CheckConstraint("status IN ('operational','maintenance','degraded','offline')", name="ck_pipelines_status"),
        CheckConstraint("from_node_id <> to_node_id", name="ck_pipelines_no_self_loop"),
    )

    zone: Optional[ZoneRow] = Relationship(back_populates="pipelines")


class SensorRow(SQLModel, table=True):
    __tablename__ = "sensors"

    id: str = Field(primary_key=True, max_length=24)
    sensor_type: str
    asset_id: str = Field(index=True)  # node or pipeline; resolved by the service (polymorphic)
    asset_type: str
    zone_id: str = Field(foreign_key="zones.id", index=True)
    unit: str
    status: str = Field(index=True)
    installation: dict = Field(sa_column=Column(JSON, nullable=False))
    metadata_json: dict = Field(sa_column=Column("metadata", JSON, nullable=False))

    __table_args__ = (
        CheckConstraint("sensor_type IN ('flow','pressure')", name="ck_sensors_type"),
        CheckConstraint("asset_type IN ('node','pipeline')", name="ck_sensors_asset_type"),
        CheckConstraint("status IN ('operational','maintenance','degraded','offline')", name="ck_sensors_status"),
    )

    zone: Optional[ZoneRow] = Relationship(back_populates="sensors")
    readings: list["ReadingRow"] = Relationship(back_populates="sensor")


class ReadingRow(SQLModel, table=True):
    __tablename__ = "readings"

    id: str = Field(primary_key=True, max_length=40)
    sensor_id: str = Field(foreign_key="sensors.id", index=True)
    timestamp: NaiveDatetime = Field(index=True)
    value: float | None = None
    quality: str = Field(index=True)
    unit: str
    data_source: str = "simulated"

    __table_args__ = (
        CheckConstraint("quality IN ('good','suspect','bad','missing')", name="ck_readings_quality"),
        # One reading per sensor per timestamp. Also the natural lookup key.
        Index("ux_readings_sensor_timestamp", "sensor_id", "timestamp", unique=True),
    )

    sensor: Optional[SensorRow] = Relationship(back_populates="readings")


class InspectionRow(SQLModel, table=True):
    __tablename__ = "inspections"

    id: str = Field(primary_key=True, max_length=16)
    asset_id: str = Field(index=True)
    asset_type: str
    zone_id: str = Field(foreign_key="zones.id", index=True)
    related_detection_ids: list = Field(sa_column=Column(JSON, nullable=False))
    priority_score: float | None = None
    priority_category: str | None = None
    priority_snapshot_at: NaiveDatetime | None = None
    title: str
    description: str
    recommended_action: str
    status: str = Field(index=True)
    created_at: NaiveDatetime
    updated_at: NaiveDatetime
    assigned_to: str | None = None
    completed_at: NaiveDatetime | None = None
    origin: str
    data_source: str = "simulated"

    __table_args__ = (
        CheckConstraint("status IN ('open','assigned','in_progress','completed','cancelled')",
                        name="ck_inspections_status"),
        CheckConstraint("asset_type IN ('node','pipeline')", name="ck_inspections_asset_type"),
    )

    notes: list["InspectionNoteRow"] = Relationship(
        back_populates="inspection",
        sa_relationship_kwargs={"cascade": "all, delete-orphan", "order_by": "InspectionNoteRow.id"},
    )


class InspectionNoteRow(SQLModel, table=True):
    __tablename__ = "inspection_notes"

    id: int | None = Field(default=None, primary_key=True)
    inspection_id: str = Field(foreign_key="inspections.id", index=True, ondelete="CASCADE")
    timestamp: NaiveDatetime
    text: str

    inspection: Optional[InspectionRow] = Relationship(back_populates="notes")


class ItemRow(SQLModel, table=True):
    """Phase 1 items CRUD. Kept for backward compatibility."""

    __tablename__ = "items"

    id: int | None = Field(default=None, primary_key=True)
    name: str = Field(max_length=100)
    description: str | None = Field(default=None, max_length=500)
    created_at: NaiveDatetime
    updated_at: NaiveDatetime


class DetectionRow(SQLModel, table=True):
    """Persisted sensor-level anomaly detections (SIMULATED data)."""

    __tablename__ = "detections"

    id: str = Field(primary_key=True, max_length=32)
    sensor_id: str = Field(foreign_key="sensors.id", index=True)
    asset_id: str = Field(index=True)
    zone_id: str = Field(foreign_key="zones.id", index=True)
    scope: str = "sensor"
    timestamp: NaiveDatetime = Field(index=True)
    anomaly_type: str = Field(index=True)
    severity: str = Field(index=True)
    method: str = Field(index=True)
    score: float
    observed_value: float
    unit: str
    baseline: dict = Field(sa_column=Column(JSON, nullable=False))
    explanation: str
    data_quality: str
    data_source: str = "simulated"
    needs_inspection: bool = Field(index=True)
    persistent: bool = Field(index=True)
    run_length: int
    run_start: NaiveDatetime | None = None
    run_end: NaiveDatetime | None = None
    engine_version: str
    config_fingerprint: str = Field(index=True)

    __table_args__ = (
        CheckConstraint("severity IN ('low','medium','high')", name="ck_detections_severity"),
        CheckConstraint("method IN ('rule','robust_z')", name="ck_detections_method"),
    )

    sensor: Optional[SensorRow] = Relationship()


class DataQualityIssueRow(SQLModel, table=True):
    """Persisted reading data-quality issues excluded from or flagged in detection."""

    __tablename__ = "data_quality_issues"

    id: str = Field(primary_key=True, max_length=32)
    sensor_id: str = Field(foreign_key="sensors.id", index=True)
    asset_id: str = Field(index=True)
    zone_id: str = Field(foreign_key="zones.id", index=True)
    timestamp: NaiveDatetime = Field(index=True)
    quality: str
    issue: str
    excluded_from_evidence: bool
    data_source: str = "simulated"
    config_fingerprint: str = Field(index=True)

    sensor: Optional[SensorRow] = Relationship()


class AssetPriorityRow(SQLModel, table=True):
    """Persisted asset triage priority scores and evidence summaries (SIMULATED data)."""

    __tablename__ = "asset_priorities"

    asset_id: str = Field(primary_key=True, max_length=16)
    asset_type: str = Field(index=True)
    zone_id: str = Field(foreign_key="zones.id", index=True)
    asset_status: str
    priority_score: float | None = Field(default=None, index=True)
    priority_category: str = Field(index=True)
    contributing_detection_count: int
    contributing_detection_ids: list = Field(sa_column=Column(JSON, nullable=False))
    distinct_evidence_count: int
    evidence_summary: str
    data_quality_summary: dict = Field(sa_column=Column(JSON, nullable=False))
    recommended_action: str
    evidence_strength: str = Field(index=True)
    is_inspection_candidate: bool = Field(index=True)
    sensor_ids: list = Field(sa_column=Column(JSON, nullable=False))
    scoring_factors: list = Field(sa_column=Column(JSON, nullable=False))
    score_calculation: str
    evidence_references: list = Field(sa_column=Column(JSON, nullable=False))
    neighbour_context: list = Field(sa_column=Column(JSON, nullable=False))
    usable_readings: int
    total_readings: int
    engine_version: str
    detection_config_fingerprint: str = Field(index=True)
    priority_config_fingerprint: str = Field(index=True)
    computed_at: NaiveDatetime
    data_source: str = "simulated"

    __table_args__ = (
        CheckConstraint("asset_type IN ('node','pipeline')", name="ck_priorities_asset_type"),
        CheckConstraint(
            "priority_category IN ('critical','high','moderate','low','insufficient_evidence')",
            name="ck_priorities_category",
        ),
        CheckConstraint(
            "evidence_strength IN ('insufficient','low','moderate','full')",
            name="ck_priorities_evidence",
        ),
    )


class UserRow(SQLModel, table=True):
    """Persisted user account for AquaTrace authentication and RBAC."""

    __tablename__ = "users"

    id: str = Field(primary_key=True, max_length=24)
    username: str = Field(unique=True, index=True, max_length=64)
    email: str = Field(unique=True, index=True, max_length=255)
    password_hash: str
    role: str = Field(index=True)
    is_active: bool = Field(default=True, index=True)
    created_at: NaiveDatetime
    updated_at: NaiveDatetime

    __table_args__ = (
        CheckConstraint("role IN ('admin','operator','viewer')", name="ck_users_role"),
    )

    sessions: list["AuthSessionRow"] = Relationship(
        back_populates="user",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )


class AlertRow(SQLModel, table=True):
    """Persisted operational alert derived from a high/medium-severity detection (SIMULATED data)."""

    __tablename__ = "alerts"

    id: str = Field(primary_key=True, max_length=32)
    detection_id: str = Field(unique=True, index=True, max_length=40)
    asset_id: str = Field(index=True, max_length=16)
    asset_type: str
    zone_id: str = Field(foreign_key="zones.id", index=True)
    sensor_id: str = Field(foreign_key="sensors.id", index=True)
    anomaly_type: str
    severity: str = Field(index=True)
    status: str = Field(index=True, default="open")
    title: str
    summary: str
    observed_value: float
    unit: str
    detected_at: NaiveDatetime = Field(index=True)
    created_at: NaiveDatetime
    updated_at: NaiveDatetime
    acknowledged_by: str | None = None
    acknowledged_at: NaiveDatetime | None = None
    resolved_by: str | None = None
    resolved_at: NaiveDatetime | None = None
    notes: str | None = None
    related_inspection_id: str | None = None
    data_source: str = "simulated"

    __table_args__ = (
        CheckConstraint("severity IN ('low','medium','high')", name="ck_alerts_severity"),
        CheckConstraint(
            "status IN ('open','acknowledged','escalated','resolved','dismissed')",
            name="ck_alerts_status",
        ),
    )


class AuthSessionRow(SQLModel, table=True):
    """Persisted opaque bearer session (stores SHA-256 hash of token only)."""

    __tablename__ = "auth_sessions"

    id: str = Field(primary_key=True, max_length=32)
    user_id: str = Field(foreign_key="users.id", index=True, ondelete="CASCADE")
    token_hash: str = Field(unique=True, index=True, max_length=64)
    created_at: NaiveDatetime
    expires_at: NaiveDatetime = Field(index=True)
    revoked_at: NaiveDatetime | None = None

    user: Optional[UserRow] = Relationship(back_populates="sessions")
