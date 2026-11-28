"""Deterministic asset priority scoring (SIMULATED data). Pure functions, no I/O.

Inputs per asset:
  - detections: Phase 4 sensor-level detections attached to this asset (sensors on the asset).
  - issues: Phase 4 data-quality issues on this asset's sensors (never evidence of risk).
  - usable_readings: count of readings usable as evidence (quality good, finite value).
  - status: asset status from the network model.

Factor contributions (points):
  1. severity: sum over DISTINCT evidence items of severity points. Distinct means one per
     (sensor_id, anomaly_type). Repeated detections of the same type from the same sensor
     are counted once (the strongest severity is used), so duplicates cannot inflate the score.
  2. persistence: persistence_bonus once if any distinct evidence item is persistent.
  3. multi_type: multi_type_bonus per additional distinct anomaly type on the asset (correlated
     evidence from different sensors/types is rewarded, but capped).
  The sum of 1-3 is capped at evidence_cap.
  4. asset status: status_points[status], capped at status_cap. Status is a structural
     context factor, not evidence of a fault.

Missing and suspect data add nothing to the score. They reduce evidence strength instead.

Evidence strength (separate from priority):
  insufficient: usable_readings < min_usable_readings   -> no priority score
  low:          min_usable_readings <= usable < evidence_moderate_usable
  moderate:     evidence_moderate_usable <= usable < evidence_full_usable
  full:         usable >= evidence_full_usable
"""

from dataclasses import dataclass

from app.priority.config import PriorityConfig

SEVERITY_RANK = {"low": 1, "medium": 2, "high": 3}
RANK_SEVERITY = {v: k for k, v in SEVERITY_RANK.items()}


@dataclass(frozen=True)
class Factor:
    name: str
    points: float
    detail: str


@dataclass(frozen=True)
class ScoreResult:
    score: float | None
    category: str
    evidence_strength: str
    factors: list[Factor]
    contributing_ids: list[str]
    distinct_items: int


def distinct_evidence(detections: list[dict]) -> list[dict]:
    """Collapse duplicates to one item per (sensor_id, anomaly_type), keeping the strongest severity.

    Ties are broken by earliest detection_id so the result is deterministic.
    """
    chosen: dict[tuple[str, str], dict] = {}
    for d in sorted(detections, key=lambda x: x["detection_id"]):
        key = (d["sensor_id"], d["anomaly_type"])
        current = chosen.get(key)
        if current is None or SEVERITY_RANK[d["severity"]] > SEVERITY_RANK[current["severity"]]:
            chosen[key] = d
    return [chosen[k] for k in sorted(chosen)]


def category_for(score: float | None, config: PriorityConfig) -> str:
    if score is None:
        return "insufficient_evidence"
    c = config.categories
    if score >= c.critical_min:
        return "critical"
    if score >= c.high_min:
        return "high"
    if score >= c.moderate_min:
        return "moderate"
    return "low"


def evidence_strength(usable_readings: int, config: PriorityConfig) -> str:
    if usable_readings < config.min_usable_readings:
        return "insufficient"
    if usable_readings < config.evidence_moderate_usable:
        return "low"
    if usable_readings < config.evidence_full_usable:
        return "moderate"
    return "full"


def score_asset(
    *,
    status: str,
    detections: list[dict],
    usable_readings: int,
    config: PriorityConfig,
) -> ScoreResult:
    strength = evidence_strength(usable_readings, config)
    items = distinct_evidence(detections)
    contributing = sorted(d["detection_id"] for d in detections)

    if strength == "insufficient":
        return ScoreResult(None, "insufficient_evidence", strength, [], contributing, len(items))

    factors: list[Factor] = []
    sev_points = 0.0
    for d in items:
        pts = {"low": config.severity_points.low, "medium": config.severity_points.medium,
               "high": config.severity_points.high}[d["severity"]]
        sev_points += pts
    if items:
        factors.append(Factor(
            "severity", round(sev_points, 2),
            f"{len(items)} distinct evidence item(s) (one per sensor and anomaly type), "
            f"points by severity: " + ", ".join(
                f"{d['sensor_id']}/{d['anomaly_type']}={d['severity']}" for d in items),
        ))

    persistent = any(d["persistent"] for d in items)
    if persistent:
        factors.append(Factor(
            "persistence", config.persistence_bonus,
            "At least one distinct evidence item is part of a persistent abnormal run.",
        ))

    types = {d["anomaly_type"] for d in items}
    extra_types = max(0, len(types) - 1)
    if extra_types:
        factors.append(Factor(
            "multi_type", round(extra_types * config.multi_type_bonus, 2),
            f"{len(types)} distinct anomaly types ({', '.join(sorted(types))}); "
            f"{extra_types} additional type(s) beyond the first.",
        ))

    raw_evidence = sum(f.points for f in factors)
    if raw_evidence > config.evidence_cap:
        factors.append(Factor(
            "evidence_cap", round(config.evidence_cap - raw_evidence, 2),
            f"Detection evidence capped at {config.evidence_cap:g} points.",
        ))

    status_pts = min(config.status_points.get(status, 0.0), config.status_cap)
    if status_pts > 0:
        factors.append(Factor(
            "asset_status", round(status_pts, 2),
            f"Asset status '{status}' contributes {status_pts:g} points (structural context, not a fault).",
        ))

    total = round(min(100.0, max(0.0, sum(f.points for f in factors))), 2)
    return ScoreResult(total, category_for(total, config), strength, factors, contributing, len(items))
