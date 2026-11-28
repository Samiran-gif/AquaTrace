"""Network query service: filtering, lookups and map assembly. Routers call this; no logic lives in routes."""

from copy import deepcopy
from typing import Any, Iterator

from sqlmodel import select

from app.core.errors import NotFoundError
from app.db.database import db
from app.db.models import NodeRow, PipelineRow, ZoneRow
from app.services.mock_network import DISCLAIMER, MockNetwork


def _iter_positions(coords: Any) -> Iterator[list[float]]:
    if coords and isinstance(coords[0], (int, float)):
        yield coords
    else:
        for child in coords:
            yield from _iter_positions(child)


def _zone_dict(row: ZoneRow) -> dict:
    return {
        "id": row.id,
        "name": row.name,
        "description": row.description,
        "status": row.status,
        "boundary": deepcopy(row.boundary),
        "node_count": row.node_count,
        "pipeline_count": row.pipeline_count,
        "total_length_m": row.total_length_m,
        "metadata": deepcopy(row.metadata_json),
    }


def _node_dict(row: NodeRow) -> dict:
    return {
        "id": row.id,
        "zone_id": row.zone_id,
        "node_type": row.node_type,
        "coordinates": deepcopy(row.coordinates),
        "elevation_m": row.elevation_m,
        "status": row.status,
        "metadata": deepcopy(row.metadata_json),
    }


def _pipeline_dict(row: PipelineRow) -> dict:
    return {
        "id": row.id,
        "zone_id": row.zone_id,
        "from_node_id": row.from_node_id,
        "to_node_id": row.to_node_id,
        "material": row.material,
        "diameter_mm": row.diameter_mm,
        "installation_year": row.installation_year,
        "length_m": row.length_m,
        "status": row.status,
        "geometry": deepcopy(row.geometry),
        "metadata": deepcopy(row.metadata_json),
    }


class NetworkService:
    def __init__(self, network: MockNetwork | None = None) -> None:
        self._custom_net = network

    @property
    def _net(self) -> MockNetwork:
        if self._custom_net is not None:
            return self._custom_net
        return MockNetwork(
            zones={z["id"]: z for z in self.list_zones()},
            nodes={n["id"]: n for n in self.list_nodes()},
            pipelines={p["id"]: p for p in self.list_pipelines()},
        )

    # ---- zones ----------------------------------------------------------------
    def list_zones(self, status: str | None = None) -> list[dict]:
        if self._custom_net is not None:
            return [
                deepcopy(z)
                for z in self._custom_net.zones.values()
                if status is None or z["status"] == status
            ]
        with db.session() as session:
            stmt = select(ZoneRow).order_by(ZoneRow.id)
            if status is not None:
                stmt = stmt.where(ZoneRow.status == status)
            return [_zone_dict(z) for z in session.exec(stmt).all()]

    def get_zone(self, zone_id: str) -> dict:
        if self._custom_net is not None:
            return deepcopy(self._zone_or_404(zone_id))
        with db.session() as session:
            row = session.get(ZoneRow, zone_id)
            if row is None:
                raise NotFoundError(f"Zone {zone_id} not found")
            return _zone_dict(row)

    # ---- pipelines --------------------------------------------------------------
    def list_pipelines(
        self,
        zone_id: str | None = None,
        status: str | None = None,
        material: str | None = None,
    ) -> list[dict]:
        self._check_zone_filter(zone_id)
        if self._custom_net is not None:
            return [
                deepcopy(p)
                for p in self._custom_net.pipelines.values()
                if (zone_id is None or p["zone_id"] == zone_id)
                and (status is None or p["status"] == status)
                and (material is None or p["material"] == material)
            ]
        with db.session() as session:
            stmt = select(PipelineRow).order_by(PipelineRow.id)
            if zone_id is not None:
                stmt = stmt.where(PipelineRow.zone_id == zone_id)
            if status is not None:
                stmt = stmt.where(PipelineRow.status == status)
            if material is not None:
                stmt = stmt.where(PipelineRow.material == material)
            return [_pipeline_dict(p) for p in session.exec(stmt).all()]

    def get_pipeline(self, pipeline_id: str) -> dict:
        if self._custom_net is not None:
            if pipeline_id not in self._custom_net.pipelines:
                raise NotFoundError(f"Pipeline {pipeline_id} not found")
            return deepcopy(self._custom_net.pipelines[pipeline_id])
        with db.session() as session:
            row = session.get(PipelineRow, pipeline_id)
            if row is None:
                raise NotFoundError(f"Pipeline {pipeline_id} not found")
            return _pipeline_dict(row)

    # ---- nodes ------------------------------------------------------------------
    def list_nodes(
        self,
        zone_id: str | None = None,
        node_type: str | None = None,
        status: str | None = None,
    ) -> list[dict]:
        self._check_zone_filter(zone_id)
        if self._custom_net is not None:
            return [
                deepcopy(n)
                for n in self._custom_net.nodes.values()
                if (zone_id is None or n["zone_id"] == zone_id)
                and (node_type is None or n["node_type"] == node_type)
                and (status is None or n["status"] == status)
            ]
        with db.session() as session:
            stmt = select(NodeRow).order_by(NodeRow.id)
            if zone_id is not None:
                stmt = stmt.where(NodeRow.zone_id == zone_id)
            if node_type is not None:
                stmt = stmt.where(NodeRow.node_type == node_type)
            if status is not None:
                stmt = stmt.where(NodeRow.status == status)
            return [_node_dict(n) for n in session.exec(stmt).all()]

    def get_node(self, node_id: str) -> dict:
        if self._custom_net is not None:
            if node_id not in self._custom_net.nodes:
                raise NotFoundError(f"Node {node_id} not found")
            return deepcopy(self._custom_net.nodes[node_id])
        with db.session() as session:
            row = session.get(NodeRow, node_id)
            if row is None:
                raise NotFoundError(f"Node {node_id} not found")
            return _node_dict(row)

    # ---- map ----------------------------------------------------------------------
    def map_collection(self, zone_id: str | None = None, status: str | None = None) -> dict:
        """GeoJSON FeatureCollection with zones, pipelines and nodes. Each feature has properties.kind."""
        self._check_zone_filter(zone_id)
        features: list[dict] = []

        for z in self.list_zones(status=status):
            if zone_id and z["id"] != zone_id:
                continue
            features.append({
                "type": "Feature",
                "id": z["id"],
                "geometry": z["boundary"],
                "properties": {
                    "kind": "zone",
                    "zone_id": z["id"],
                    "name": z["name"],
                    "status": z["status"],
                    "node_count": z["node_count"],
                    "pipeline_count": z["pipeline_count"],
                    "total_length_m": z["total_length_m"],
                },
            })

        for p in self.list_pipelines(zone_id=zone_id, status=status):
            features.append({
                "type": "Feature",
                "id": p["id"],
                "geometry": p["geometry"],
                "properties": {
                    "kind": "pipeline",
                    "zone_id": p["zone_id"],
                    "from_node_id": p["from_node_id"],
                    "to_node_id": p["to_node_id"],
                    "material": p["material"],
                    "diameter_mm": p["diameter_mm"],
                    "installation_year": p["installation_year"],
                    "length_m": p["length_m"],
                    "status": p["status"],
                },
            })

        nodes = self.list_nodes(zone_id=zone_id, status=status)
        for n in nodes:
            features.append({
                "type": "Feature",
                "id": n["id"],
                "geometry": {"type": "Point", "coordinates": n["coordinates"]},
                "properties": {
                    "kind": "node",
                    "zone_id": n["zone_id"],
                    "node_type": n["node_type"],
                    "elevation_m": n["elevation_m"],
                    "status": n["status"],
                },
            })

        counts = {"zones": 0, "pipelines": 0, "nodes": 0}
        for f in features:
            counts[f["properties"]["kind"] + "s"] += 1

        return {
            "type": "FeatureCollection",
            "features": features,
            "bbox": self._bbox(features),
            "data_source": "simulated",
            "disclaimer": DISCLAIMER,
            "counts": counts,
        }

    # ---- helpers ------------------------------------------------------------------
    def _zone_or_404(self, zone_id: str) -> dict:
        if zone_id not in self._custom_net.zones:
            raise NotFoundError(f"Zone {zone_id} not found")
        return self._custom_net.zones[zone_id]

    def _check_zone_filter(self, zone_id: str | None) -> None:
        if zone_id is not None:
            if self._custom_net is not None:
                self._zone_or_404(zone_id)
            else:
                self.get_zone(zone_id)

    @staticmethod
    def _bbox(features: list[dict]) -> list[float] | None:
        positions = [pos for f in features for pos in _iter_positions(f["geometry"]["coordinates"])]
        if not positions:
            return None
        lons = [p[0] for p in positions]
        lats = [p[1] for p in positions]
        return [min(lons), min(lats), max(lons), max(lats)]


network_service = NetworkService()
