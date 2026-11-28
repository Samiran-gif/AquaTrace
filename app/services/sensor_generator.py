"""SIMULATED sensor and time-series generator for flow and pressure monitoring.

Everything produced here is fictional. Readings are generated, not measured, and do not
represent real network telemetry. The generator is deterministic: the same SEED and code
always yield identical output (per-sensor RNGs are seeded from the sensor ID).

Window: 3 days (2026-11-25T00:00Z to 2026-11-27T23:45Z) at 15-minute intervals = 288 readings per sensor.

Simulated scenarios included for later testing (NOT labelled in the API as anomalies):
- ABNORMAL_READINGS: a few out-of-pattern values with quality "good".
- Poor quality: sporadic "suspect" readings, a stuck "bad" run, and "missing" gaps (value null).
"""

import math
import random
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

from app.services.mock_network import DATA_SOURCE, MockNetwork, build_mock_network

SEED = 20261128
WINDOW_START = datetime(2026, 11, 25, tzinfo=timezone.utc)
INTERVAL = timedelta(minutes=15)
STEPS = 288  # 3 days

PRESSURE_UNIT = "kPa"
FLOW_UNIT = "L/s"

# One pressure sensor per network node (SN-PR-001 -> ND-001, ...).
PRESSURE_SENSOR_NODES = {f"SN-PR-{i:03d}": f"ND-{i:03d}" for i in range(1, 13)}

# Flow sensors on selected pipelines, two per zone.
FLOW_SENSOR_PIPES = {
    "SN-FL-001": "PL-001",  # ZN-01
    "SN-FL-002": "PL-002",  # ZN-02
    "SN-FL-003": "PL-008",  # ZN-02
    "SN-FL-004": "PL-010",  # ZN-01
    "SN-FL-005": "PL-015",  # ZN-03
    "SN-FL-006": "PL-017",  # ZN-03
}

# Per-zone daily profile: base pressure (kPa), base flow (L/s), demand-peak hour offset.
ZONE_PROFILES = {
    "ZN-01": {"pressure_kpa": 420.0, "flow_lps": 12.0, "peak_hour": 7.0},
    "ZN-02": {"pressure_kpa": 380.0, "flow_lps": 18.0, "peak_hour": 12.0},
    "ZN-03": {"pressure_kpa": 350.0, "flow_lps": 9.0, "peak_hour": 18.0},
}

SENSOR_STATUS_OVERRIDES = {
    "SN-PR-005": "degraded",
    "SN-FL-002": "maintenance",
    "SN-FL-004": "offline",
}

# Offline sensors report "missing" from this index onward.
OFFLINE_FROM_INDEX = 200

# (sensor_id, index) -> simulated abnormal value, quality stays "good".
ABNORMAL_READINGS = {
    ("SN-PR-002", 150): 95.0,     # sharp pressure drop
    ("SN-PR-009", 60): 780.0,     # pressure spike
    ("SN-FL-001", 200): 48.0,     # flow surge
    ("SN-FL-006", 120): 0.0,      # zero flow on a live line
}

# Short "missing" gaps (value null, quality "missing").
MISSING_GAPS = {"SN-PR-007": range(40, 44)}

# Stuck-value run marked as "bad" quality.
BAD_RUNS = {"SN-PR-011": range(100, 105)}

SUSPECT_PROBABILITY = 0.01


@dataclass(frozen=True)
class MockSensorData:
    sensors: dict[str, dict]
    readings: dict[str, list[dict]]  # sensor_id -> readings ordered by timestamp ascending


def _sensor_asset(sensor_id: str) -> tuple[str, str, str]:
    """Return (asset_id, asset_type, sensor_type) for a sensor ID."""
    if sensor_id in PRESSURE_SENSOR_NODES:
        return PRESSURE_SENSOR_NODES[sensor_id], "node", "pressure"
    return FLOW_SENSOR_PIPES[sensor_id], "pipeline", "flow"


def _build_sensor(sensor_id: str, zone_id: str) -> dict:
    asset_id, asset_type, sensor_type = _sensor_asset(sensor_id)
    rng = random.Random(f"{SEED}-meta-{sensor_id}")
    installed_on = date(2019, 1, 1) + timedelta(days=rng.randint(0, 6 * 365))
    return {
        "sensor_id": sensor_id,
        "sensor_type": sensor_type,
        "asset_id": asset_id,
        "asset_type": asset_type,
        "zone_id": zone_id,
        "unit": PRESSURE_UNIT if sensor_type == "pressure" else FLOW_UNIT,
        "status": SENSOR_STATUS_OVERRIDES.get(sensor_id, "operational"),
        "installation": {
            "installed_on": installed_on,
            "model": "SIM-PRS-200" if sensor_type == "pressure" else "SIM-FLW-300",
            "calibration_due": installed_on + timedelta(days=365),
        },
        "metadata": {"data_source": DATA_SOURCE, "notes": "Simulated sensor"},
    }


def _generate_values(sensor_id: str, sensor_type: str, zone_id: str) -> list[tuple]:
    """Return a list of (timestamp, value, quality) for one sensor."""
    rng = random.Random(f"{SEED}-series-{sensor_id}")
    profile = ZONE_PROFILES[zone_id]
    is_pressure = sensor_type == "pressure"

    base = profile["pressure_kpa"] if is_pressure else profile["flow_lps"]
    base *= 1 + rng.uniform(-0.03, 0.03)  # per-sensor offset
    amplitude = 0.06 if is_pressure else 0.45
    sigma = 0.008 if is_pressure else 0.03
    decimals = 2 if is_pressure else 3

    out: list[tuple] = []
    deviation = 0.0
    for i in range(STEPS):
        ts = WINDOW_START + INTERVAL * i
        hour = ts.hour + ts.minute / 60
        wave = math.sin(2 * math.pi * (hour - profile["peak_hour"] + 6) / 24)
        if is_pressure:
            level = base * (1 - amplitude * max(wave, 0.0))  # demand peaks lower pressure
        else:
            level = base * (1 + amplitude * wave)
        deviation = 0.7 * deviation + rng.gauss(0, sigma * base)  # AR(1) for temporal continuity
        value = round(level + deviation, decimals)
        quality = "suspect" if rng.random() < SUSPECT_PROBABILITY else "good"
        out.append([ts, value, quality])

    for index in MISSING_GAPS.get(sensor_id, ()):
        out[index][1], out[index][2] = None, "missing"
    if sensor_id in SENSOR_STATUS_OVERRIDES and SENSOR_STATUS_OVERRIDES[sensor_id] == "offline":
        for index in range(OFFLINE_FROM_INDEX, STEPS):
            out[index][1], out[index][2] = None, "missing"
    for index in BAD_RUNS.get(sensor_id, ()):
        out[index][1], out[index][2] = out[index - 1][1], "bad"  # stuck value
    for (sid, index), value in ABNORMAL_READINGS.items():
        if sid == sensor_id:
            out[index][1], out[index][2] = value, "good"
    return [tuple(row) for row in out]


def build_sensor_data(network: MockNetwork | None = None) -> MockSensorData:
    net = network or build_mock_network()
    sensors: dict[str, dict] = {}
    readings: dict[str, list[dict]] = {}

    all_sensors = {**PRESSURE_SENSOR_NODES, **FLOW_SENSOR_PIPES}
    for sensor_id in sorted(all_sensors):
        asset_id, _, _ = _sensor_asset(sensor_id)
        zone_id = (net.nodes if sensor_id in PRESSURE_SENSOR_NODES else net.pipelines)[asset_id]["zone_id"]
        sensor = _build_sensor(sensor_id, zone_id)
        sensors[sensor_id] = sensor

        rows = []
        for index, (ts, value, quality) in enumerate(_generate_values(sensor_id, sensor["sensor_type"], zone_id)):
            rows.append({
                "reading_id": f"RD-{sensor_id}-{index:04d}",
                "sensor_id": sensor_id,
                "asset_id": asset_id,
                "zone_id": zone_id,
                "timestamp": ts,
                "value": value,
                "unit": sensor["unit"],
                "quality": quality,
                "data_source": DATA_SOURCE,
            })
        readings[sensor_id] = rows

    return MockSensorData(sensors=sensors, readings=readings)
