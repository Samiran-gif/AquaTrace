import { useEffect, useRef, useState } from 'react'
import {
  Map as MapLibreMap,
  NavigationControl,
  ScaleControl,
  LngLatBounds,
  setWorkerUrl,
  type GeoJSONSource,
  type MapMouseEvent,
  type StyleSpecification,
  type ErrorEvent,
} from 'maplibre-gl'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { FeatureCollection, Feature, Point, LineString, Polygon } from 'geojson'
import type { Asset, Incident, Pipeline, WaterloggingHotspot, Zone } from '../../types'
import type { RealInfraFeature } from '../../services/geoService'

setWorkerUrl(maplibreWorkerUrl)

const BASEMAP_STYLE = 'https://tiles.openfreemap.org/styles/positron'
const SATELLITE_TILE_URL =
  import.meta.env.VITE_SATELLITE_TILE_URL ??
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'

const FALLBACK_STYLE: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#081214' } }],
}

export const MAP_COLORS = {
  normal: '#26966d',
  warning: '#d69a3b',
  critical: '#d45b50',
  zone: '#258a91',
  info: '#468db5',
  text: '#142d30',
  cyan: '#22d3ee',
  electricBlue: '#38bdf8',
  treatment: '#34d399',
}

export interface MapData {
  zones: Zone[]
  pipelines: Pipeline[]
  assets: Asset[]
  incidents: Incident[]
  hotspots: WaterloggingHotspot[]
}

export interface MapLayerState {
  zones: boolean
  pipelines: boolean
  junctions: boolean
  valves: boolean
  pumps: boolean
  reservoirs: boolean
  sensors: boolean
  incidents: boolean
  hotspots: boolean
}

export const DEFAULT_LAYERS: MapLayerState = {
  zones: true,
  pipelines: true,
  junctions: true,
  valves: true,
  pumps: true,
  reservoirs: true,
  sensors: true,
  incidents: true,
  hotspots: true,
}

export interface DigitalTwinLayerState {
  satelliteView: boolean
  streetView: boolean
  buildings3d: boolean
  waterPipelines: boolean
  reservoirs: boolean
  pumpingStations: boolean
  treatmentPlants: boolean
  waterBodies: boolean
  leakageDetection: boolean
  waterloggingRisk: boolean
  supplyZones: boolean
  userLocation: boolean
  simulatedDemo: boolean
}

export const DEFAULT_TWIN_LAYERS: DigitalTwinLayerState = {
  satelliteView: true,
  streetView: true,
  buildings3d: true,
  waterPipelines: true,
  reservoirs: true,
  pumpingStations: true,
  treatmentPlants: true,
  waterBodies: true,
  leakageDetection: false,
  waterloggingRisk: false,
  supplyZones: false,
  userLocation: true,
  simulatedDemo: false,
}

export const CITY_CENTER: [number, number] = [77.58, 12.96]
export const CITY_ZOOM = 12.4

const ASSET_LAYER_BY_TYPE: Record<Asset['type'], keyof MapLayerState> = {
  junction: 'junctions',
  valve: 'valves',
  pump: 'pumps',
  reservoir: 'reservoirs',
  sensor: 'sensors',
}

const toFeatureCollection = <G extends Point | LineString | Polygon>(
  features: Feature<G>[],
): FeatureCollection<G> => ({
  type: 'FeatureCollection',
  features,
})

function buildSimSources(data: MapData, selectedId: string | null) {
  const zones = toFeatureCollection<Polygon>(
    data.zones.map((zone) => ({
      type: 'Feature',
      properties: { id: zone.id, name: zone.name },
      geometry: { type: 'Polygon', coordinates: [zone.ring] },
    })),
  )

  const pipelines = toFeatureCollection<LineString>(
    data.pipelines.map((pipeline) => ({
      type: 'Feature',
      properties: { id: pipeline.id, status: pipeline.status, selected: pipeline.id === selectedId ? 1 : 0 },
      geometry: { type: 'LineString', coordinates: pipeline.coordinates },
    })),
  )

  const assets = toFeatureCollection<Point>(
    data.assets.map((asset) => ({
      type: 'Feature',
      properties: {
        id: asset.id,
        name: asset.name,
        type: asset.type,
        status: asset.status,
        selected: asset.id === selectedId ? 1 : 0,
      },
      geometry: { type: 'Point', coordinates: asset.coordinates },
    })),
  )

  const incidents = toFeatureCollection<Point>(
    data.incidents
      .filter((incident) => incident.status !== 'verified')
      .map((incident) => ({
        type: 'Feature',
        properties: {
          id: incident.id,
          title: incident.title,
          severity: incident.severity,
          selected: incident.id === selectedId ? 1 : 0,
        },
        geometry: { type: 'Point', coordinates: incident.coordinates },
      })),
  )

  const hotspots = toFeatureCollection<Point>(
    data.hotspots.map((hotspot) => ({
      type: 'Feature',
      properties: {
        id: hotspot.id,
        name: hotspot.name,
        risk: hotspot.risk,
        selected: hotspot.id === selectedId ? 1 : 0,
      },
      geometry: { type: 'Point', coordinates: hotspot.coordinates },
    })),
  )

  return { zones, pipelines, assets, incidents, hotspots }
}

function buildRealSources(features: RealInfraFeature[], selectedId: string | null): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: features.map((f) => ({
      ...f,
      properties: {
        ...f.properties,
        selected: f.properties.id === selectedId ? 1 : 0,
      },
    })),
  }
}

function addSatelliteAnd3DLayers(map: MapLibreMap) {
  // Add Esri World Imagery satellite raster layer beneath vector labels/roads
  if (!map.getSource('satellite-imagery')) {
    map.addSource('satellite-imagery', {
      type: 'raster',
      tiles: [SATELLITE_TILE_URL],
      tileSize: 256,
      attribution: 'Tiles © Esri — Maxar, Earthstar Geographics, GIS User Community',
    })

    const firstSymbolOrRoad = map
      .getStyle()
      .layers?.find((l) => l.type === 'symbol' || l.id.includes('road') || l.id.includes('highway'))?.id

    map.addLayer(
      {
        id: 'satellite-imagery-layer',
        type: 'raster',
        source: 'satellite-imagery',
        paint: {
          'raster-opacity': 1,
          'raster-brightness-max': 0.82,
          'raster-contrast': 0.14,
          'raster-saturation': -0.1,
        },
      },
      firstSymbolOrRoad,
    )
  }

  // Add 3D building extrusions if OpenMapTiles vector source is present
  const hasVectorSource = Boolean(map.getSource('openmaptiles'))
  if (hasVectorSource && !map.getLayer('buildings-3d')) {
    const firstSymbol = map.getStyle().layers?.find((l) => l.type === 'symbol')?.id
    map.addLayer(
      {
        id: 'buildings-3d',
        type: 'fill-extrusion',
        source: 'openmaptiles',
        'source-layer': 'building',
        minzoom: 12.5,
        paint: {
          'fill-extrusion-color': '#122c31',
          'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 12],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': 0.78,
        },
      },
      firstSymbol,
    )
  }
}

function addNetworkLayers(map: MapLibreMap) {
  const empty: FeatureCollection = { type: 'FeatureCollection', features: [] }

  // Simulated demo sources
  map.addSource('zones', { type: 'geojson', data: empty })
  map.addSource('pipelines', { type: 'geojson', data: empty })
  map.addSource('assets', { type: 'geojson', data: empty })
  map.addSource('incidents', { type: 'geojson', data: empty, cluster: true, clusterMaxZoom: 13, clusterRadius: 42 })
  map.addSource('hotspots', { type: 'geojson', data: empty })

  // Real-world OSM + User location + Flow particle sources
  map.addSource('osm-infra', { type: 'geojson', data: empty })
  map.addSource('flow-particles', { type: 'geojson', data: empty })
  map.addSource('user-location', { type: 'geojson', data: empty })

  // 1. Simulated supply zones
  map.addLayer({ id: 'zones-fill', type: 'fill', source: 'zones', paint: { 'fill-color': MAP_COLORS.zone, 'fill-opacity': 0.1 } })
  map.addLayer({ id: 'zones-line', type: 'line', source: 'zones', paint: { 'line-color': MAP_COLORS.zone, 'line-width': 1.5, 'line-opacity': 0.65 } })

  // 2. Real OSM water bodies
  map.addLayer({
    id: 'osm-water-bodies-fill',
    type: 'fill',
    source: 'osm-infra',
    filter: ['all', ['==', ['get', 'category'], 'water_body'], ['==', ['geometry-type'], 'Polygon']],
    paint: { 'fill-color': '#0284c7', 'fill-opacity': 0.35 },
  })
  map.addLayer({
    id: 'osm-water-bodies-line',
    type: 'line',
    source: 'osm-infra',
    filter: ['all', ['==', ['get', 'category'], 'water_body'], ['==', ['geometry-type'], 'LineString']],
    paint: { 'line-color': '#0ea5e9', 'line-width': 2.5, 'line-opacity': 0.75 },
  })

  // 3. Real OSM reservoirs
  map.addLayer({
    id: 'osm-reservoirs-fill',
    type: 'fill',
    source: 'osm-infra',
    filter: ['all', ['==', ['get', 'category'], 'reservoir'], ['==', ['geometry-type'], 'Polygon']],
    paint: { 'fill-color': '#38bdf8', 'fill-opacity': 0.32 },
  })
  map.addLayer({
    id: 'osm-reservoirs-outline',
    type: 'line',
    source: 'osm-infra',
    filter: ['all', ['==', ['get', 'category'], 'reservoir'], ['==', ['geometry-type'], 'Polygon']],
    paint: { 'line-color': '#7dd3fc', 'line-width': 2 },
  })

  // 4. Real OSM water pipelines (glow + core)
  map.addLayer({
    id: 'osm-pipelines-glow',
    type: 'line',
    source: 'osm-infra',
    filter: ['all', ['==', ['get', 'category'], 'water_pipeline'], ['==', ['geometry-type'], 'LineString']],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': MAP_COLORS.cyan, 'line-width': ['case', ['==', ['get', 'selected'], 1], 12, 8], 'line-opacity': 0.25 },
  })
  map.addLayer({
    id: 'osm-pipelines-line',
    type: 'line',
    source: 'osm-infra',
    filter: ['all', ['==', ['get', 'category'], 'water_pipeline'], ['==', ['geometry-type'], 'LineString']],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': ['case', ['==', ['get', 'selected'], 1], '#ffffff', MAP_COLORS.cyan],
      'line-width': ['case', ['==', ['get', 'selected'], 1], 4.5, 2.8],
    },
  })

  // 5. Simulated pipelines (clearly distinct status colors)
  map.addLayer({
    id: 'pipelines-line',
    type: 'line',
    source: 'pipelines',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-width': ['case', ['==', ['get', 'selected'], 1], 6, 3.5],
      'line-color': ['match', ['get', 'status'], 'critical', MAP_COLORS.critical, 'warning', MAP_COLORS.warning, MAP_COLORS.normal],
      'line-opacity': 0.9,
    },
  })

  // 6. Animated flow particles along active pipelines
  map.addLayer({
    id: 'flow-particles-layer',
    type: 'circle',
    source: 'flow-particles',
    paint: {
      'circle-radius': 3.2,
      'circle-color': '#ecfeff',
      'circle-stroke-width': 2,
      'circle-stroke-color': MAP_COLORS.cyan,
      'circle-opacity': 0.95,
    },
  })

  // 7. Simulated waterlogging hotspots
  map.addLayer({
    id: 'hotspots-circle',
    type: 'circle',
    source: 'hotspots',
    paint: {
      'circle-radius': ['case', ['==', ['get', 'selected'], 1], 16, 13],
      'circle-color': ['match', ['get', 'risk'], 'high', MAP_COLORS.critical, 'critical', MAP_COLORS.critical, 'medium', MAP_COLORS.warning, MAP_COLORS.info],
      'circle-opacity': 0.35,
      'circle-stroke-width': 1.5,
      'circle-stroke-color': '#f5f8f6',
    },
  })

  // 8. Real OSM point nodes (reservoirs, pumping stations, treatment plants)
  map.addLayer({
    id: 'osm-reservoirs-point',
    type: 'circle',
    source: 'osm-infra',
    filter: ['all', ['==', ['get', 'category'], 'reservoir'], ['==', ['geometry-type'], 'Point']],
    paint: {
      'circle-radius': ['case', ['==', ['get', 'selected'], 1], 10, 7],
      'circle-color': MAP_COLORS.electricBlue,
      'circle-stroke-width': 2,
      'circle-stroke-color': '#0b1719',
    },
  })
  map.addLayer({
    id: 'osm-pumps-point',
    type: 'circle',
    source: 'osm-infra',
    filter: ['==', ['get', 'category'], 'pumping_station'],
    paint: {
      'circle-radius': ['case', ['==', ['get', 'selected'], 1], 10, 7.5],
      'circle-color': MAP_COLORS.cyan,
      'circle-stroke-width': 2,
      'circle-stroke-color': '#0b1719',
    },
  })
  map.addLayer({
    id: 'osm-treatment-point',
    type: 'circle',
    source: 'osm-infra',
    filter: ['==', ['get', 'category'], 'treatment_plant'],
    paint: {
      'circle-radius': ['case', ['==', ['get', 'selected'], 1], 10, 7.5],
      'circle-color': MAP_COLORS.treatment,
      'circle-stroke-width': 2,
      'circle-stroke-color': '#0b1719',
    },
  })

  // 9. Simulated assets & clustered incidents
  map.addLayer({
    id: 'assets-circle',
    type: 'circle',
    source: 'assets',
    paint: {
      'circle-radius': ['case', ['==', ['get', 'selected'], 1], 9, 6],
      'circle-color': ['match', ['get', 'status'], 'critical', MAP_COLORS.critical, 'warning', MAP_COLORS.warning, MAP_COLORS.info],
      'circle-stroke-width': 1.5,
      'circle-stroke-color': '#ffffff',
    },
  })

  map.addLayer({
    id: 'incidents-clusters',
    type: 'circle',
    source: 'incidents',
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': MAP_COLORS.critical,
      'circle-radius': 14,
      'circle-stroke-width': 2,
      'circle-stroke-color': '#ffffff',
    },
  })
  map.addLayer({
    id: 'incidents-cluster-count',
    type: 'symbol',
    source: 'incidents',
    filter: ['has', 'point_count'],
    layout: { 'text-field': '{point_count_abbreviated}', 'text-size': 11 },
    paint: { 'text-color': '#ffffff' },
  })
  map.addLayer({
    id: 'incidents-circle',
    type: 'circle',
    source: 'incidents',
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-radius': ['case', ['==', ['get', 'selected'], 1], 10, 7],
      'circle-color': MAP_COLORS.critical,
      'circle-stroke-width': 2,
      'circle-stroke-color': '#ffffff',
    },
  })

  // 10. Animated "You Are Here" marker
  map.addLayer({
    id: 'user-location-halo',
    type: 'circle',
    source: 'user-location',
    paint: {
      'circle-radius': 18,
      'circle-color': MAP_COLORS.cyan,
      'circle-opacity': 0.28,
      'circle-stroke-width': 1.5,
      'circle-stroke-color': MAP_COLORS.cyan,
      'circle-stroke-opacity': 0.7,
    },
  })
  map.addLayer({
    id: 'user-location-dot',
    type: 'circle',
    source: 'user-location',
    paint: {
      'circle-radius': 7,
      'circle-color': MAP_COLORS.cyan,
      'circle-stroke-width': 2.5,
      'circle-stroke-color': '#ffffff',
    },
  })
  map.addLayer({
    id: 'user-location-label',
    type: 'symbol',
    source: 'user-location',
    layout: {
      'text-field': 'You are here',
      'text-size': 11,
      'text-offset': [0, 1.5],
      'text-anchor': 'top',
    },
    paint: {
      'text-color': '#ecfeff',
      'text-halo-color': '#081214',
      'text-halo-width': 1.5,
    },
  })
}

function applyLayerVisibility(
  map: MapLibreMap,
  layers: MapLayerState,
  twinLayers?: DigitalTwinLayerState,
) {
  const show = (id: string, visible: boolean) => {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none')
  }

  if (twinLayers) {
    // Basemap layers: Satellite vs Street View
    show('satellite-imagery-layer', twinLayers.satelliteView)
    show('buildings-3d', twinLayers.buildings3d)

    // Hide opaque landcover/background polygons when satellite is active so satellite imagery shows through
    const styleLayers = map.getStyle()?.layers ?? []
    for (const l of styleLayers) {
      if (l.id === 'background' || l.id.startsWith('landcover') || l.id.startsWith('landuse') || l.id === 'park') {
        show(l.id, !twinLayers.satelliteView && twinLayers.streetView)
      } else if (l.id.startsWith('road') || l.id.startsWith('highway') || l.id.startsWith('bridge') || l.id.startsWith('tunnel') || l.id.startsWith('place') || l.id.startsWith('label')) {
        show(l.id, twinLayers.streetView)
      }
    }

    // Real OSM water infrastructure layers
    show('osm-pipelines-glow', twinLayers.waterPipelines)
    show('osm-pipelines-line', twinLayers.waterPipelines)
    show('flow-particles-layer', twinLayers.waterPipelines || twinLayers.simulatedDemo)
    show('osm-reservoirs-fill', twinLayers.reservoirs)
    show('osm-reservoirs-outline', twinLayers.reservoirs)
    show('osm-reservoirs-point', twinLayers.reservoirs)
    show('osm-pumps-point', twinLayers.pumpingStations)
    show('osm-treatment-point', twinLayers.treatmentPlants)
    show('osm-water-bodies-fill', twinLayers.waterBodies)
    show('osm-water-bodies-line', twinLayers.waterBodies)

    // Simulated demo layers
    show('zones-fill', twinLayers.supplyZones)
    show('zones-line', twinLayers.supplyZones)
    show('pipelines-line', twinLayers.simulatedDemo)
    show('assets-circle', twinLayers.simulatedDemo)
    show('incidents-clusters', twinLayers.leakageDetection)
    show('incidents-cluster-count', twinLayers.leakageDetection)
    show('incidents-circle', twinLayers.leakageDetection)
    show('hotspots-circle', twinLayers.waterloggingRisk)

    // User Location
    show('user-location-halo', twinLayers.userLocation)
    show('user-location-dot', twinLayers.userLocation)
    show('user-location-label', twinLayers.userLocation)
    return
  }

  // Legacy CityMapPreview mode
  show('satellite-imagery-layer', false)
  show('buildings-3d', false)
  show('osm-pipelines-glow', false)
  show('osm-pipelines-line', false)
  show('flow-particles-layer', false)
  show('osm-reservoirs-fill', false)
  show('osm-reservoirs-outline', false)
  show('osm-reservoirs-point', false)
  show('osm-pumps-point', false)
  show('osm-treatment-point', false)
  show('osm-water-bodies-fill', false)
  show('osm-water-bodies-line', false)
  show('user-location-halo', false)
  show('user-location-dot', false)
  show('user-location-label', false)

  show('zones-fill', layers.zones)
  show('zones-line', layers.zones)
  show('pipelines-line', layers.pipelines)
  show('incidents-clusters', layers.incidents)
  show('incidents-cluster-count', layers.incidents)
  show('incidents-circle', layers.incidents)
  show('hotspots-circle', layers.hotspots)

  const enabledTypes = (Object.keys(ASSET_LAYER_BY_TYPE) as Asset['type'][]).filter(
    (type) => layers[ASSET_LAYER_BY_TYPE[type]],
  )
  if (map.getLayer('assets-circle')) {
    map.setFilter('assets-circle', ['in', ['get', 'type'], ['literal', enabledTypes]])
  }
}

interface CityMapProps {
  data: MapData
  layers: MapLayerState
  selectedId: string | null
  focusZoneId: string | null
  onSelect: (id: string | null) => void
  resetToken: number
  interactive?: boolean
  className?: string
  // Digital Twin extensions (optional so CityMapPreview continues to work unchanged)
  twinLayers?: DigitalTwinLayerState
  realFeatures?: RealInfraFeature[]
  onSelectRealFeature?: (feature: RealInfraFeature | null) => void
  userLocation?: { lat: number; lon: number } | null
  flyToTarget?: { lat: number; lon: number; zoom?: number; pitch?: number; token: number } | null
  pitchDeg?: number
}

export function CityMap({
  data,
  layers,
  selectedId,
  focusZoneId,
  onSelect,
  resetToken,
  interactive = true,
  className = '',
  twinLayers,
  realFeatures = [],
  onSelectRealFeature,
  userLocation,
  flyToTarget,
  pitchDeg,
}: CityMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const readyRef = useRef(false)
  const onSelectRef = useRef(onSelect)
  const onSelectRealRef = useRef(onSelectRealFeature)
  const realFeaturesRef = useRef(realFeatures)
  const lastFocusedZoneRef = useRef<string | null>(null)
  const lastFlyTokenRef = useRef<number>(0)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    onSelectRef.current = onSelect
    onSelectRealRef.current = onSelectRealFeature
    realFeaturesRef.current = realFeatures
  }, [onSelect, onSelectRealFeature, realFeatures])

  useEffect(() => {
    if (!containerRef.current) return
    let map: MapLibreMap
    // In Digital Twin mode, start at neutral global view until real geolocation or manual search sets a location.
    const initialCenter: [number, number] = flyToTarget
      ? [flyToTarget.lon, flyToTarget.lat]
      : twinLayers
        ? [20, 18]
        : CITY_CENTER
    const initialZoom = flyToTarget?.zoom ?? (twinLayers ? 1.6 : CITY_ZOOM)

    try {
      map = new MapLibreMap({
        container: containerRef.current,
        style: BASEMAP_STYLE,
        center: initialCenter,
        zoom: initialZoom,
        pitch: pitchDeg ?? 0,
        attributionControl: { compact: true },
        interactive,
      })
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Map failed to start.')
      return
    }

    mapRef.current = map
    if (interactive) {
      map.addControl(new NavigationControl({ showCompass: true, visualizePitch: true }), 'top-right')
    }
    map.addControl(new ScaleControl({ maxWidth: 120 }), 'bottom-left')

    const handleError = (event: ErrorEvent) => {
      console.warn('[AquaTrace map] basemap issue:', event.error?.message ?? 'Unknown map error')
    }
    map.on('error', handleError)

    const fallbackTimer = window.setTimeout(() => {
      if (!map.isStyleLoaded()) map.setStyle(FALLBACK_STYLE)
    }, 8000)

    const handleLoad = () => {
      window.clearTimeout(fallbackTimer)
      addSatelliteAnd3DLayers(map)
      addNetworkLayers(map)
      readyRef.current = true
      applyAllData(map, data, realFeaturesRef.current, selectedId, userLocation)
      applyLayerVisibility(map, layers, twinLayers)
    }
    map.on('load', handleLoad)

    const interactiveLayers = [
      'osm-pipelines-line',
      'osm-reservoirs-point',
      'osm-pumps-point',
      'osm-treatment-point',
      'assets-circle',
      'incidents-circle',
      'pipelines-line',
      'hotspots-circle',
    ]

    const handleClick = (event: MapMouseEvent) => {
      const existingLayers = interactiveLayers.filter((id) => Boolean(map.getLayer(id)))
      const features = map.queryRenderedFeatures(event.point, { layers: existingLayers })
      const top = features[0]
      if (!top) {
        onSelectRef.current(null)
        onSelectRealRef.current?.(null)
        return
      }
      const id = String(top.properties?.id ?? '')
      if (id.startsWith('OSM-')) {
        const found = realFeaturesRef.current.find((f) => f.properties.id === id) ?? null
        onSelectRealRef.current?.(found)
        onSelectRef.current(id)
      } else {
        onSelectRealRef.current?.(null)
        onSelectRef.current(id || null)
      }
    }
    map.on('click', handleClick)

    const pointerEnter = () => {
      map.getCanvas().style.cursor = 'pointer'
    }
    const pointerLeave = () => {
      map.getCanvas().style.cursor = ''
    }
    for (const layer of interactiveLayers) {
      map.on('mouseenter', layer, pointerEnter)
      map.on('mouseleave', layer, pointerLeave)
    }

    return () => {
      window.clearTimeout(fallbackTimer)
      readyRef.current = false
      map.off('load', handleLoad)
      map.off('error', handleError)
      map.off('click', handleClick)
      map.remove()
      mapRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Sync GeoJSON data
  useEffect(() => {
    const map = mapRef.current
    if (!map || !readyRef.current) return
    applyAllData(map, data, realFeatures, selectedId, userLocation)
  }, [data, realFeatures, selectedId, userLocation])

  // Sync layer visibility
  useEffect(() => {
    const map = mapRef.current
    if (!map || !readyRef.current) return
    applyLayerVisibility(map, layers, twinLayers)
  }, [layers, twinLayers])

  // Fly to user/searched location when flyToTarget token increments
  useEffect(() => {
    const map = mapRef.current
    if (!map || !flyToTarget || flyToTarget.token === lastFlyTokenRef.current) return
    lastFlyTokenRef.current = flyToTarget.token
    map.flyTo({
      center: [flyToTarget.lon, flyToTarget.lat],
      zoom: flyToTarget.zoom ?? 13.8,
      pitch: flyToTarget.pitch ?? pitchDeg ?? 42,
      duration: 1100,
    })
  }, [flyToTarget, pitchDeg])

  // Update camera pitch when pitchDeg changes
  useEffect(() => {
    const map = mapRef.current
    if (!map || pitchDeg === undefined) return
    map.easeTo({ pitch: pitchDeg, duration: 450 })
  }, [pitchDeg])

  // Zone focus (only fitBounds when focusZoneId changes)
  useEffect(() => {
    const map = mapRef.current
    if (!focusZoneId) {
      lastFocusedZoneRef.current = null
      return
    }
    if (!map || lastFocusedZoneRef.current === focusZoneId) return
    const zone = data.zones.find((item) => item.id === focusZoneId)
    if (!zone) return
    lastFocusedZoneRef.current = focusZoneId
    const bounds = new LngLatBounds()
    zone.ring.forEach((coordinate) => bounds.extend(coordinate))
    map.fitBounds(bounds, { padding: 60, duration: 600 })
  }, [focusZoneId, data.zones])

  // Reset view
  useEffect(() => {
    if (resetToken === 0) return
    const target: [number, number] = flyToTarget
      ? [flyToTarget.lon, flyToTarget.lat]
      : twinLayers
        ? [20, 18]
        : CITY_CENTER
    const zoom = flyToTarget?.zoom ?? (twinLayers ? 1.6 : CITY_ZOOM)
    mapRef.current?.easeTo({ center: target, zoom, bearing: 0, pitch: 0, duration: 550 })
  }, [resetToken, flyToTarget, twinLayers])

  if (loadError) {
    return (
      <div className={`flex items-center justify-center rounded bg-bg text-muted ${className}`}>
        Map could not start: {loadError}
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      className={`relative min-h-[340px] w-full overflow-hidden rounded ${className}`}
      role="region"
      aria-label="City water network 3D digital twin map"
    />
  )
}

function applyAllData(
  map: MapLibreMap,
  data: MapData,
  realFeatures: RealInfraFeature[],
  selectedId: string | null,
  userLocation?: { lat: number; lon: number } | null,
) {
  const sim = buildSimSources(data, selectedId)
  ;(map.getSource('zones') as GeoJSONSource | undefined)?.setData(sim.zones)
  ;(map.getSource('pipelines') as GeoJSONSource | undefined)?.setData(sim.pipelines)
  ;(map.getSource('assets') as GeoJSONSource | undefined)?.setData(sim.assets)
  ;(map.getSource('incidents') as GeoJSONSource | undefined)?.setData(sim.incidents)
  ;(map.getSource('hotspots') as GeoJSONSource | undefined)?.setData(sim.hotspots)

  ;(map.getSource('osm-infra') as GeoJSONSource | undefined)?.setData(buildRealSources(realFeatures, selectedId))

  const userGeo: FeatureCollection<Point> = userLocation
    ? {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: { type: 'Point', coordinates: [userLocation.lon, userLocation.lat] },
          },
        ],
      }
    : { type: 'FeatureCollection', features: [] }
  ;(map.getSource('user-location') as GeoJSONSource | undefined)?.setData(userGeo)
}

export function MapLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-md border border-line bg-surface px-3.5 py-2 text-[12px]">
      <span className="font-medium text-deep">Legend:</span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-1 w-4 rounded bg-[#22d3ee]" /> OSM Pipeline (Real)
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block size-2.5 rounded-full bg-[#38bdf8]" /> Reservoir
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block size-2.5 rounded-full bg-[#22d3ee]" /> Pumping Station
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block size-2.5 rounded-full bg-[#34d399]" /> Treatment Plant
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block size-2.5 rounded-full border-2 border-white bg-[#22d3ee] shadow" /> You Are Here
      </span>
      <span className="flex items-center gap-1.5 text-muted">
        <span className="inline-block size-2.5 rounded-full bg-[#d45b50]" /> Simulated Alert
      </span>
    </div>
  )
}