"""Sensor and reading query service (SIMULATED data). Routers call this; no logic lives in routes."""

from datetime import datetime, timedelta, timezone
from functools import lru_cache

from app.core.errors import InvalidQueryError, NotFoundError
from app.services.network import NetworkService, network_service
from app.services.sensor_generator import MockSensorData, build_sensor_data

DEFAULT_LIMIT = 100
MAX_LIMIT = 500
MAX_RANGE = timedelta(days=31)


def to_utc(value: datetime) -> datetime:
    """Normalise a datetime to UTC. Naive datetimes are interpreted as UTC."""
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


class SensorService:
    def __init__(self, data: MockSensorData | None = None, network: NetworkService | None = None) -> None:
        self._data = data or build_sensor_data()
        self._network = network or network_service

    @property
    def data(self) -> MockSensorData:
        """Shared simulated sensor dataset (read-only use by other services)."""
        return self._data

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
        if sensor_id is not None and sensor_id not in self._data.sensors:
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
        return [
            dict(s)
            for s in self._data.sensors.values()
            if (zone_id is None or s["zone_id"] == zone_id)
            and (sensor_type is None or s["sensor_type"] == sensor_type)
            and (asset_id is None or s["asset_id"] == asset_id)
        ]

    def get_sensor(self, sensor_id: str) -> dict:
        self._check_sensor(sensor_id)
        return dict(self._data.sensors[sensor_id])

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
        sensor_ids = sorted(
            sid for sid, s in self._data.sensors.items()
            if s["zone_id"] == zone_id and (sensor_type is None or s["sensor_type"] == sensor_type)
        )
        items = [dict(self._data.readings[sid][-1]) for sid in sensor_ids]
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
