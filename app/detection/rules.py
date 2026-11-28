"""Rule-based checks (SIMULATED data).

Each sensor point is checked against rules in priority order; the first match wins, so a
point produces at most one rule detection (no duplicates).

Scores (method "rule"): relative breach magnitude.
  - pressure_low/high: |value - limit| / limit
  - zero_flow: 1.0 (value is fully below the baseline)
  - flow_surge/flow_deviation: |value - baseline| / baseline
Absolute limits and percentages come from DetectionConfig and are prototype settings.
"""

from dataclasses import dataclass

from app.detection.config import DetectionConfig


@dataclass(frozen=True)
class RuleHit:
    anomaly_type: str
    score: float
    limit: float | None  # configured absolute limit used, if any
    breach_ratio: float  # drives severity (compared with severity.high_ratio)
    explanation: str


def evaluate_rules(
    sensor_type: str, value: float, baseline: float | None, config: DetectionConfig
) -> RuleHit | None:
    if sensor_type == "flow":
        return _flow_rules(value, baseline, config)
    return _pressure_rules(value, config)


def _pressure_rules(value: float, config: DetectionConfig) -> RuleHit | None:
    p = config.pressure
    if value < p.low_kpa:
        ratio = (p.low_kpa - value) / p.low_kpa
        return RuleHit(
            "pressure_low", round(ratio, 3), p.low_kpa, ratio,
            f"Observed pressure {value:.2f} kPa is below the configured prototype low limit "
            f"{p.low_kpa:.1f} kPa (simulated; not an engineering standard).",
        )
    if value > p.high_kpa:
        ratio = (value - p.high_kpa) / p.high_kpa
        return RuleHit(
            "pressure_high", round(ratio, 3), p.high_kpa, ratio,
            f"Observed pressure {value:.2f} kPa is above the configured prototype high limit "
            f"{p.high_kpa:.1f} kPa (simulated; not an engineering standard).",
        )
    return None


def _flow_rules(value: float, baseline: float | None, config: DetectionConfig) -> RuleHit | None:
    f = config.flow
    if value <= f.zero_flow_lps:
        # Zero flow is only abnormal in context: the rolling baseline must show real flow.
        if baseline is not None and baseline >= f.context_min_flow_lps:
            return RuleHit(
                "zero_flow", 1.0, f.zero_flow_lps, 1.0,
                f"Observed flow {value:.3f} L/s is at or below the zero-flow threshold "
                f"{f.zero_flow_lps:.3f} L/s while the rolling baseline median is {baseline:.3f} L/s "
                f"(context minimum {f.context_min_flow_lps:.1f} L/s) (simulated).",
            )
        return None
    if baseline is None or baseline <= 0:
        return None
    if value >= baseline * (1 + f.surge_pct):
        ratio = (value - baseline) / baseline
        return RuleHit(
            "flow_surge", round(ratio, 3), None, ratio,
            f"Observed flow {value:.3f} L/s is {ratio * 100:.0f}% above the rolling baseline median "
            f"{baseline:.3f} L/s; surge threshold is +{f.surge_pct * 100:.0f}% (simulated).",
        )
    if value <= baseline * (1 - f.deviation_pct):
        ratio = (baseline - value) / baseline
        return RuleHit(
            "flow_deviation", round(ratio, 3), None, ratio,
            f"Observed flow {value:.3f} L/s is {ratio * 100:.0f}% below the rolling baseline median "
            f"{baseline:.3f} L/s; deviation threshold is -{f.deviation_pct * 100:.0f}% (simulated).",
        )
    return None
