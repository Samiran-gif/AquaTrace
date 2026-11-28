import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Compass, Crosshair, Layers, LocateFixed, Maximize2, Minimize2, Search, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  CityMap,
  DEFAULT_LAYERS,
  DEFAULT_TWIN_LAYERS,
  MapLegend,
  type DigitalTwinLayerState,
  type MapData,
} from '../../components/maps/CityMap'
import { useAssets, useHotspots, useIncidents, useLiveSyncStatus, usePipelines, useZones } from '../../hooks/useAquaData'
import { useGeoTwin } from '../../hooks/useGeoTwin'
import {
  Badge,
  EmptyState,
  ErrorState,
  IncidentStatusBadge,
  LoadingState,
  PageHeader,
  SeverityBadge,
  StatusBadge,
  errorMessage,
} from '../../components/ui'
import { useSelection, useZoneFilter } from '../../store/zoneStore'
import type { RealInfraFeature } from '../../services/geoService'
import type { Asset, Incident, Pipeline, WaterloggingHotspot } from '../../types'
import { formatDateTime, formatMeasure, formatOptional } from '../../utils/format'
import { useGlobalSearch } from '../../components/ui/GlobalTools'

const ASSET_TYPE_LABEL: Record<Asset['type'], string> = {
  junction: 'Junction',
  valve: 'Valve',
  pump: 'Pump',
  reservoir: 'Reservoir',
  sensor: 'Sensor',
}

const EMPTY_REAL_FEATURES: RealInfraFeature[] = []

interface LayerDef {
  key: keyof DigitalTwinLayerState
  label: string
  category?: string
  kind: 'basemap' | 'real' | 'simulated' | 'device'
}

const TWIN_LAYER_DEFS: LayerDef[] = [
  { key: 'satelliteView', label: 'Satellite View', kind: 'basemap' },
  { key: 'streetView', label: 'Standard Street View', kind: 'basemap' },
  { key: 'buildings3d', label: '3D Buildings', kind: 'basemap' },
  { key: 'waterPipelines', label: 'Water Pipelines', category: 'water_pipeline', kind: 'real' },
  { key: 'reservoirs', label: 'Reservoirs', category: 'reservoir', kind: 'real' },
  { key: 'pumpingStations', label: 'Pumping Stations', category: 'pumping_station', kind: 'real' },
  { key: 'treatmentPlants', label: 'Water Treatment Plants', category: 'treatment_plant', kind: 'real' },
  { key: 'waterBodies', label: 'Water Bodies', category: 'water_body', kind: 'real' },
  { key: 'leakageDetection', label: 'Leakage Detection', kind: 'simulated' },
  { key: 'waterloggingRisk', label: 'Waterlogging Risk', kind: 'simulated' },
  { key: 'supplyZones', label: 'Supply Distribution Zones', kind: 'simulated' },
  { key: 'simulatedDemo', label: 'Simulated Demo Network', kind: 'simulated' },
  { key: 'userLocation', label: 'User Location', kind: 'device' },
]

export default function NetworkPage() {
  const zones = useZones()
  const pipelines = usePipelines()
  const assets = useAssets()
  const incidents = useIncidents()
  const hotspots = useHotspots()
  const { lastUpdatedAt } = useLiveSyncStatus()
  const [searchParams, setSearchParams] = useSearchParams()

  const {
    geoStatus,
    geoMessage,
    userCoords,
    activeLocation,
    detectLocation,
    recenterToUser,
    runLocationSearch,
    selectSearchedPlace,
    searchResults,
    searching,
    searchError,
    realInfrastructure,
  } = useGeoTwin()

  const zoneId = useZoneFilter((state) => state.zoneId)
  const setZone = useZoneFilter((state) => state.setZone)
  const selectedId = useSelection((state) => state.selectedId)
  const select = useSelection((state) => state.select)

  const [twinLayers, setTwinLayers] = useState<DigitalTwinLayerState>(DEFAULT_TWIN_LAYERS)
  const [selectedRealFeature, setSelectedRealFeature] = useState<RealInfraFeature | null>(null)
  const [locationInput, setLocationInput] = useState('')
  const [infraQuery, setInfraQuery] = useState('')
  const [resetToken, setResetToken] = useState(0)
  const [fullscreen, setFullscreen] = useState(false)
  const [pitchDeg, setPitchDeg] = useState(42)
  const [flyToken, setFlyToken] = useState(0)

  const searchResultsInfra = useGlobalSearch(infraQuery).filter((r) => r.kind === 'Asset' || r.kind === 'Pipeline').slice(0, 6)

  // Deep link from global search / notifications
  useEffect(() => {
    const target = searchParams.get('asset') ?? searchParams.get('pipeline')
    if (target) {
      select(target)
      setTwinLayers((prev) => ({ ...prev, simulatedDemo: true }))
      setSearchParams({}, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  // Fly map smoothly whenever activeLocation updates
  useEffect(() => {
    if (activeLocation) setFlyToken((t) => t + 1)
  }, [activeLocation])

  // Escape exits fullscreen
  useEffect(() => {
    if (!fullscreen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFullscreen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fullscreen])

  const data = useMemo<MapData | null>(() => {
    if (!zones.data || !pipelines.data || !assets.data || !incidents.data || !hotspots.data) return null
    return { zones: zones.data, pipelines: pipelines.data, assets: assets.data, incidents: incidents.data, hotspots: hotspots.data }
  }, [zones.data, pipelines.data, assets.data, incidents.data, hotspots.data])

  const failed = zones.error ?? pipelines.error ?? assets.error ?? incidents.error ?? hotspots.error

  const filteredData = useMemo<MapData | null>(() => {
    if (!data) return null
    return {
      ...data,
      zones: zoneId ? data.zones.filter((z) => z.id === zoneId) : data.zones,
      assets: data.assets.filter((a) => !zoneId || a.zoneId === zoneId),
      pipelines: data.pipelines.filter((p) => !zoneId || p.zoneId === zoneId),
      incidents: data.incidents.filter((i) => !zoneId || i.zoneId === zoneId),
      hotspots: data.hotspots.filter((h) => !zoneId || h.zoneId === zoneId),
    }
  }, [data, zoneId])

  const connectedPipelineIds = useMemo(() => {
    const ids = new Set<string>()
    if (!selectedId || !pipelines.data) return ids
    for (const p of pipelines.data) {
      if (p.id === selectedId || p.fromAssetId === selectedId || p.toAssetId === selectedId) ids.add(p.id)
    }
    const selectedAsset = assets.data?.find((a) => a.id === selectedId)
    if (selectedAsset?.relatedPipelineId) ids.add(selectedAsset.relatedPipelineId)
    return ids
  }, [selectedId, pipelines.data, assets.data])

  const selectedAsset = assets.data?.find((a) => a.id === selectedId)
  const selectedPipeline = pipelines.data?.find((p) => p.id === selectedId)
  const selectedHotspot = hotspots.data?.find((h) => h.id === selectedId)
  const selectedIncident = incidents.data?.find((i) => i.id === selectedId)

  const relatedIncidents = useMemo(
    () =>
      (incidents.data ?? []).filter(
        (incident) =>
          selectedId &&
          (incident.assetId === selectedId || incident.pipelineId === selectedId || connectedPipelineIds.has(incident.pipelineId ?? '')),
      ),
    [incidents.data, selectedId, connectedPipelineIds],
  )

  const zoneName = (id: string) => zones.data?.find((z) => z.id === id)?.name ?? id
  const toggleTwinLayer = (key: keyof DigitalTwinLayerState) =>
    setTwinLayers((prev) => ({ ...prev, [key]: !prev[key] }))

  const handleLocationSubmit = (e: FormEvent) => {
    e.preventDefault()
    void runLocationSearch(locationInput)
  }

  const realFeatures = realInfrastructure.data?.features ?? EMPTY_REAL_FEATURES
  const provenanceByCategory = useMemo(
    () => new Map((realInfrastructure.data?.provenance ?? []).map((p) => [p.layer, p])),
    [realInfrastructure.data?.provenance],
  )

  const flyToTarget = useMemo(
    () =>
      activeLocation
        ? { lat: activeLocation.lat, lon: activeLocation.lon, zoom: 13.8, token: flyToken }
        : null,
    [activeLocation, flyToken],
  )

  return (
    <div className={fullscreen ? 'fixed inset-0 z-40 flex flex-col bg-bg p-4' : ''}>
      {!fullscreen && (
        <PageHeader
          title="City Network Digital Twin"
          description="Satellite 3D geospatial view with real-time geolocation, OpenStreetMap water infrastructure, and clearly separated simulated layers."
        />
      )}

      {/* Geolocation & Manual Location Search Bar */}
      {!fullscreen && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-surface px-3.5 py-2.5">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5 text-[12px]">
            <button
              type="button"
              disabled={geoStatus === 'requesting'}
              onClick={() => (userCoords ? recenterToUser() : void detectLocation())}
              className="inline-flex items-center gap-1.5 rounded bg-deep px-2.5 py-1.5 font-medium text-white hover:bg-teal-2 disabled:opacity-60"
            >
              <LocateFixed className="size-3.5 text-[#22d3ee]" aria-hidden />
              {geoStatus === 'requesting' ? 'Detecting location…' : userCoords ? 'Recenter to me' : 'Detect my location'}
            </button>

            {activeLocation ? (
              <div className="min-w-0">
                <p className="truncate font-medium text-deep">
                  {activeLocation.isUserLocation ? 'Your location: ' : 'Viewing: '}
                  {activeLocation.locality ?? activeLocation.city ?? activeLocation.label}
                </p>
                <p className="text-[11px] text-muted tabular-nums">
                  {activeLocation.lat.toFixed(4)}, {activeLocation.lon.toFixed(4)}
                  {activeLocation.accuracyM ? ` · ±${activeLocation.accuracyM}m` : ''}
                  {activeLocation.postcode ? ` · PIN ${activeLocation.postcode}` : ''}
                </p>
              </div>
            ) : (
              <p className="text-muted">
                {geoMessage ?? 'Allow browser location or search any city, locality, or PIN code to load real-world infrastructure.'}
              </p>
            )}
          </div>

          <form onSubmit={handleLocationSubmit} className="relative flex w-full max-w-sm items-center gap-1.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden />
              <input
                value={locationInput}
                onChange={(e) => setLocationInput(e.target.value)}
                placeholder="Search city, locality, PIN code, address"
                className="w-full rounded border border-line bg-bg py-1.5 pr-8 pl-8 text-[12px] focus:border-accent focus:outline-none"
                aria-label="Search location by city, locality, or PIN code"
              />
              {locationInput && (
                <button
                  type="button"
                  onClick={() => {
                    setLocationInput('')
                    void runLocationSearch('')
                  }}
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-muted"
                  aria-label="Clear location search"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={searching}
              className="rounded bg-accent px-3 py-1.5 text-[12px] font-medium text-white hover:bg-accent/90 disabled:opacity-60"
            >
              {searching ? 'Searching…' : 'Go'}
            </button>

            {(searchResults.length > 0 || searchError) && (
              <div className="absolute top-full right-0 left-0 z-30 mt-1 rounded-md border border-line bg-surface shadow-lg">
                {searchError && <p className="px-3 py-2 text-[12px] text-critical">{searchError}</p>}
                {searchResults.map((place) => (
                  <button
                    key={`${place.lat}-${place.lon}-${place.displayName}`}
                    type="button"
                    onClick={() => {
                      selectSearchedPlace(place)
                      setLocationInput('')
                    }}
                    className="block w-full border-b border-line px-3 py-2 text-left text-[12px] last:border-0 hover:bg-bg"
                  >
                    <p className="truncate font-medium text-deep">{place.displayName}</p>
                    <p className="text-[11px] text-muted tabular-nums">
                      {place.lat.toFixed(4)}, {place.lon.toFixed(4)} · {place.source}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </form>
        </div>
      )}

      {failed ? (
        <ErrorState message={errorMessage(failed)} />
      ) : !data || !filteredData ? (
        <LoadingState label="Loading network" />
      ) : (
        <div className={fullscreen ? 'flex min-h-0 flex-1 flex-col gap-3' : 'grid gap-4 lg:grid-cols-[250px_minmax(0,1fr)_280px] xl:grid-cols-[270px_minmax(0,1fr)_310px]'}>
          {/* Left Layer & Filter Panel */}
          {!fullscreen && (
            <aside className="flex flex-col gap-4 rounded-md border border-line bg-surface p-4">
              <div>
                <h3 className="mb-2 flex items-center gap-1.5">
                  <Layers className="size-3.5 text-accent" aria-hidden />
                  Intelligent Layers
                </h3>
                <ul className="flex flex-col gap-1.5 text-[12px]">
                  {TWIN_LAYER_DEFS.map((layer) => {
                    const prov = layer.category ? provenanceByCategory.get(layer.category) : undefined
                    return (
                      <li key={layer.key} className="flex items-center justify-between gap-1.5">
                        <label className="flex min-w-0 cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={twinLayers[layer.key]}
                            onChange={() => toggleTwinLayer(layer.key)}
                            className="accent-accent"
                          />
                          <span className="truncate">{layer.label}</span>
                        </label>
                        {layer.kind === 'real' && (
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] ${
                              !activeLocation
                                ? 'bg-bg text-muted'
                                : realInfrastructure.isFetching
                                  ? 'bg-bg text-muted'
                                  : prov?.available
                                    ? 'bg-success/15 text-success'
                                    : 'bg-bg text-muted'
                            }`}
                            title={prov?.note ?? 'OpenStreetMap Overpass API'}
                          >
                            {!activeLocation
                              ? 'Idle'
                              : realInfrastructure.isFetching
                                ? '…'
                                : prov?.available
                                  ? `${prov.featureCount}`
                                  : 'Unavailable'}
                          </span>
                        )}
                        {layer.kind === 'simulated' && (
                          <span className="shrink-0 rounded bg-warning/15 px-1.5 py-0.5 text-[10px] text-[#7a5418]">
                            Demo
                          </span>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </div>

              {twinLayers.simulatedDemo && (
                <div className="border-t border-line pt-3">
                  <h3 className="mb-2 text-[12px]">Simulated Demo Search</h3>
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden />
                    <input
                      value={infraQuery}
                      onChange={(e) => setInfraQuery(e.target.value)}
                      placeholder="Demo asset or pipeline"
                      className="w-full rounded border border-line bg-bg py-1.5 pr-7 pl-8 text-[12px]"
                      aria-label="Search simulated demo assets"
                    />
                  </div>
                  {infraQuery.trim().length >= 2 && (
                    <ul className="mt-2 divide-y divide-line rounded border border-line text-[12px]">
                      {searchResultsInfra.length === 0 && <li className="px-2 py-1.5 text-muted">No matches</li>}
                      {searchResultsInfra.map((r) => (
                        <li key={r.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedRealFeature(null)
                              select(r.id)
                              setInfraQuery('')
                            }}
                            className="flex w-full justify-between px-2 py-1.5 text-left hover:bg-bg"
                          >
                            <span className="truncate">{r.label}</span>
                            <span className="text-[10px] text-muted">{r.kind}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="mt-3">
                    <p className="mb-1 text-[11px] font-medium text-muted">Demo Zone</p>
                    <select
                      value={zoneId ?? ''}
                      onChange={(e) => setZone(e.target.value || null)}
                      className="w-full rounded border border-line bg-surface px-2 py-1.5 text-[12px]"
                      aria-label="Filter simulated zone"
                    >
                      <option value="">All zones</option>
                      {(zones.data ?? []).map((z) => (
                        <option key={z.id} value={z.id}>{z.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="border-t border-line pt-3 text-[11px] text-muted">
                <p className="font-medium text-deep">Data Provenance</p>
                <p className="mt-1">
                  Real layers: <span className="text-deep">OpenStreetMap Overpass</span>
                  {realInfrastructure.data?.fetchedAt
                    ? ` · synced ${new Date(realInfrastructure.data.fetchedAt).toLocaleTimeString()}`
                    : ''}
                </p>
                {realInfrastructure.data && !realInfrastructure.data.externalAvailable && (
                  <p className="mt-1 text-warning">Overpass API unreachable; showing cached/demo layers only.</p>
                )}
                <p className="mt-1">
                  4s telemetry: {lastUpdatedAt ? new Date(lastUpdatedAt).toLocaleTimeString() : 'Syncing…'} (simulated)
                </p>
              </div>
            </aside>
          )}

          {/* Center 3D Satellite Digital Twin Map */}
          <div className="relative flex min-w-0 flex-col gap-3">
            {/* Compact Floating Map Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12px] text-muted">
                {realFeatures.length} real OSM features
                {twinLayers.simulatedDemo ? ` · ${filteredData.assets.length} demo assets` : ''}
                {realInfrastructure.isFetching ? ' · Querying OpenStreetMap…' : ''}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPitchDeg((p) => (p > 0 ? 0 : 45))}
                  className="rounded border border-line bg-surface px-2.5 py-1 text-[12px] font-medium text-deep hover:bg-bg"
                >
                  {pitchDeg > 0 ? '3D Tilt (45°)' : '2D Top'}
                </button>
                <button
                  type="button"
                  onClick={() => setResetToken((v) => v + 1)}
                  className="inline-flex items-center gap-1 rounded border border-line bg-surface px-2.5 py-1 text-[12px] hover:bg-bg"
                  title="Reset north & camera"
                >
                  <Compass className="size-3.5" aria-hidden /> North
                </button>
                <button
                  type="button"
                  onClick={() => (userCoords ? recenterToUser() : void detectLocation())}
                  className="inline-flex items-center gap-1 rounded border border-line bg-surface px-2.5 py-1 text-[12px] hover:bg-bg"
                >
                  <Crosshair className="size-3.5" aria-hidden /> Locate
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreen((v) => !v)}
                  className="inline-flex items-center gap-1 rounded border border-line bg-surface px-2.5 py-1 text-[12px] hover:bg-bg"
                  aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                >
                  {fullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
                  {fullscreen ? 'Exit' : 'Fullscreen'}
                </button>
              </div>
            </div>

            <div className="relative">
              <CityMap
                data={filteredData}
                layers={DEFAULT_LAYERS}
                twinLayers={twinLayers}
                realFeatures={realFeatures}
                onSelectRealFeature={setSelectedRealFeature}
                userLocation={userCoords}
                flyToTarget={flyToTarget}
                pitchDeg={pitchDeg}
                selectedId={selectedId}
                focusZoneId={twinLayers.simulatedDemo ? zoneId : null}
                onSelect={select}
                resetToken={resetToken}
                className={fullscreen ? 'min-h-[70vh] flex-1 border border-line' : 'h-[580px] border border-line'}
              />

              {!activeLocation && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
                  <div className="pointer-events-auto max-w-md rounded-xl border border-[#69C6C3]/35 bg-[#0B1719]/90 p-5 text-center text-[#F5F8F6] shadow-2xl backdrop-blur-md">
                    <LocateFixed className="mx-auto size-6 text-[#22d3ee]" aria-hidden />
                    <h3 className="mt-2.5 text-[15px] font-semibold text-[#F5F8F6]">
                      {geoStatus === 'requesting' ? 'Detecting your current location…' : 'Set your location to inspect local infrastructure'}
                    </h3>
                    <p className="mt-1.5 text-[12px] leading-relaxed text-[#A3B4AF]">
                      {geoMessage ?? 'Allow browser location permission to center the 3D satellite twin on your area, or search any city, locality, or PIN code above.'}
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        disabled={geoStatus === 'requesting'}
                        onClick={() => void detectLocation()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#258A91] px-4 py-2 text-[12px] font-medium text-white hover:bg-[#2c9fa7] disabled:opacity-60"
                      >
                        <LocateFixed className="size-3.5" aria-hidden />
                        Detect My Location
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
            <MapLegend />
          </div>

          {/* Right Infrastructure Intelligence Panel */}
          {!fullscreen && (
            <aside className="flex flex-col gap-4 rounded-md border border-line bg-surface p-4">
              {selectedRealFeature ? (
                <RealFeatureDetails feature={selectedRealFeature} fetchedAt={realInfrastructure.data?.fetchedAt} />
              ) : !selectedId ? (
                <EmptyState
                  title="Infrastructure Intelligence"
                  description="Select any real OpenStreetMap pipeline, reservoir, pump station, or demo marker on the map."
                />
              ) : selectedAsset ? (
                <AssetDetails asset={selectedAsset} incidents={relatedIncidents} zoneName={zoneName(selectedAsset.zoneId)} />
              ) : selectedPipeline ? (
                <PipelineDetails
                  pipeline={selectedPipeline}
                  incidents={relatedIncidents}
                  zoneName={zoneName(selectedPipeline.zoneId)}
                  connectedCount={connectedPipelineIds.size}
                />
              ) : selectedHotspot ? (
                <HotspotDetails hotspot={selectedHotspot} />
              ) : selectedIncident ? (
                <div className="flex flex-col gap-2">
                  <Badge tone="warning">Simulated Demo Incident</Badge>
                  <h3>{selectedIncident.id}</h3>
                  <p>{selectedIncident.title}</p>
                  <div className="flex gap-2">
                    <SeverityBadge severity={selectedIncident.severity} />
                    <IncidentStatusBadge status={selectedIncident.status} />
                  </div>
                  <Link to={`/incidents?id=${selectedIncident.id}`} className="text-accent hover:underline">
                    Open incident
                  </Link>
                </div>
              ) : (
                <EmptyState title="Selection not found" description="The selected item is not in the current dataset." />
              )}

              {(selectedId || selectedRealFeature) && (
                <button
                  type="button"
                  onClick={() => {
                    select(null)
                    setSelectedRealFeature(null)
                  }}
                  className="self-start text-[12px] text-muted hover:text-ink"
                >
                  Clear selection
                </button>
              )}
            </aside>
          )}
        </div>
      )}
    </div>
  )
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-line py-1.5 last:border-0">
      <span className="text-muted">{label}</span>
      <span className="text-right font-medium text-deep">{value}</span>
    </div>
  )
}

function RealFeatureDetails({ feature, fetchedAt }: { feature: RealInfraFeature; fetchedAt?: string }) {
  const p = feature.properties
  const coords =
    feature.geometry.type === 'Point'
      ? feature.geometry.coordinates
      : feature.geometry.type === 'LineString'
        ? feature.geometry.coordinates[0]
        : feature.geometry.type === 'Polygon'
          ? feature.geometry.coordinates[0][0]
          : null

  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="text-[11px] text-muted">
          {p.category.replace('_', ' ')} · {p.id}
        </p>
        <h3 className="mt-0.5">{p.name}</h3>
      </div>
      <div className="flex flex-wrap gap-2">
        <Badge tone="success">Real OSM Data</Badge>
        <Badge>Status: Unknown</Badge>
      </div>
      <div className="text-[13px]">
        <DetailRow
          label="Coordinates"
          value={coords ? `${coords[1].toFixed(5)}, ${coords[0].toFixed(5)}` : 'Not available'}
        />
        <DetailRow label="Operator" value={p.operator ?? 'Not mapped in OSM'} />
        <DetailRow label="Substance" value={p.substance ?? 'Not mapped in OSM'} />
        <DetailRow label="Material" value={p.material ?? 'Not mapped in OSM'} />
        <DetailRow label="Diameter" value={p.diameter ? `${p.diameter}` : 'Not mapped in OSM'} />
        <DetailRow label="Length (geom)" value={p.lengthM ? `${p.lengthM.toLocaleString()} m` : 'Not applicable'} />
        <DetailRow label="Capacity" value={p.capacity ?? 'Not mapped in OSM'} />
        <DetailRow label="Source" value={p.source} />
        <DetailRow label="Last synced" value={fetchedAt ? formatDateTime(fetchedAt) : 'Just now'} />
      </div>
      <p className="rounded border border-line bg-bg p-2.5 text-[11px] text-muted">
        Real-world geometry from OpenStreetMap. Live sensor pressure/flow is not available from public OSM tags.
      </p>
    </div>
  )
}

function AssetDetails({ asset, incidents, zoneName }: { asset: Asset; incidents: Incident[]; zoneName?: string }) {
  const isValve = asset.type === 'valve'
  const isPump = asset.type === 'pump'
  const isSensor = asset.type === 'sensor'
  const isReservoir = asset.type === 'reservoir'
  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="text-[11px] text-muted">
          {ASSET_TYPE_LABEL[asset.type]} · {asset.id}
        </p>
        <h3 className="mt-0.5">{asset.name}</h3>
      </div>
      <div className="flex flex-wrap gap-2">
        <Badge tone="warning">Simulated Demo</Badge>
        <StatusBadge status={asset.status} />
        <Badge>{zoneName ?? asset.zoneId}</Badge>
      </div>
      <div className="text-[13px]">
        <DetailRow label="Zone" value={zoneName ?? asset.zoneId} />
        <DetailRow label="Installed" value={formatOptional(asset.installedYear)} />
        {isValve && (
          <>
            <DetailRow label="Related pipeline" value={formatOptional(asset.relatedPipelineId)} />
            <DetailRow label="Last inspection" value={asset.lastInspection ? formatDateTime(asset.lastInspection) : 'Not available'} />
          </>
        )}
        {isPump && (
          <>
            <DetailRow label="Capacity" value={formatMeasure(asset.capacityLps, 'L/s')} />
            <DetailRow label="Flow" value={formatMeasure(asset.measurements.flowLps, 'L/s')} />
          </>
        )}
        {isSensor && (
          <>
            <DetailRow label="Measurement" value={formatOptional(asset.sensorType)} />
            <DetailRow label="Latest reading" value={formatMeasure(asset.latestReading, asset.unit ?? '')} />
            <DetailRow label="Last comm" value={asset.lastCommunication ? formatDateTime(asset.lastCommunication) : 'Not available'} />
          </>
        )}
        {isReservoir && (
          <>
            <DetailRow label="Capacity" value={formatMeasure(asset.capacityMl, 'ML')} />
            <DetailRow label="Current level" value={formatMeasure(asset.currentLevelPct, '%', 0)} />
          </>
        )}
      </div>
      <RelatedIncidents incidents={incidents} />
    </div>
  )
}

function PipelineDetails({
  pipeline,
  incidents,
  zoneName,
  connectedCount,
}: {
  pipeline: Pipeline
  incidents: Incident[]
  zoneName?: string
  connectedCount: number
}) {
  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="text-[11px] text-muted">Pipeline · {pipeline.id}</p>
        <h3 className="mt-0.5">{pipeline.name}</h3>
      </div>
      <div className="flex flex-wrap gap-2">
        <Badge tone="warning">Simulated Demo</Badge>
        <StatusBadge status={pipeline.status} />
        <Badge>{zoneName ?? pipeline.zoneId}</Badge>
      </div>
      <div className="text-[13px]">
        <DetailRow label="Diameter" value={`${pipeline.diameterMm} mm`} />
        <DetailRow label="Material" value={pipeline.material} />
        <DetailRow label="Length" value={formatMeasure(pipeline.lengthM, 'm', 0)} />
        <DetailRow label="Flow" value={formatMeasure(pipeline.flowLps, 'L/s')} />
        <DetailRow label="Pressure" value={formatMeasure(pipeline.pressureBar, 'bar')} />
        <DetailRow label="Connects" value={`${pipeline.fromAssetId} → ${pipeline.toAssetId}`} />
        <DetailRow label="Connected pipelines" value={connectedCount} />
        <DetailRow label="Last updated" value={formatDateTime(pipeline.lastUpdated)} />
      </div>
      <RelatedIncidents incidents={incidents} />
    </div>
  )
}

function HotspotDetails({ hotspot }: { hotspot: WaterloggingHotspot }) {
  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="text-[11px] text-muted">Waterlogging hotspot · {hotspot.id}</p>
        <h3 className="mt-0.5">{hotspot.name}</h3>
      </div>
      <div className="flex gap-2">
        <Badge tone="warning">Simulated Demo</Badge>
        <SeverityBadge severity={hotspot.risk} />
      </div>
      <div className="text-[13px]">
        <DetailRow label="Historical events" value={hotspot.historicalEvents} />
      </div>
    </div>
  )
}

function RelatedIncidents({ incidents }: { incidents: Incident[] }) {
  return (
    <div>
      <h3 className="mb-1.5">Related incidents</h3>
      {incidents.length === 0 ? (
        <p className="text-muted">No related incidents.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {incidents.map((incident) => (
            <li key={incident.id} className="flex items-center justify-between gap-2 rounded border border-line px-2.5 py-1.5">
              <Link to={`/incidents?id=${incident.id}`} className="truncate text-accent hover:underline">
                {incident.id} · {incident.title}
              </Link>
              <IncidentStatusBadge status={incident.status} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
