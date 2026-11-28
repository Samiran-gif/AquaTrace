"""Geographic helpers: great-circle distance and polyline length (pure Python, no extra deps)."""

import math

EARTH_RADIUS_M = 6_371_000.0


def haversine_m(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    """Great-circle distance in metres between two WGS84 positions (GeoJSON order: lon, lat)."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(a))


def polyline_length_m(coordinates: list[list[float]]) -> float:
    """Total length in metres of a LineString given as [[lon, lat], ...]."""
    return sum(
        haversine_m(a[0], a[1], b[0], b[1]) for a, b in zip(coordinates, coordinates[1:])
    )
