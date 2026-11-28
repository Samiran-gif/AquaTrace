"""Asset priority configuration (SIMULATED data).

IMPORTANT: every weight, cap and category boundary here is a PROTOTYPE SETTING chosen to
work with the SIMULATED dataset. Priority scores are relative triage ordering aids. They are
NOT failure probabilities, NOT leak confirmations, and NOT calibrated against any real
utility data. Recalibrate with engineering and operational data before any real use.

Score: 0-100, sum of capped factor contributions (see app/services/priority.py).
Categories (inclusive lower bound):
    Critical  >= 70
    High      >= 45
    Moderate  >= 20
    Low       >  0   (score below 20 but with some evidence)
    Insufficient Evidence: fewer usable readings than min_usable_readings (score is null)
A zero score with sufficient evidence is reported as Low with score 0.
"""

from dataclasses import dataclass, field


@dataclass(frozen=True)
class CategoryBounds:
    critical_min: float = 70.0
    high_min: float = 45.0
    moderate_min: float = 20.0


@dataclass(frozen=True)
class SeverityPoints:
    """Points per distinct evidence item, by severity."""

    low: float = 5.0
    medium: float = 12.0
    high: float = 20.0


@dataclass(frozen=True)
class PriorityConfig:
    categories: CategoryBounds = field(default_factory=CategoryBounds)
    severity_points: SeverityPoints = field(default_factory=SeverityPoints)
    persistence_bonus: float = 10.0  # added once per asset if any contributing detection is persistent
    multi_type_bonus: float = 6.0  # added once per additional distinct anomaly type on the asset
    evidence_cap: float = 60.0  # max points from detection evidence (severity + persistence + multi-type)
    status_points: dict[str, float] = field(default_factory=lambda: {
        "operational": 0.0, "maintenance": 4.0, "degraded": 8.0, "offline": 6.0,
    })
    status_cap: float = 8.0
    min_usable_readings: int = 60  # below this, the asset has insufficient evidence (no score)
    evidence_full_usable: int = 200  # usable readings for full evidence strength
    evidence_moderate_usable: int = 100  # for moderate evidence strength

    def validate(self) -> None:
        c = self.categories
        if not 0 < c.moderate_min < c.high_min < c.critical_min <= 100:
            raise ValueError("categories must satisfy 0 < moderate_min < high_min < critical_min <= 100")
        p = self.severity_points
        if not 0 <= p.low <= p.medium <= p.high:
            raise ValueError("severity points must be non-negative and non-decreasing")
        if self.persistence_bonus < 0 or self.multi_type_bonus < 0 or self.status_cap < 0:
            raise ValueError("bonuses and caps must be non-negative")
        if self.evidence_cap <= 0:
            raise ValueError("evidence_cap must be positive")
        if self.min_usable_readings < 1:
            raise ValueError("min_usable_readings must be at least 1")
        if not 1 <= self.evidence_moderate_usable <= self.evidence_full_usable:
            raise ValueError("evidence_moderate_usable must be between 1 and evidence_full_usable")
        if any(v < 0 for v in self.status_points.values()):
            raise ValueError("status points must be non-negative")


DEFAULT_PRIORITY_CONFIG = PriorityConfig()
DEFAULT_PRIORITY_CONFIG.validate()
