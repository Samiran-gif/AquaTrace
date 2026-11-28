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
