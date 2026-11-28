"""Detection configuration (SIMULATED data).

IMPORTANT: every threshold here is a PROTOTYPE SETTING chosen to work with the SIMULATED
dataset. None of them are validated engineering standards and must not be read as
applicable to real municipal networks. Calibrate against utility data and engineering
guidance before any real-world use.

Settings are immutable. Pass a different DetectionConfig to DetectionService to change
behaviour; the config fingerprint is returned with every API response so results can be
reproduced exactly.
"""

import hashlib
from dataclasses import dataclass, field


@dataclass(frozen=True)
class PressureRule:
    """Absolute pressure limits in kPa (prototype values, not engineering standards)."""

    low_kpa: float = 200.0
    high_kpa: float = 600.0


@dataclass(frozen=True)
class FlowRule:
    """Flow rules in L/s. Relative rules compare against the rolling baseline median."""

    zero_flow_lps: float = 0.05  # reading at or below this is "zero flow"
    context_min_flow_lps: float = 2.0  # zero flow is only flagged when baseline median >= this (context)
    surge_pct: float = 0.5  # value >= baseline * (1 + surge_pct) => flow_surge
    deviation_pct: float = 0.5  # value <= baseline * (1 - deviation_pct), above zero => flow_deviation


@dataclass(frozen=True)
class RobustZConfig:
    """Rolling-median / MAD statistical baseline."""

    window_half_width: int = 6  # neighbours either side of a point (6 => 1.5 h at 15-minute steps)
    min_neighbours: int = 8  # minimum VALID neighbours required; fewer => no statistical score
    z_threshold: float = 6.0  # |robust z| at or above this is a statistical outlier
    pressure_min_scale_kpa: float = 3.0  # floor on the MAD scale so flat series do not explode
    flow_min_scale_lps: float = 0.2


@dataclass(frozen=True)
class PersistenceConfig:
    """A run of consecutive abnormal readings is 'persistent' and escalates severity."""

    min_run_length: int = 3


@dataclass(frozen=True)
class SeverityConfig:
    high_ratio: float = 0.5  # rule breach magnitude (relative to limit/baseline) at or above => high
    stat_medium_multiplier: float = 2.0  # |z| >= multiplier * z_threshold => medium, else low


@dataclass(frozen=True)
class DetectionConfig:
    pressure: PressureRule = field(default_factory=PressureRule)
    flow: FlowRule = field(default_factory=FlowRule)
    robust_z: RobustZConfig = field(default_factory=RobustZConfig)
    persistence: PersistenceConfig = field(default_factory=PersistenceConfig)
    severity: SeverityConfig = field(default_factory=SeverityConfig)
    include_suspect: bool = False  # suspect readings are excluded from evidence by default

    def validate(self) -> None:
        """Raise ValueError when settings are internally inconsistent."""
        p, f, rz = self.pressure, self.flow, self.robust_z
        if p.low_kpa <= 0 or p.low_kpa >= p.high_kpa:
            raise ValueError("pressure.low_kpa must be positive and less than pressure.high_kpa")
        if f.zero_flow_lps < 0:
            raise ValueError("flow.zero_flow_lps must be zero or greater")
        if f.context_min_flow_lps <= f.zero_flow_lps:
            raise ValueError("flow.context_min_flow_lps must be greater than flow.zero_flow_lps")
        if f.surge_pct <= 0:
            raise ValueError("flow.surge_pct must be positive")
        if not 0 < f.deviation_pct < 1:
            raise ValueError("flow.deviation_pct must be between 0 and 1 (exclusive)")
        if rz.window_half_width < 1:
            raise ValueError("robust_z.window_half_width must be at least 1")
        if not 2 <= rz.min_neighbours <= 2 * rz.window_half_width:
            raise ValueError("robust_z.min_neighbours must be between 2 and 2 * window_half_width")
        if rz.z_threshold <= 0:
            raise ValueError("robust_z.z_threshold must be positive")
        if rz.pressure_min_scale_kpa <= 0 or rz.flow_min_scale_lps <= 0:
            raise ValueError("robust_z minimum scales must be positive")
        if self.persistence.min_run_length < 2:
            raise ValueError("persistence.min_run_length must be at least 2")
        if self.severity.high_ratio <= 0:
            raise ValueError("severity.high_ratio must be positive")
        if self.severity.stat_medium_multiplier < 1:
            raise ValueError("severity.stat_medium_multiplier must be at least 1")


DEFAULT_CONFIG = DetectionConfig()
DEFAULT_CONFIG.validate()


def config_fingerprint(config: DetectionConfig) -> str:
    """Stable short hash of the full configuration, returned with API responses for reproducibility."""
    return hashlib.sha256(repr(config).encode("utf-8")).hexdigest()[:12]
