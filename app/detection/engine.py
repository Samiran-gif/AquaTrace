"""Deterministic anomaly engine for one sensor series (SIMULATED data).

Pure functions, no I/O, no randomness: identical input and config always give identical output.

Pipeline per sensor:
  1. Data quality: each reading is either usable evidence or excluded. Usable means quality
     "good" (or "suspect" when include_suspect is enabled) AND a finite numeric value.
     Missing, bad and invalid readings are never evidence and never neighbours in a baseline.
     Every excluded reading produces a DATA-QUALITY ISSUE (separate from detections).
  2. Per usable point: rolling baseline from valid neighbours, then rules (first match), then
     the statistical robust-z test if no rule matched. At most one detection per point.
  3. Persistence: runs of consecutive detected indices of length >= min_run_length are marked
     persistent and their severity is escalated one level (capped at high).
"""

import math

from app.detection.config import DetectionConfig
from app.detection.rules import evaluate_rules
from app.detection.statistics import robust_center_and_scale, robust_z

ENGINE_VERSION = "phase4.1"
DATA_SOURCE = "simulated"
ANOMALY_TYPES = (
    "pressure_low", "pressure_high", "flow_surge", "flow_deviation", "zero_flow", "statistical_outlier",
)
METHODS = ("rule", "robust_z")
SEVERITIES = ("low", "medium", "high")
_ESCALATION = {"low": "medium", "medium": "high", "high": "high"}
_ISSUE_LABELS = {"missing": "missing_value", "bad": "bad_quality_value", "suspect": "suspect_value"}


def _is_usable(reading: dict, config: DetectionConfig) -> bool:
    value = reading.get("value")
    if value is None or not math.isfinite(float(value)):
        return False
    quality = reading["quality"]
    if quality == "good":
        return True
    if quality == "suspect":
        return config.include_suspect
    return False  # "bad" and "missing" are never evidence


def _neighbour_values(index: int, readings: list[dict], usable: list[bool], config: DetectionConfig) -> list[float]:
    h = config.robust_z.window_half_width
    lo, hi = max(0, index - h), min(len(readings), index + h + 1)
    return [float(readings[j]["value"]) for j in range(lo, hi) if j != index and usable[j]]


def _quality_issues(sensor: dict, readings: list[dict], usable: list[bool]) -> list[dict]:
    issues = []
    for i, r in enumerate(readings):
        value_ok = r.get("value") is not None and math.isfinite(float(r["value"]))
        if r["quality"] == "good" and value_ok:
            continue
        label = _ISSUE_LABELS.get(r["quality"], "invalid_value")
        issues.append({
            "issue_id": f"DQ-{sensor['sensor_id']}-{i:04d}",
            "sensor_id": sensor["sensor_id"],
            "asset_id": sensor["asset_id"],
            "zone_id": sensor["zone_id"],
            "timestamp": r["timestamp"],
            "quality": r["quality"],
            "issue": label,
            "excluded_from_evidence": not usable[i],
            "data_source": DATA_SOURCE,
        })
    return issues


def _evaluate_point(sensor: dict, index: int, readings: list[dict], usable: list[bool], config: DetectionConfig) -> dict | None:
    reading = readings[index]
    value = float(reading["value"])
    sensor_type = sensor["sensor_type"]
    unit = reading["unit"]
    rz = config.robust_z
    min_scale = rz.pressure_min_scale_kpa if sensor_type == "pressure" else rz.flow_min_scale_lps

    neighbours = _neighbour_values(index, readings, usable, config)
    center = scale = z = None
    baseline = {"type": "none", "value": None, "scale": None, "neighbours": len(neighbours), "limit": None}
    if len(neighbours) >= rz.min_neighbours:
        center, scale = robust_center_and_scale(neighbours, min_scale)
        z = robust_z(value, center, scale)
        baseline.update(type="rolling_median", value=round(center, 4), scale=round(scale, 4))

    rule = evaluate_rules(sensor_type, value, center, config)
    stat_hit = z is not None and abs(z) >= rz.z_threshold

    if rule is not None:
        severity = "high" if rule.breach_ratio >= config.severity.high_ratio else "medium"
        explanation = rule.explanation
        if stat_hit:
            explanation += f" Robust z = {z:+.2f} also meets the statistical threshold (corroborating)."
        baseline["limit"] = rule.limit
        anomaly_type, method, score = rule.anomaly_type, "rule", rule.score
    elif stat_hit:
        severity = "medium" if abs(z) >= config.severity.stat_medium_multiplier * rz.z_threshold else "low"
        direction = "above" if z > 0 else "below"
        explanation = (
            f"Observed {value} {unit} is {abs(z):.2f} robust-scale units {direction} the rolling median "
            f"{center:.4g} {unit} of {len(neighbours)} valid neighbouring readings "
            f"(threshold |z| >= {rz.z_threshold}). Statistical signal only (simulated)."
        )
        anomaly_type, method, score = "statistical_outlier", "robust_z", round(z, 3)
    else:
        return None

    return {
        "detection_id": f"DT-{sensor['sensor_id']}-{index:04d}",
        "sensor_id": sensor["sensor_id"],
        "asset_id": sensor["asset_id"],
        "zone_id": sensor["zone_id"],
        "scope": "sensor",
        "timestamp": reading["timestamp"],
        "anomaly_type": anomaly_type,
        "severity": severity,
        "method": method,
        "score": score,
        "observed_value": value,
        "unit": unit,
        "baseline": baseline,
        "explanation": explanation,
        "data_quality": reading["quality"],
        "data_source": DATA_SOURCE,
        "needs_inspection": False,  # finalised after persistence
        "persistent": False,
        "run_length": 1,
        "run_start": None,
        "run_end": None,
    }


def _apply_persistence(candidates: list[tuple[int, dict]], config: DetectionConfig) -> list[dict]:
    runs: list[list[tuple[int, dict]]] = []
    for index, det in candidates:
        if runs and runs[-1][-1][0] == index - 1:
            runs[-1].append((index, det))
        else:
            runs.append([(index, det)])

    out: list[dict] = []
    for run in runs:
        length = len(run)
        persistent = length >= config.persistence.min_run_length
        start, end = run[0][1]["timestamp"], run[-1][1]["timestamp"]
        for _, det in run:
            det["run_length"], det["run_start"], det["run_end"] = length, start, end
            det["persistent"] = persistent
            if persistent:
                escalated = _ESCALATION[det["severity"]]
                if escalated != det["severity"]:
                    det["severity"] = escalated
                    det["explanation"] += " Severity escalated: part of a persistent abnormal run."
                det["explanation"] += f" Run of {length} consecutive abnormal readings (simulated)."
            det["needs_inspection"] = det["severity"] == "high" or persistent
            out.append(det)
    return out


def evaluate_sensor(sensor: dict, readings: list[dict], config: DetectionConfig) -> tuple[list[dict], list[dict]]:
    """Return (detections, data_quality_issues) for one sensor. Readings must be ordered by time."""
    usable = [_is_usable(r, config) for r in readings]
    candidates: list[tuple[int, dict]] = []
    for i in range(len(readings)):
        if not usable[i]:
            continue
        det = _evaluate_point(sensor, i, readings, usable, config)
        if det is not None:
            candidates.append((i, det))
    return _apply_persistence(candidates, config), _quality_issues(sensor, readings, usable)
