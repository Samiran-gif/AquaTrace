"""Real-world geographical water infrastructure & geocoding endpoints."""

from fastapi import APIRouter, HTTPException, Query

from app.schemas.geo_twin import GeocodeCandidate, WaterInfrastructureCollection
from app.services.geo_twin import fetch_water_infrastructure, geocode_query, reverse_geocode

router = APIRouter(prefix="/geo", tags=["geographical digital twin"])


@router.get("/water-infrastructure", response_model=WaterInfrastructureCollection)
async def get_water_infrastructure(
    lat: float = Query(..., ge=-90.0, le=90.0),
    lon: float = Query(..., ge=-180.0, le=180.0),
    radius_m: int = Query(default=4500, ge=500, le=15000),
) -> dict:
    return await fetch_water_infrastructure(lat=lat, lon=lon, radius_m=radius_m)


@router.get("/geocode", response_model=list[GeocodeCandidate])
async def search_location(
    q: str = Query(..., min_length=2, max_length=160),
    limit: int = Query(default=5, ge=1, le=10),
) -> list[dict]:
    try:
        return await geocode_query(q=q, limit=limit)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Geocoding service unavailable: {exc}") from exc


@router.get("/reverse-geocode", response_model=GeocodeCandidate)
async def reverse_location(
    lat: float = Query(..., ge=-90.0, le=90.0),
    lon: float = Query(..., ge=-180.0, le=180.0),
) -> dict:
    try:
        return await reverse_geocode(lat=lat, lon=lon)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Reverse geocoding unavailable: {exc}") from exc
