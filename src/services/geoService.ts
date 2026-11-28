import axios from 'axios'
import type { Feature, Geometry } from 'geojson'
import { isMockMode } from './index'

export type GeolocationStatus = 'idle' | 'requesting' | 'granted' | 'denied' | 'unavailable' | 'error'

export type RealInfraCategory =
  | 'water_pipeline'
  | 'reservoir'
  | 'pumping_station'
  | 'treatment_plant'
  | 'water_body'

export interface GeocodePlace {
  displayName: string
  lat: number
  lon: number
  city?: string
  locality?: string
  postcode?: string
  country?: string
  source: string
}

export interface RealInfraProperties {
  id: string
  osmId: number
  osmType: string
  category: RealInfraCategory
  name: string
  operator?: string
  material?: string
  diameter?: string
  substance?: string
  capacity?: string
  lengthM?: number
  status: 'unknown'
  source: string
  isSimulated: false
}

export type RealInfraFeature = Feature<Geometry, RealInfraProperties>

export interface LayerProvenance {
  layer: string
  source: string
  isReal: boolean
  available: boolean
  featureCount: number
  note?: string
}

export interface RealWaterInfrastructure {
  center: [number, number]
  radiusM: number
  fetchedAt: string
  source: string
  externalAvailable: boolean
  error?: string
  features: RealInfraFeature[]
  provenance: LayerProvenance[]
}

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000/api/v1'
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
]
const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org'
const CACHE_TTL_MS = 5 * 60_000

const geoCache = new Map<string, { at: number; value: unknown }>()

function getCached<T>(key: string): T | null {
  const hit = geoCache.get(key)
  if (!hit) return null
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    geoCache.delete(key)
    return null
  }
  return hit.value as T
}

function setCached(key: string, value: unknown) {
  geoCache.set(key, { at: Date.now(), value })
}

function haversineMeters(a: [number, number], b: [number, number]): number {
  const R = 6_371_000
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b[1] - a[1])
  const dLon = toRad(b[0] - a[0])
  const lat1 = toRad(a[1])
  const lat2 = toRad(b[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

function lineLengthMeters(coords: [number, number][]): number {
  let total = 0
  for (let i = 1; i < coords.length; i++) {
    total += haversineMeters(coords[i - 1], coords[i])
  }
  return Math.round(total)
}

export function requestBrowserLocation(): Promise<{
  status: GeolocationStatus
  lat?: number
  lon?: number
  accuracyM?: number
  message?: string
}> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve({
      status: 'unavailable',
      message: 'Browser geolocation is not supported on this device. Use manual location search.',
    })
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          status: 'granted',
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracyM: Math.round(pos.coords.accuracy),
        })
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          resolve({
            status: 'denied',
            message: 'Location permission was denied. Enter a city, locality, or PIN code manually.',
          })
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          resolve({
            status: 'unavailable',
            message: 'Device location is unavailable right now. Use manual location search.',
          })
        } else {
          resolve({
            status: 'error',
            message: 'Location request timed out. Try again or search manually.',
          })
        }
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    )
  })
}

export async function reverseGeocodeLocation(
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<GeocodePlace | null> {
  const key = `rev:${lat.toFixed(3)}:${lon.toFixed(3)}`
  const cached = getCached<GeocodePlace>(key)
  if (cached) return cached

  try {
    if (!isMockMode) {
      const { data } = await axios.get<{
        display_name: string
        lat: number
        lon: number
        city?: string
        locality?: string
        postcode?: string
        country?: string
        source: string
      }>(`${API_BASE}/geo/reverse-geocode`, { params: { lat, lon }, timeout: 8000, signal })
      const place: GeocodePlace = {
        displayName: data.display_name,
        lat: data.lat,
        lon: data.lon,
        city: data.city,
        locality: data.locality,
        postcode: data.postcode,
        country: data.country,
        source: data.source,
      }
      setCached(key, place)
      return place
    }

    const { data } = await axios.get<{
      display_name?: string
      lat?: string
      lon?: string
      address?: Record<string, string>
    }>(`${NOMINATIM_BASE}/reverse`, {
      params: { lat, lon, format: 'jsonv2', addressdetails: 1 },
      timeout: 8000,
      signal,
    })
    const addr = data.address ?? {}
    const place: GeocodePlace = {
      displayName: data.display_name ?? `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
      lat: Number(data.lat ?? lat),
      lon: Number(data.lon ?? lon),
      city: addr.city ?? addr.town ?? addr.state_district,
      locality: addr.suburb ?? addr.neighbourhood ?? addr.village,
      postcode: addr.postcode,
      country: addr.country,
      source: 'OpenStreetMap Nominatim',
    }
    setCached(key, place)
    return place
  } catch {
    return null
  }
}

export async function searchLocations(query: string): Promise<GeocodePlace[]> {
  const clean = query.trim()
  if (clean.length < 2) return []
  const key = `fwd:${clean.toLowerCase()}`
  const cached = getCached<GeocodePlace[]>(key)
  if (cached) return cached

  if (!isMockMode) {
    const { data } = await axios.get<
      Array<{
        display_name: string
        lat: number
        lon: number
        city?: string
        locality?: string
        postcode?: string
        country?: string
        source: string
      }>
    >(`${API_BASE}/geo/geocode`, { params: { q: clean, limit: 5 }, timeout: 8000 })
    const mapped = data.map((d) => ({
      displayName: d.display_name,
      lat: d.lat,
      lon: d.lon,
      city: d.city,
      locality: d.locality,
      postcode: d.postcode,
      country: d.country,
      source: d.source,
    }))
    setCached(key, mapped)
    return mapped
  }

  const { data } = await axios.get<
    Array<{
      display_name: string
      lat: string
      lon: string
      address?: Record<string, string>
    }>
  >(`${NOMINATIM_BASE}/search`, {
    params: { q: clean, format: 'jsonv2', addressdetails: 1, limit: 5 },
    timeout: 8000,
  })
  const mapped = data.map((item) => {
    const addr = item.address ?? {}
    return {
      displayName: item.display_name,
      lat: Number(item.lat),
      lon: Number(item.lon),
      city: addr.city ?? addr.town ?? addr.state_district,
      locality: addr.suburb ?? addr.neighbourhood ?? addr.village,
      postcode: addr.postcode,
      country: addr.country,
      source: 'OpenStreetMap Nominatim',
    }
  })
  setCached(key, mapped)
  return mapped
}

function classifyOsmElement(tags: Record<string, string>): RealInfraCategory | null {
  if (tags.man_made === 'pipeline' || tags.man_made === 'water_pipe') return 'water_pipeline'
  if (tags.man_made === 'pumping_station') return 'pumping_station'
  if (tags.man_made === 'water_works' || tags.man_made === 'wastewater_plant') return 'treatment_plant'
  if (
    tags.landuse === 'reservoir' ||
    tags.water === 'reservoir' ||
    tags.man_made === 'reservoir_covered' ||
    tags.man_made === 'water_tower' ||
    tags.man_made === 'storage_tank'
  ) {
    return 'reservoir'
  }
  if (tags.waterway || tags.natural === 'water') return 'water_body'
  return null
}

interface OsmElement {
  type: 'node' | 'way' | 'relation'
  id: number
  lat?: number
  lon?: number
  center?: { lat: number; lon: number }
  geometry?: Array<{ lat: number; lon: number }>
  tags?: Record<string, string>
}

function normalizeOverpass(elements: OsmElement[]): RealInfraFeature[] {
  const features: RealInfraFeature[] = []
  for (const el of elements) {
    const tags = el.tags ?? {}
    const category = classifyOsmElement(tags)
    if (!category) continue

    let geometry: Geometry | null = null
    let lengthM: number | undefined

    if (el.type === 'node' && el.lon !== undefined && el.lat !== undefined) {
      geometry = { type: 'Point', coordinates: [el.lon, el.lat] }
    } else if (el.type === 'way' && el.geometry && el.geometry.length >= 2) {
      const coords = el.geometry.map((pt): [number, number] => [pt.lon, pt.lat])
      const first = coords[0]
      const last = coords[coords.length - 1]
      const isClosed = coords.length >= 4 && first[0] === last[0] && first[1] === last[1]
      if (isClosed && (category === 'reservoir' || category === 'water_body' || category === 'treatment_plant' || category === 'pumping_station')) {
        geometry = { type: 'Polygon', coordinates: [coords] }
      } else {
        geometry = { type: 'LineString', coordinates: coords }
        lengthM = lineLengthMeters(coords)
      }
    } else if (el.center) {
      geometry = { type: 'Point', coordinates: [el.center.lon, el.center.lat] }
    }

    if (!geometry) continue

    features.push({
      type: 'Feature',
      id: `osm-${el.type}-${el.id}`,
      geometry,
      properties: {
        id: `OSM-${el.id}`,
        osmId: el.id,
        osmType: el.type,
        category,
        name: tags.name || tags.operator || `${category.replace('_', ' ')} #${el.id}`,
        operator: tags.operator,
        material: tags.material,
        diameter: tags.diameter,
        substance: tags.substance || tags.content,
        capacity: tags.capacity,
        lengthM,
        status: 'unknown',
        source: 'OpenStreetMap (Overpass API)',
        isSimulated: false,
      },
    })
  }
  return features
}

const MAX_OSM_FEATURES = 250

export async function fetchRealWaterInfrastructure(
  lat: number,
  lon: number,
  radiusM = 4000,
  signal?: AbortSignal,
): Promise<RealWaterInfrastructure> {
  const cacheKey = `infra:${lat.toFixed(2)}:${lon.toFixed(2)}:${radiusM}`
  const cached = getCached<RealWaterInfrastructure>(cacheKey)
  if (cached) return cached

  if (!isMockMode) {
    try {
      const { data } = await axios.get<{
        center: [number, number]
        radius_m: number
        fetched_at: string
        source: string
        external_available: boolean
        error?: string
        features: RealInfraFeature[]
        provenance: Array<{
          layer: string
          source: string
          is_real: boolean
          available: boolean
          feature_count: number
          note?: string
        }>
      }>(`${API_BASE}/geo/water-infrastructure`, { params: { lat, lon, radius_m: radiusM }, timeout: 22_000, signal })
      const normalized: RealWaterInfrastructure = {
        center: data.center,
        radiusM: data.radius_m,
        fetchedAt: data.fetched_at,
        source: data.source,
        externalAvailable: data.external_available,
        error: data.error,
        features: data.features.slice(0, MAX_OSM_FEATURES),
        provenance: data.provenance.map((p) => ({
          layer: p.layer,
          source: p.source,
          isReal: p.is_real,
          available: p.available,
          featureCount: p.feature_count,
          note: p.note,
        })),
      }
      if (normalized.externalAvailable) setCached(cacheKey, normalized)
      return normalized
    } catch (err) {
      if (axios.isCancel(err)) throw err
      // Fall through to direct Overpass if local backend geo endpoint is unreachable.
    }
  }

  const query = `
[out:json][timeout:16];
(
  way["man_made"="pipeline"]["substance"~"water|rainwater|wastewater",i](around:${radiusM},${lat},${lon});
  way["man_made"="water_pipe"](around:${radiusM},${lat},${lon});
  nwr["landuse"="reservoir"](around:${radiusM},${lat},${lon});
  nwr["water"="reservoir"](around:${radiusM},${lat},${lon});
  nwr["man_made"="reservoir_covered"](around:${radiusM},${lat},${lon});
  nwr["man_made"="water_tower"](around:${radiusM},${lat},${lon});
  nwr["man_made"="storage_tank"]["content"="water"](around:${radiusM},${lat},${lon});
  nwr["man_made"="pumping_station"](around:${radiusM},${lat},${lon});
  nwr["man_made"="water_works"](around:${radiusM},${lat},${lon});
  nwr["man_made"="wastewater_plant"](around:${radiusM},${lat},${lon});
  way["waterway"~"river|canal|stream|drain"](around:${radiusM},${lat},${lon});
  nwr["natural"="water"](around:${radiusM},${lat},${lon});
);
out body geom;
  `.trim()

  let elements: OsmElement[] = []
  let externalAvailable = false
  let errorMsg: string | undefined

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const resp = await axios.post<{ elements?: OsmElement[] }>(
        endpoint,
        `data=${encodeURIComponent(query)}`,
        { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 18_000, signal },
      )
      elements = resp.data.elements ?? []
      externalAvailable = true
      errorMsg = undefined
      break
    } catch (err) {
      if (axios.isCancel(err)) throw err
      errorMsg = err instanceof Error ? err.message : 'Overpass API unavailable'
    }
  }

  const features = normalizeOverpass(elements).slice(0, MAX_OSM_FEATURES)
  const categories: RealInfraCategory[] = [
    'water_pipeline',
    'reservoir',
    'pumping_station',
    'treatment_plant',
    'water_body',
  ]

  const provenance: LayerProvenance[] = categories.map((cat) => {
    const count = features.filter((f) => f.properties.category === cat).length
    return {
      layer: cat,
      source: 'OpenStreetMap Overpass API',
      isReal: true,
      available: externalAvailable && count > 0,
      featureCount: count,
      note: !externalAvailable
        ? 'External Overpass API unavailable'
        : count === 0
          ? 'No mapped features in OpenStreetMap for this area'
          : undefined,
    }
  })

  const result: RealWaterInfrastructure = {
    center: [lon, lat],
    radiusM,
    fetchedAt: new Date().toISOString(),
    source: 'OpenStreetMap Overpass API',
    externalAvailable,
    error: errorMsg,
    features,
    provenance,
  }

  if (externalAvailable) setCached(cacheKey, result)
  return result
}
