"""Real-world geographical water infrastructure & geocoding service (OSM Overpass + Nominatim)."""

from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Any

import httpx

OVERPASS_ENDPOINTS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
)
NOMINATIM_BASE = "https://nominatim.openstreetmap.org"
USER_AGENT = "AquaTrace-DigitalTwin/1.0"

_INFRA_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}
_GEO_CACHE: dict[str, tuple[float, Any]] = {}
_CACHE_TTL_S = 300.0


def build_overpass_query(lat: float, lon: float, radius_m: int) -> str:
    return f"""
[out:json][timeout:18];
(
  way["man_made"="pipeline"]["substance"~"water|rainwater|wastewater",i](around:{radius_m},{lat},{lon});
  way["man_made"="water_pipe"](around:{radius_m},{lat},{lon});
  nwr["landuse"="reservoir"](around:{radius_m},{lat},{lon});
  nwr["water"="reservoir"](around:{radius_m},{lat},{lon});
  nwr["man_made"="reservoir_covered"](around:{radius_m},{lat},{lon});
  nwr["man_made"="water_tower"](around:{radius_m},{lat},{lon});
  nwr["man_made"="storage_tank"]["content"="water"](around:{radius_m},{lat},{lon});
  nwr["man_made"="pumping_station"](around:{radius_m},{lat},{lon});
  nwr["man_made"="water_works"](around:{radius_m},{lat},{lon});
  nwr["man_made"="wastewater_plant"](around:{radius_m},{lat},{lon});
  way["waterway"~"river|canal|stream|drain"](around:{radius_m},{lat},{lon});
  nwr["natural"="water"](around:{radius_m},{lat},{lon});
);
out body geom;
""".strip()


def _classify_osm_element(tags: dict[str, str]) -> str | None:
    if tags.get("man_made") in {"pipeline", "water_pipe"}:
        return "water_pipeline"
    if tags.get("man_made") == "pumping_station":
        return "pumping_station"
    if tags.get("man_made") in {"water_works", "wastewater_plant"}:
        return "treatment_plant"
    if (
        tags.get("landuse") == "reservoir"
        or tags.get("water") == "reservoir"
        or tags.get("man_made") in {"reservoir_covered", "water_tower", "storage_tank"}
    ):
        return "reservoir"
    if tags.get("waterway") or tags.get("natural") == "water":
        return "water_body"
    return None


def normalize_overpass_elements(elements: list[dict[str, Any]]) -> list[dict[str, Any]]:
    features: list[dict[str, Any]] = []
    for el in elements:
        tags: dict[str, str] = el.get("tags") or {}
        category = _classify_osm_element(tags)
        if not category:
            continue

        geometry: dict[str, Any] | None = None
        el_type = el.get("type")
        if el_type == "node" and "lon" in el and "lat" in el:
            geometry = {"type": "Point", "coordinates": [el["lon"], el["lat"]]}
        elif el_type == "way" and el.get("geometry"):
            coords = [[pt["lon"], pt["lat"]] for pt in el["geometry"] if "lon" in pt and "lat" in pt]
            if len(coords) >= 2:
                is_closed = coords[0] == coords[-1] and len(coords) >= 4
                if category in {"reservoir", "water_body", "treatment_plant", "pumping_station"} and is_closed:
                    geometry = {"type": "Polygon", "coordinates": [coords]}
                else:
                    geometry = {"type": "LineString", "coordinates": coords}
        elif el.get("center"):
            geometry = {"type": "Point", "coordinates": [el["center"]["lon"], el["center"]["lat"]]}

        if not geometry:
            continue

        features.append(
            {
                "type": "Feature",
                "id": f"osm-{el_type}-{el.get('id')}",
                "geometry": geometry,
                "properties": {
                    "id": f"OSM-{el.get('id')}",
                    "osmId": el.get("id"),
                    "osmType": el_type,
                    "category": category,
                    "name": tags.get("name") or tags.get("operator") or f"{category.replace('_', ' ').title()} #{el.get('id')}",
                    "operator": tags.get("operator"),
                    "material": tags.get("material"),
                    "diameter": tags.get("diameter"),
                    "substance": tags.get("substance") or tags.get("content"),
                    "capacity": tags.get("capacity"),
                    "status": "unknown",
                    "source": "OpenStreetMap (Overpass API)",
                    "isSimulated": False,
                },
            }
        )
    return features


async def fetch_water_infrastructure(lat: float, lon: float, radius_m: int = 4500) -> dict[str, Any]:
    cache_key = f"{round(lat, 2)}:{round(lon, 2)}:{radius_m}"
    cached = _INFRA_CACHE.get(cache_key)
    if cached and (time.monotonic() - cached[0]) < _CACHE_TTL_S:
        return cached[1]

    query = build_overpass_query(lat, lon, radius_m)
    elements: list[dict[str, Any]] = []
    last_error: str | None = None
    external_available = False

    async with httpx.AsyncClient(timeout=20.0, headers={"User-Agent": USER_AGENT}) as client:
        for endpoint in OVERPASS_ENDPOINTS:
            try:
                resp = await client.post(endpoint, data={"data": query})
                resp.raise_for_status()
                payload = resp.json()
                elements = payload.get("elements", [])
                external_available = True
                last_error = None
                break
            except Exception as exc:  # noqa: BLE001
                last_error = str(exc)

    features = normalize_overpass_elements(elements)
    counts = {
        "water_pipeline": sum(1 for f in features if f["properties"]["category"] == "water_pipeline"),
        "reservoir": sum(1 for f in features if f["properties"]["category"] == "reservoir"),
        "pumping_station": sum(1 for f in features if f["properties"]["category"] == "pumping_station"),
        "treatment_plant": sum(1 for f in features if f["properties"]["category"] == "treatment_plant"),
        "water_body": sum(1 for f in features if f["properties"]["category"] == "water_body"),
    }

    result = {
        "type": "FeatureCollection",
        "center": (lon, lat),
        "radius_m": radius_m,
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "source": "OpenStreetMap Overpass API",
        "external_available": external_available,
        "error": last_error,
        "features": features,
        "provenance": [
            {
                "layer": k,
                "source": "OpenStreetMap Overpass API",
                "is_real": True,
                "available": external_available and counts[k] > 0,
                "feature_count": counts[k],
                "note": None if counts[k] > 0 else "No mapped features in OpenStreetMap for this area",
            }
            for k in counts
        ],
    }

    if external_available:
        _INFRA_CACHE[cache_key] = (time.monotonic(), result)
    return result


async def geocode_query(q: str, limit: int = 5) -> list[dict[str, Any]]:
    cache_key = f"fwd:{q.strip().lower()}:{limit}"
    cached = _GEO_CACHE.get(cache_key)
    if cached and (time.monotonic() - cached[0]) < _CACHE_TTL_S:
        return cached[1]

    async with httpx.AsyncClient(timeout=10.0, headers={"User-Agent": USER_AGENT}) as client:
        resp = await client.get(
            f"{NOMINATIM_BASE}/search",
            params={"q": q, "format": "jsonv2", "addressdetails": 1, "limit": limit},
        )
        resp.raise_for_status()
        items = resp.json()

    results = []
    for item in items:
        addr = item.get("address") or {}
        results.append(
            {
                "display_name": item.get("display_name", q),
                "lat": float(item["lat"]),
                "lon": float(item["lon"]),
                "city": addr.get("city") or addr.get("town") or addr.get("state_district"),
                "locality": addr.get("suburb") or addr.get("neighbourhood") or addr.get("village"),
                "postcode": addr.get("postcode"),
                "country": addr.get("country"),
                "source": "OpenStreetMap Nominatim",
            }
        )
    _GEO_CACHE[cache_key] = (time.monotonic(), results)
    return results


async def reverse_geocode(lat: float, lon: float) -> dict[str, Any]:
    cache_key = f"rev:{round(lat, 3)}:{round(lon, 3)}"
    cached = _GEO_CACHE.get(cache_key)
    if cached and (time.monotonic() - cached[0]) < _CACHE_TTL_S:
        return cached[1]

    async with httpx.AsyncClient(timeout=10.0, headers={"User-Agent": USER_AGENT}) as client:
        resp = await client.get(
            f"{NOMINATIM_BASE}/reverse",
            params={"lat": lat, "lon": lon, "format": "jsonv2", "addressdetails": 1},
        )
        resp.raise_for_status()
        item = resp.json()

    addr = item.get("address") or {}
    result = {
        "display_name": item.get("display_name", f"{lat:.4f}, {lon:.4f}"),
        "lat": float(item.get("lat", lat)),
        "lon": float(item.get("lon", lon)),
        "city": addr.get("city") or addr.get("town") or addr.get("state_district"),
        "locality": addr.get("suburb") or addr.get("neighbourhood") or addr.get("village"),
        "postcode": addr.get("postcode"),
        "country": addr.get("country"),
        "source": "OpenStreetMap Nominatim",
    }
    _GEO_CACHE[cache_key] = (time.monotonic(), result)
    return result
