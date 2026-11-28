"""Sensor and reading query service (SIMULATED data). Routers call this; no logic lives in routes."""

from copy import deepcopy
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache

from sqlalchemy import func
from sqlmodel import select

from app.core.errors import InvalidQueryError, NotFoundError
from app.db.codec import from_db_utc, to_db_utc
from app.db.database import db
from app.db.models import ReadingRow, SensorRow
from app.services.network import NetworkService, network_service
from app.services.sensor_generator import MockSensorData

DEFAULT_LIMIT = 100
MAX_LIMIT = 500
MAX_RANGE = timedelta(days=31)


def to_utc(value: datetime) -> datetime:
    """Normalise a datetime to UTC. Naive datetimes are interpreted as UTC."""
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _sensor_dict(row: SensorRow) -> dict:
    inst = deepcopy(row.installation)
    for key in ("installed_on", "calibration_due"):
        if isinstance(inst.get(key), str):
            inst[key] = date.fromisoformat(inst[key])
    return {
        "sensor_id": row.id,
        "sensor_type": row.sensor_type,
        "asset_id": row.asset_id,
        "asset_type": row.asset_type,
        "zone_id": row.zone_id,
        "unit": row.unit,
        "status": row.status,
        "installation": inst,
        "metadata": deepcopy(row.metadata_json),
    }


def _reading_dict(row: ReadingRow, sensor: SensorRow) -> dict:
    return {
        "reading_id": row.id,
        "sensor_id": row.sensor_id,
        "asset_id": sensor.asset_id,
        "zone_id": sensor.zone_id,
        "timestamp": from_db_utc(row.timestamp),
        "value": row.value,
        "unit": row.unit,
        "quality": row.quality,
        "data_source": row.data_source,
    }


class SensorService:
    def __init__(self, data: MockSensorData | None = None, network: NetworkService | None = None) -> None:
        self._data = data
        self._network = network or network_service

    @property
    def data(self) -> MockSensorData:
        """Shared simulated sensor dataset (read-only use by other services)."""
        if self._data is not None:
            return self._data
        with db.session() as session:
            sensor_rows = session.exec(select(SensorRow).order_by(SensorRow.id)).all()
            sensors_by_id = {s.id: s for s in sensor_rows}
            sensors = {s.id: _sensor_dict(s) for s in sensor_rows}
            readings: dict[str, list[dict]] = {sid: [] for sid in sensors}
            reading_rows = session.exec(
                select(ReadingRow).order_by(ReadingRow.sensor_id, ReadingRow.timestamp)
            ).all()
            for r in reading_rows:
                readings[r.sensor_id].append(_reading_dict(r, sensors_by_id[r.sensor_id]))
            return MockSensorData(sensors=sensors, readings=readings)

    # ---- validation helpers ----------------------------------------------------
    def _check_zone(self, zone_id: str | None) -> None:
        if zone_id is not None:
            self._network.get_zone(zone_id)  # raises NotFoundError

    def _check_asset(self, asset_id: str | None) -> None:
        if asset_id is None:
            return
        known = {n["id"] for n in self._network.list_nodes()} | {
            p["id"] for p in self._network.list_pipelines()
        }
        if asset_id not in known:
            raise NotFoundError(f"Asset {asset_id} not found")

    def _check_sensor(self, sensor_id: str | None) -> None:
        if sensor_id is None:
            return
        if self._data is not None:
            if sensor_id not in self._data.sensors:
                raise NotFoundError(f"Sensor {sensor_id} not found")
            return
        with db.session() as session:
            if session.get(SensorRow, sensor_id) is None:
                raise NotFoundError(f"Sensor {sensor_id} not found")

    @staticmethod
    def _check_time_range(start: datetime | None, end: datetime | None) -> tuple[datetime | None, datetime | None]:
        start = to_utc(start) if start else None
        end = to_utc(end) if end else None
        if start and end:
            if start > end:
                raise InvalidQueryError("start_time must be earlier than or equal to end_time")
            if end - start > MAX_RANGE:
                raise InvalidQueryError(f"Time range must not exceed {MAX_RANGE.days} days")
        return start, end

    @staticmethod
    def _check_paging(limit: int, offset: int) -> None:
        if not 1 <= limit <= MAX_LIMIT:
            raise InvalidQueryError(f"limit must be between 1 and {MAX_LIMIT}", details={"limit": limit})
        if offset < 0:
            raise InvalidQueryError("offset must be 0 or greater", details={"offset": offset})

    # ---- sensors -----------------------------------------------------------------
    def list_sensors(
        self,
        zone_id: str | None = None,
        sensor_type: str | None = None,
        asset_id: str | None = None,
    ) -> list[dict]:
        self._check_zone(zone_id)
        self._check_asset(asset_id)
        if self._data is not None:
            return [
                dict(s)
                for s in self._data.sensors.values()
                if (zone_id is None or s["zone_id"] == zone_id)
                and (sensor_type is None or s["sensor_type"] == sensor_type)
                and (asset_id is None or s["asset_id"] == asset_id)
            ]
        with db.session() as session:
            stmt = select(SensorRow).order_by(SensorRow.id)
            if zone_id is not None:
                stmt = stmt.where(SensorRow.zone_id == zone_id)
            if sensor_type is not None:
                stmt = stmt.where(SensorRow.sensor_type == sensor_type)
            if asset_id is not None:
                stmt = stmt.where(SensorRow.asset_id == asset_id)
            return [_sensor_dict(s) for s in session.exec(stmt).all()]

    def get_sensor(self, sensor_id: str) -> dict:
        if self._data is not None:
            self._check_sensor(sensor_id)
            return dict(self._data.sensors[sensor_id])
        with db.session() as session:
            row = session.get(SensorRow, sensor_id)
            if row is None:
                raise NotFoundError(f"Sensor {sensor_id} not found")
            return _sensor_dict(row)

    # ---- readings -----------------------------------------------------------------
    def _filtered_readings(
        self,
        *,
        sensor_ids: list[str] | None,
        zone_id: str | None,
        sensor_type: str | None,
        asset_id: str | None,
        start: datetime | None,
        end: datetime | None,
        quality: str | None,
    ) -> list[dict]:
        self._check_zone(zone_id)
        self._check_asset(asset_id)
        start, end = self._check_time_range(start, end)

        candidate_ids = sensor_ids if sensor_ids is not None else list(self._data.sensors)
        rows: list[dict] = []
        for sid in candidate_ids:
            sensor = self._data.sensors[sid]
            if zone_id and sensor["zone_id"] != zone_id:
                continue
            if sensor_type and sensor["sensor_type"] != sensor_type:
                continue
            if asset_id and sensor["asset_id"] != asset_id:
                continue
            for r in self._data.readings[sid]:
                if start and r["timestamp"] < start:
                    continue
                if end and r["timestamp"] > end:
                    continue
                if quality and r["quality"] != quality:
                    continue
                rows.append(r)
        return rows

    @staticmethod
    def _sort_and_page(rows: list[dict], sort: str, limit: int, offset: int) -> tuple[list[dict], int]:
        reverse = sort == "desc"
        rows.sort(key=lambda r: (r["timestamp"], r["sensor_id"]), reverse=reverse)
        total = len(rows)
        return [dict(r) for r in rows[offset: offset + limit]], total

    def query_readings(
        self,
        *,
        sensor_id: str | None = None,
        zone_id: str | None = None,
        sensor_type: str | None = None,
        asset_id: str | None = None,
        start: datetime | None = None,
        end: datetime | None = None,
        quality: str | None = None,
        sort: str = "asc",
        limit: int = DEFAULT_LIMIT,
        offset: int = 0,
    ) -> dict:
        self._check_sensor(sensor_id)
        self._check_paging(limit, offset)
        if self._data is not None:
            rows = self._filtered_readings(
                sensor_ids=[sensor_id] if sensor_id else None,
                zone_id=zone_id,
                sensor_type=sensor_type,
                asset_id=asset_id,
                start=start,
                end=end,
                quality=quality,
            )
            items, total = self._sort_and_page(rows, sort, limit, offset)
            return {"items": items, "count": len(items), "total": total, "limit": limit, "offset": offset,
                    "data_source": "simulated"}

        self._check_zone(zone_id)
        self._check_asset(asset_id)
        start, end = self._check_time_range(start, end)

        conditions = []
        if sensor_id is not None:
            conditions.append(ReadingRow.sensor_id == sensor_id)
        if zone_id is not None:
            conditions.append(SensorRow.zone_id == zone_id)
        if sensor_type is not None:
            conditions.append(SensorRow.sensor_type == sensor_type)
        if asset_id is not None:
            conditions.append(SensorRow.asset_id == asset_id)
        if start is not None:
            conditions.append(ReadingRow.timestamp >= to_db_utc(start))
        if end is not None:
            conditions.append(ReadingRow.timestamp <= to_db_utc(end))
        if quality is not None:
            conditions.append(ReadingRow.quality == quality)

        with db.session() as session:
            count_stmt = select(func.count()).select_from(ReadingRow).join(
                SensorRow, ReadingRow.sensor_id == SensorRow.id
            )
            data_stmt = select(ReadingRow, SensorRow).join(
                SensorRow, ReadingRow.sensor_id == SensorRow.id
            )
            for cond in conditions:
                count_stmt = count_stmt.where(cond)
                data_stmt = data_stmt.where(cond)

            total = session.exec(count_stmt).one()
            if sort == "desc":
                data_stmt = data_stmt.order_by(ReadingRow.timestamp.desc(), ReadingRow.sensor_id.desc())
            else:
                data_stmt = data_stmt.order_by(ReadingRow.timestamp.asc(), ReadingRow.sensor_id.asc())
            data_stmt = data_stmt.offset(offset).limit(limit)
            items = [_reading_dict(r, s) for r, s in session.exec(data_stmt).all()]

        return {"items": items, "count": len(items), "total": total, "limit": limit, "offset": offset,
                "data_source": "simulated"}

    def sensor_readings(
        self,
        sensor_id: str,
        *,
        start: datetime | None = None,
        end: datetime | None = None,
        quality: str | None = None,
        sort: str = "asc",
        limit: int = DEFAULT_LIMIT,
        offset: int = 0,
    ) -> dict:
        self._check_sensor(sensor_id)
        return self.query_readings(
            sensor_id=sensor_id, start=start, end=end, quality=quality,
            sort=sort, limit=limit, offset=offset,
        )

    def latest_for_zone(self, zone_id: str, sensor_type: str | None = None) -> dict:
        """Most recent reading (any quality) for each sensor in the zone."""
        self._check_zone(zone_id)
        if self._data is not None:
            sensor_ids = sorted(
                sid for sid, s in self._data.sensors.items()
                if s["zone_id"] == zone_id and (sensor_type is None or s["sensor_type"] == sensor_type)
            )
            items = [dict(self._data.readings[sid][-1]) for sid in sensor_ids]
        else:
            with db.session() as session:
                sensor_stmt = select(SensorRow).where(SensorRow.zone_id == zone_id).order_by(SensorRow.id)
                if sensor_type is not None:
                    sensor_stmt = sensor_stmt.where(SensorRow.sensor_type == sensor_type)
                sensors = {s.id: s for s in session.exec(sensor_stmt).all()}
                if not sensors:
                    items = []
                else:
                    latest_ts = (
                        select(ReadingRow.sensor_id, func.max(ReadingRow.timestamp).label("max_ts"))
                        .where(ReadingRow.sensor_id.in_(list(sensors)))
                        .group_by(ReadingRow.sensor_id)
                        .subquery()
                    )
                    rows = session.exec(
                        select(ReadingRow)
                        .join(
                            latest_ts,
                            (ReadingRow.sensor_id == latest_ts.c.sensor_id)
                            & (ReadingRow.timestamp == latest_ts.c.max_ts),
                        )
                        .order_by(ReadingRow.sensor_id)
                    ).all()
                    items = [_reading_dict(r, sensors[r.sensor_id]) for r in rows]

        as_of = max((r["timestamp"] for r in items), default=None)
        return {
            "zone_id": zone_id,
            "sensor_type": sensor_type,
            "as_of": as_of,
            "items": items,
            "count": len(items),
            "data_source": "simulated",
        }


@lru_cache(maxsize=1)
def get_sensor_service() -> SensorService:
    return SensorService()


sensor_service = get_sensor_service()
