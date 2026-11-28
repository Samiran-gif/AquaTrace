import { useEffect, useRef, useState } from 'react'
import { Map as MapLibreMap, NavigationControl, ScaleControl, LngLatBounds, setWorkerUrl, type GeoJSONSource, type MapMouseEvent, type StyleSpecification, type ErrorEvent } from 'maplibre-gl'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { FeatureCollection, Feature, Point, LineString, Polygon } from 'geojson'
import type { Asset, Incident, Pipeline, WaterloggingHotspot, Zone } from '../../types'

setWorkerUrl(maplibreWorkerUrl)

/**
 * Basemap. Uses an open vector style (no API key). If it fails to load, the map falls back
 * to a plain neutral background with the prototype network still drawn.
 */
const BASEMAP_STYLE = 'https://tiles.openfreemap.org/styles/positron'

const FALLBACK_STYLE: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#eef2ef' } }],
}

export const MAP_COLORS = {
  normal: '#26966d',
  warning: '#d69a3b',
  critical: '#d45b50',
  zone: '#258a91',
  info: '#468db5',
  text: '#142d30',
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

/** Single center of the prototype city, used as the reset view. */
export const CITY_CENTER: [number, number] = [77.58, 12.96]
export const CITY_ZOOM = 12.4

const ASSET_LAYER_BY_TYPE: Record<Asset['type'], keyof MapLayerState> = {
  junction: 'junctions',
  valve: 'valves',
  pump: 'pumps',
  reservoir: 'reservoirs',
  sensor: 'sensors',
}

const toFeatureCollection = <G extends Point | LineString | Polygon>(features: Feature<G>[]): FeatureCollection<G> => ({
  type: 'FeatureCollection',
  features,
})

/** Builds GeoJSON sources per category. Separate sources keep layer updates cheap. */
function buildSources(data: MapData, selectedId: string | null) {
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
      properties: { id: asset.id, name: asset.name, type: asset.type, status: asset.status, selected: asset.id === selectedId ? 1 : 0 },
      geometry: { type: 'Point', coordinates: asset.coordinates },
    })),
  )

  const incidents = toFeatureCollection<Point>(
    data.incidents
      .filter((incident) => incident.status !== 'verified')
      .map((incident) => ({
        type: 'Feature',
        properties: { id: incident.id, title: incident.title, severity: incident.severity, selected: incident.id === selectedId ? 1 : 0 },
        geometry: { type: 'Point', coordinates: incident.coordinates },
      })),
  )

  const hotspots = toFeatureCollection<Point>(
    data.hotspots.map((hotspot) => ({
      type: 'Feature',
      properties: { id: hotspot.id, name: hotspot.name, risk: hotspot.risk, selected: hotspot.id === selectedId ? 1 : 0 },
      geometry: { type: 'Point', coordinates: hotspot.coordinates },
    })),
  )

  return { zones, pipelines, assets, incidents, hotspots }
}

const ASSET_COLORS: [string, string][] = [
  ['junction', '#468db5'],
  ['valve', '#1e4143'],
  ['pump', '#258a91'],
  ['reservoir', '#142d30'],
  ['sensor', '#718078'],
]

function addLayers(map: MapLibreMap) {
  map.addSource('zones', { type: 'geojson', data: toFeatureCollection([]) })
  map.addSource('pipelines', { type: 'geojson', data: toFeatureCollection([]) })
  map.addSource('assets', { type: 'geojson', data: toFeatureCollection([]) })
  map.addSource('incidents', { type: 'geojson', data: toFeatureCollection([]) })
  map.addSource('hotspots', { type: 'geojson', data: toFeatureCollection([]) })

  map.addLayer({
    id: 'zones-fill',
    type: 'fill',
    source: 'zones',
    paint: { 'fill-color': MAP_COLORS.zone, 'fill-opacity': 0.06 },
  })
  map.addLayer({
    id: 'zones-line',
    type: 'line',
    source: 'zones',
    paint: { 'line-color': MAP_COLORS.zone, 'line-width': 1.5, 'line-dasharray': [2, 2] },
  })
  map.addLayer({
    id: 'pipelines-line',
    type: 'line',
    source: 'pipelines',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': [
        'match',
        ['get', 'status'],
        'critical',
        MAP_COLORS.critical,
        'warning',
        MAP_COLORS.warning,
        MAP_COLORS.normal,
      ],
      'line-width': ['case', ['==', ['get', 'selected'], 1], 6, 3.5],
    },
  })
  map.addLayer({
    id: 'hotspots-circle',
    type: 'circle',
    source: 'hotspots',
    paint: {
      'circle-radius': 14,
      'circle-color': [
        'match',
        ['get', 'risk'],
        'critical',
        MAP_COLORS.critical,
        'high',
        MAP_COLORS.critical,
        'medium',
        MAP_COLORS.warning,
        MAP_COLORS.info,
      ],
      'circle-opacity': 0.25,
      'circle-stroke-width': 1,
      'circle-stroke-color': MAP_COLORS.critical,
    },
  })

  const colorExpression: unknown[] = ['match', ['get', 'type']]
  ASSET_COLORS.forEach(([type, color]) => colorExpression.push(type, color))
  colorExpression.push('#718078')

  map.addLayer({
    id: 'assets-circle',
    type: 'circle',
    source: 'assets',
    paint: {
      'circle-radius': ['case', ['==', ['get', 'selected'], 1], 9, 6],
      'circle-color': colorExpression as never,
      'circle-stroke-width': 2,
      'circle-stroke-color': '#ffffff',
    },
  })

  map.addLayer({
    id: 'incidents-circle',
    type: 'circle',
    source: 'incidents',
    paint: {
      'circle-radius': ['case', ['==', ['get', 'selected'], 1], 10, 7],
      'circle-color': MAP_COLORS.critical,
      'circle-stroke-width': 2,
      'circle-stroke-color': '#ffffff',
    },
  })
}

export interface CityMapProps {
  data: MapData
  layers: MapLayerState
  selectedId: string | null
  focusZoneId: string | null
  onSelect: (id: string | null) => void
  /** Requested reset counter; incrementing it resets the view. */
  resetToken: number
  interactive?: boolean
  className?: string
}

/**
 * Interactive MapLibre map. Sources and layers are created once; data and visibility are
 * updated through setData / setLayoutProperty so React re-renders don't rebuild the map.
 */
export function CityMap({ data, layers, selectedId, focusZoneId, onSelect, resetToken, interactive = true, className = '' }: CityMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const readyRef = useRef(false)
  const onSelectRef = useRef(onSelect)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    onSelectRef.current = onSelect
  }, [onSelect])

  // Map lifecycle: create once, remove on unmount.
  useEffect(() => {
    if (!containerRef.current) return
    let map: MapLibreMap
    try {
      map = new MapLibreMap({
        container: containerRef.current,
        style: BASEMAP_STYLE,
        center: CITY_CENTER,
        zoom: CITY_ZOOM,
        attributionControl: { compact: true },
        interactive,
      })
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Map failed to start.')
      return
    }
    mapRef.current = map
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    map.addControl(new ScaleControl({ maxWidth: 120 }), 'bottom-left')

    const handleError = (event: ErrorEvent) => {
      // Basemap tile/style failures should not break the network layers.
      console.warn('[AquaTrace map] basemap issue:', event.error.message)
    }
    map.on('error', handleError)

    const handleStyleFailure = () => {
      // If the remote style never loads, switch to the offline fallback style.
      map.setStyle(FALLBACK_STYLE)
    }
    const fallbackTimer = window.setTimeout(() => {
      if (!map.isStyleLoaded()) handleStyleFailure()
    }, 8000)

    const handleLoad = () => {
      window.clearTimeout(fallbackTimer)
      addLayers(map)
      readyRef.current = true
      applyData(map, data, selectedId)
      applyLayerVisibility(map, layers)
    }
    map.on('load', handleLoad)

    const handleClick = (event: MapMouseEvent) => {
      const features = map.queryRenderedFeatures(event.point, { layers: ['assets-circle', 'incidents-circle', 'pipelines-line', 'hotspots-circle'] })
      const top = features[0]
      onSelectRef.current(top ? String(top.properties?.id ?? '') || null : null)
    }
    map.on('click', handleClick)

    const handlePointer = (enter: boolean) => () => {
      map.getCanvas().style.cursor = enter ? 'pointer' : ''
    }
    const pointerEnter = handlePointer(true)
    const pointerLeave = handlePointer(false)
    for (const layer of ['assets-circle', 'incidents-circle', 'pipelines-line', 'hotspots-circle']) {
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
    // The map is created once; props are synced in the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Data sync
  useEffect(() => {
    const map = mapRef.current
    if (!map || !readyRef.current) return
    applyData(map, data, selectedId)
  }, [data, selectedId])

  // Layer visibility sync
  useEffect(() => {
    const map = mapRef.current
    if (!map || !readyRef.current) return
    applyLayerVisibility(map, layers)
  }, [layers])

  // Zone focus
  useEffect(() => {
    const map = mapRef.current
    if (!map || !focusZoneId) return
    const zone = data.zones.find((item) => item.id === focusZoneId)
    if (!zone) return
    const bounds = new LngLatBounds()
    zone.ring.forEach((coordinate) => bounds.extend(coordinate))
    map.fitBounds(bounds, { padding: 60, duration: 600 })
  }, [focusZoneId, data.zones])

  // Reset view
  useEffect(() => {
    if (resetToken === 0) return
    mapRef.current?.easeTo({ center: CITY_CENTER, zoom: CITY_ZOOM, duration: 500 })
  }, [resetToken])

  if (loadError) {
    return (
      <div className={`flex items-center justify-center rounded bg-bg text-muted ${className}`}>
        Map could not start: {loadError}
      </div>
    )
  }

  return <div ref={containerRef} className={`relative min-h-[320px] w-full overflow-hidden rounded ${className}`} role="region" aria-label="City water network map" />
}

function applyData(map: MapLibreMap, data: MapData, selectedId: string | null) {
  const sources = buildSources(data, selectedId)
  ;(map.getSource('zones') as GeoJSONSource | undefined)?.setData(sources.zones)
  ;(map.getSource('pipelines') as GeoJSONSource | undefined)?.setData(sources.pipelines)
  ;(map.getSource('assets') as GeoJSONSource | undefined)?.setData(sources.assets)
  ;(map.getSource('incidents') as GeoJSONSource | undefined)?.setData(sources.incidents)
  ;(map.getSource('hotspots') as GeoJSONSource | undefined)?.setData(sources.hotspots)
}

function applyLayerVisibility(map: MapLibreMap, layers: MapLayerState) {
  const setVisible = (layerId: string, visible: boolean) => {
    if (map.getLayer(layerId)) map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none')
  }
  setVisible('zones-fill', layers.zones)
  setVisible('zones-line', layers.zones)
  setVisible('pipelines-line', layers.pipelines)
  setVisible('hotspots-circle', layers.hotspots)
  setVisible('incidents-circle', layers.incidents)
  setVisible('assets-circle', true)
  // Asset category visibility uses a filter over the single assets source.
  const visibleTypes = (Object.keys(ASSET_LAYER_BY_TYPE) as Asset['type'][]).filter((type) => layers[ASSET_LAYER_BY_TYPE[type]])
  if (map.getLayer('assets-circle')) {
    map.setFilter('assets-circle', ['in', ['get', 'type'], ['literal', visibleTypes]])
  }
}

export function MapLegend() {
  const items = [
    { label: 'Normal pipeline', color: MAP_COLORS.normal, kind: 'line' },
    { label: 'Warning pipeline', color: MAP_COLORS.warning, kind: 'line' },
    { label: 'Critical pipeline', color: MAP_COLORS.critical, kind: 'line' },
    { label: 'Incident', color: MAP_COLORS.critical, kind: 'dot' },
    { label: 'Waterlogging hotspot', color: MAP_COLORS.critical, kind: 'ring' },
    { label: 'Zone boundary (prototype)', color: MAP_COLORS.zone, kind: 'dash' },
  ] as const
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-muted">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          {item.kind === 'line' && <span className="h-0.5 w-4 rounded" style={{ background: item.color }} />}
          {item.kind === 'dot' && <span className="size-2.5 rounded-full" style={{ background: item.color }} />}
          {item.kind === 'ring' && <span className="size-3 rounded-full border-2" style={{ borderColor: item.color }} />}
          {item.kind === 'dash' && <span className="h-0 w-4 border-t border-dashed" style={{ borderColor: item.color }} />}
          {item.label}
        </li>
      ))}
    </ul>
  )
}

export type { Feature }
