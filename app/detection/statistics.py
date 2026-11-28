"""Robust statistics for the rolling baseline (SIMULATED data).

Method, for a point x at index i:
  - Neighbours: valid readings at indices i-h .. i+h, excluding i itself (h = window_half_width).
  - Baseline (reference) = median(neighbours).
  - Scale = max(1.4826 * MAD, min_scale), where MAD = median(|neighbour - baseline|).
    1.4826 makes the MAD comparable to a standard deviation for Gaussian data.
    min_scale prevents a flat series from producing enormous z-scores.
  - Robust z = (x - baseline) / scale.

Medians and MADs ignore a small number of outliers in the window, which is why they are
used instead of mean/standard deviation. No model is fitted to any data.
"""

import statistics
from typing import Sequence

MAD_CONSISTENCY = 1.4826


def median(values: Sequence[float]) -> float:
    if not values:
        raise ValueError("median requires at least one value")
    return float(statistics.median(values))


def median_absolute_deviation(values: Sequence[float], center: float) -> float:
    return median([abs(v - center) for v in values])


def robust_center_and_scale(values: Sequence[float], min_scale: float) -> tuple[float, float]:
    center = median(values)
    scale = max(MAD_CONSISTENCY * median_absolute_deviation(values, center), min_scale)
    return center, scale


def robust_z(value: float, center: float, scale: float) -> float:
    return (value - center) / scale
