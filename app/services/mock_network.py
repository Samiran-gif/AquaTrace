"""SIMULATED mock dataset for the AquaTrace prototype.

Everything here is fictional. The network sits on an abstract 3 x 4 grid near
longitude 0 / latitude 0 (open ocean, not a real service area). It does not represent
any real city, utility or water infrastructure. Replace with database-backed data later.

Layout:
- 3 zones (columns of the grid), each a rectangle around its node column.
- 12 nodes (4 per zone), ids ND-001..ND-012.
- 17 pipelines connecting grid neighbours, ids PL-001..PL-017. A pipeline's zone is the zone
  of its from-node, so pipelines that cross a zone boundary belong to the upstream zone.
"""

from dataclasses import dataclass

from app.core.geo import polyline_length_m

DATA_SOURCE = "simulated"
DISCLAIMER = (
    "SIMULATED DATA: fictional water distribution network for prototype demonstration only. "
    "It does not represent any real city, utility or infrastructure."
)

GRID_COLS = 3
GRID_ROWS = 4
GRID_STEP_DEG = 0.005
ZONE_MARGIN_DEG = 0.002

# grid column index -> zone id
ZONE_COLUMNS = {0: "ZN-01", 1: "ZN-02", 2: "ZN-03"}

ZONE_INFO = {
    "ZN-01": ("Alpha Sector", "Simulated older sector with cast iron and steel mains.", "operational"),
    "ZN-02": ("Bravo Sector", "Simulated central sector with a pump station; one segment under maintenance.", "degraded"),
    "ZN-03": ("Charlie Sector", "Simulated newer sector with PVC and HDPE mains and an elevated tank.", "operational"),
}

# (col, row) -> (node_type, status)
NODE_LAYOUT = {
    (0, 0): ("source", "operational"),
    (0, 1): ("junction", "operational"),
    (0, 2): ("valve", "operational"),
    (0, 3): ("junction", "operational"),
    (1, 0): ("junction", "operational"),
    (1, 1): ("pump_station", "operational"),
    (1, 2): ("junction", "operational"),
    (1, 3): ("junction", "maintenance"),
    (2, 0): ("junction", "operational"),
    (2, 1): ("tank", "operational"),
    (2, 2): ("junction", "operational"),
    (2, 3): ("junction", "degraded"),
}

PIPE_STATUS_OVERRIDES = {
    "PL-006": "degraded",
    "PL-013": "maintenance",
}

# zone -> (material options, base installation year)
ZONE_PIPE_PROFILE = {
    "ZN-01": (["cast_iron", "steel"], 1978),
    "ZN-02": (["ductile_iron", "pvc"], 1996),
    "ZN-03": (["pvc", "hdpe"], 2012),
}


@dataclass(frozen=True)
class MockNetwork:
    zones: dict[str, dict]
    nodes: dict[str, dict]
    pipelines: dict[str, dict]


def _node_id(col: int, row: int) -> str:
    return f"ND-{col * GRID_ROWS + row + 1:03d}"


def _build_nodes() -> dict[str, dict]:
    nodes = {}
    for (col, row), (node_type, status) in NODE_LAYOUT.items():
        node_id = _node_id(col, row)
        nodes[node_id] = {
            "id": node_id,
            "zone_id": ZONE_COLUMNS[col],
            "node_type": node_type,
            "coordinates": [round(col * GRID_STEP_DEG, 6), round(row * GRID_STEP_DEG, 6)],
            "elevation_m": round(40.0 + row * 3.0 + col * 5.0, 1),
            "status": status,
            "metadata": {"data_source": DATA_SOURCE, "notes": None},
        }
    return dict(sorted(nodes.items()))


def _build_pipelines(nodes: dict[str, dict]) -> dict[str, dict]:
    edges: list[tuple[tuple[int, int], tuple[int, int]]] = []
    for row in range(GRID_ROWS):
        for col in range(GRID_COLS - 1):
            edges.append(((col, row), (col + 1, row)))  # horizontal
    for col in range(GRID_COLS):
        for row in range(GRID_ROWS - 1):
            edges.append(((col, row), (col, row + 1)))  # vertical

    pipelines = {}
    for index, ((c1, r1), (c2, r2)) in enumerate(edges, start=1):
        pipe_id = f"PL-{index:03d}"
        from_id, to_id = _node_id(c1, r1), _node_id(c2, r2)
        zone_id = ZONE_COLUMNS[c1]
        horizontal = r1 == r2

        materials, base_year = ZONE_PIPE_PROFILE[zone_id]
        if horizontal and r1 == 0:
            diameter = 300  # trunk main along the source row
        elif horizontal:
            diameter = 200
        else:
            diameter = 150

        coords = [nodes[from_id]["coordinates"], nodes[to_id]["coordinates"]]
        pipelines[pipe_id] = {
            "id": pipe_id,
            "zone_id": zone_id,
            "from_node_id": from_id,
            "to_node_id": to_id,
            "material": materials[index % len(materials)],
            "diameter_mm": diameter,
            "installation_year": base_year + (index % 4) * 3,
            "length_m": round(polyline_length_m(coords), 1),
            "status": PIPE_STATUS_OVERRIDES.get(pipe_id, "operational"),
            "geometry": {"type": "LineString", "coordinates": coords},
            "metadata": {"data_source": DATA_SOURCE, "notes": None},
        }
    return pipelines


def _build_zones(nodes: dict[str, dict], pipelines: dict[str, dict]) -> dict[str, dict]:
    zones = {}
    lat_min = -ZONE_MARGIN_DEG
    lat_max = (GRID_ROWS - 1) * GRID_STEP_DEG + ZONE_MARGIN_DEG
    for col, zone_id in ZONE_COLUMNS.items():
        name, description, status = ZONE_INFO[zone_id]
        lon_min = round(col * GRID_STEP_DEG - ZONE_MARGIN_DEG, 6)
        lon_max = round(col * GRID_STEP_DEG + ZONE_MARGIN_DEG, 6)
        ring = [
            [lon_min, round(lat_min, 6)],
            [lon_max, round(lat_min, 6)],
            [lon_max, round(lat_max, 6)],
            [lon_min, round(lat_max, 6)],
            [lon_min, round(lat_min, 6)],
        ]
        zone_nodes = [n for n in nodes.values() if n["zone_id"] == zone_id]
        zone_pipes = [p for p in pipelines.values() if p["zone_id"] == zone_id]
        zones[zone_id] = {
            "id": zone_id,
            "name": name,
            "description": description,
            "status": status,
            "boundary": {"type": "Polygon", "coordinates": [ring]},
            "node_count": len(zone_nodes),
            "pipeline_count": len(zone_pipes),
            "total_length_m": round(sum(p["length_m"] for p in zone_pipes), 1),
            "metadata": {"data_source": DATA_SOURCE, "notes": None},
        }
    return zones


def build_mock_network() -> MockNetwork:
    nodes = _build_nodes()
    pipelines = _build_pipelines(nodes)
    zones = _build_zones(nodes, pipelines)
    return MockNetwork(zones=zones, nodes=nodes, pipelines=pipelines)
