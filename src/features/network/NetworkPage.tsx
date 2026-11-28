import { useEffect, useMemo, useState } from 'react'
import { Crosshair, Maximize2, Minimize2, Search, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { CityMap, DEFAULT_LAYERS, MapLegend, type MapData, type MapLayerState } from '../../components/maps/CityMap'
import { useAssets, useHotspots, useIncidents, usePipelines, useZones } from '../../hooks/useAquaData'
import { Badge, EmptyState, ErrorState, IncidentStatusBadge, LoadingState, MockBanner, PageHeader, SeverityBadge, StatusBadge, errorMessage } from '../../components/ui'
import { isMockMode } from '../../services'
import { useSelection, useZoneFilter } from '../../store/zoneStore'
import type { Asset, Incident, Pipeline, WaterloggingHotspot } from '../../types'
import { formatDateTime, formatMeasure, formatOptional } from '../../utils/format'
import { useGlobalSearch } from '../../components/ui/GlobalTools'

const LAYER_LABELS: [keyof MapLayerState, string][] = [
  ['pipelines', 'Pipelines'],
  ['junctions', 'Junctions'],
  ['valves', 'Valves'],
  ['pumps', 'Pumps'],
  ['reservoirs', 'Reservoirs'],
  ['sensors', 'Sensors'],
  ['incidents', 'Incidents'],
  ['hotspots', 'Waterlogging hotspots'],
  ['zones', 'Zone boundaries'],
]

const ASSET_TYPE_LABEL: Record<Asset['type'], string> = {
  junction: 'Junction',
  valve: 'Valve',
  pump: 'Pump',
  reservoir: 'Reservoir',
  sensor: 'Sensor',
}

type StatusFilter = 'all' | 'normal' | 'warning' | 'critical'

export default function NetworkPage() {
  const zones = useZones()
  const pipelines = usePipelines()
  const assets = useAssets()
  const incidents = useIncidents()
  const hotspots = useHotspots()
  const [searchParams, setSearchParams] = useSearchParams()

  const zoneId = useZoneFilter((state) => state.zoneId)
  const setZone = useZoneFilter((state) => state.setZone)
  const selectedId = useSelection((state) => state.selectedId)
  const select = useSelection((state) => state.select)

  const [layers, setLayers] = useState<MapLayerState>(DEFAULT_LAYERS)
  const [query, setQuery] = useState('')
  const [resetToken, setResetToken] = useState(0)
  const [fullscreen, setFullscreen] = useState(false)
  const [assetType, setAssetType] = useState<Asset['type'] | 'all'>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')

  const searchResults = useGlobalSearch(query).filter((r) => r.kind === 'Asset' || r.kind === 'Pipeline').slice(0, 8)

  // Deep link from global search and notifications: ?asset=ID or ?pipeline=ID
  useEffect(() => {
    const target = searchParams.get('asset') ?? searchParams.get('pipeline')
    if (target) {
      select(target)
      setSearchParams({}, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  // Escape exits fullscreen.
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

  // Filters change the data handed to the map, so the map view actually changes.
  const filteredData = useMemo<MapData | null>(() => {
    if (!data) return null
    const assetOk = (a: Asset) =>
      (!zoneId || a.zoneId === zoneId) && (assetType === 'all' || a.type === assetType) && (statusFilter === 'all' || a.status === statusFilter)
    const pipelineOk = (p: Pipeline) => (!zoneId || p.zoneId === zoneId) && (statusFilter === 'all' || p.status === statusFilter)
    return {
      ...data,
      zones: zoneId ? data.zones.filter((z) => z.id === zoneId) : data.zones,
      assets: data.assets.filter(assetOk),
      pipelines: data.pipelines.filter(pipelineOk),
      incidents: data.incidents.filter((i) => !zoneId || i.zoneId === zoneId),
      hotspots: data.hotspots.filter((h) => !zoneId || h.zoneId === zoneId),
    }
  }, [data, zoneId, assetType, statusFilter])

  /** Pipelines connected to the current selection. A junction/valve/sensor selects its adjoining pipelines. */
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
          incident.id === selectedId ||
          incident.assetId === selectedId ||
          incident.pipelineId === selectedId ||
          (incident.pipelineId !== null && connectedPipelineIds.has(incident.pipelineId)),
      ),
    [incidents.data, selectedId, connectedPipelineIds],
  )

  const toggleLayer = (key: keyof MapLayerState) => setLayers((current) => ({ ...current, [key]: !current[key] }))

  const resetFilters = () => {
    setZone(null)
    setAssetType('all')
    setStatusFilter('all')
    setQuery('')
    setLayers(DEFAULT_LAYERS)
    select(null)
    setResetToken((value) => value + 1)
  }

  const zoneName = (id: string) => zones.data?.find((z) => z.id === id)?.name

  return (
    <div className={fullscreen ? 'fixed inset-0 z-50 flex flex-col gap-3 overflow-auto bg-bg p-4' : ''}>
      {!fullscreen && <PageHeader title="City Network" description="Interactive water network. Fictional prototype geometry, not municipal GIS data." />}
      {isMockMode && !fullscreen && <MockBanner />}

      {failed ? (
        <ErrorState message={errorMessage(failed)} />
      ) : !data || !filteredData ? (
        <LoadingState label="Loading network" />
      ) : (
        <div className={fullscreen ? 'flex min-h-0 flex-1 flex-col gap-3' : 'grid gap-4 lg:grid-cols-[230px_minmax(0,1fr)_260px] xl:grid-cols-[260px_minmax(0,1fr)_300px]'}>
          {!fullscreen && (
            <aside className="flex flex-col gap-4 rounded-md border border-line bg-surface p-4">
              <div>
                <h3 className="mb-2">Search</h3>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden />
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Asset or pipeline"
                    className="w-full rounded border border-line bg-bg py-1.5 pr-8 pl-8 text-[13px] focus:border-accent focus:outline-none"
                    aria-label="Search assets and pipelines"
                  />
                  {query && (
                    <button type="button" onClick={() => setQuery('')} className="absolute top-1/2 right-2 -translate-y-1/2 text-muted" aria-label="Clear search">
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
                {query.trim().length >= 2 && (
                  <ul className="mt-2 divide-y divide-line rounded border border-line">
                    {searchResults.length === 0 && <li className="px-2.5 py-1.5 text-muted">No matches</li>}
                    {searchResults.map((result) => (
                      <li key={`${result.kind}-${result.id}`}>
                        <button
                          type="button"
                          onClick={() => {
                            select(result.id)
                            setQuery('')
                          }}
                          className="flex w-full items-center justify-between px-2.5 py-1.5 text-left hover:bg-bg"
                        >
                          <span className="truncate">{result.label}</span>
                          <span className="text-[11px] text-muted">{result.kind}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3 className="mb-2">Zone</h3>
                <div className="flex flex-col gap-1">
                  <button type="button" onClick={() => setZone(null)} className={`rounded px-2.5 py-1.5 text-left ${zoneId === null ? 'bg-accent/10 font-medium text-deep' : 'text-ink hover:bg-bg'}`}>
                    All zones
                  </button>
                  {(zones.data ?? []).map((zone) => (
                    <button
                      key={zone.id}
                      type="button"
                      onClick={() => setZone(zone.id)}
                      className={`rounded px-2.5 py-1.5 text-left ${zoneId === zone.id ? 'bg-accent/10 font-medium text-deep' : 'text-ink hover:bg-bg'}`}
                    >
                      {zone.name}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="mb-2">Asset type</h3>
                <select value={assetType} onChange={(e) => setAssetType(e.target.value as Asset['type'] | 'all')} className="w-full rounded border border-line bg-surface px-2 py-1.5" aria-label="Filter by asset type">
                  <option value="all">All assets</option>
                  {(Object.keys(ASSET_TYPE_LABEL) as Asset['type'][]).map((type) => (
                    <option key={type} value={type}>
                      {ASSET_TYPE_LABEL[type]}s
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <h3 className="mb-2">Operational status</h3>
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)} className="w-full rounded border border-line bg-surface px-2 py-1.5" aria-label="Filter by status">
                  <option value="all">All statuses</option>
                  <option value="normal">Normal</option>
                  <option value="warning">Warning</option>
                  <option value="critical">Critical</option>
                </select>
              </div>

              <div>
                <h3 className="mb-2">Layers</h3>
                <ul className="flex flex-col gap-1.5">
                  {LAYER_LABELS.map(([key, label]) => (
                    <li key={key}>
                      <label className="flex cursor-pointer items-center gap-2">
                        <input type="checkbox" checked={layers[key]} onChange={() => toggleLayer(key)} className="accent-accent" />
                        {label}
                      </label>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-col gap-2">
                <button type="button" onClick={() => setResetToken((value) => value + 1)} className="inline-flex items-center justify-center gap-1.5 rounded border border-line bg-surface px-3 py-1.5 font-medium hover:bg-bg">
                  <Crosshair className="size-3.5" aria-hidden /> Reset map view
                </button>
                <button type="button" onClick={resetFilters} className="rounded px-3 py-1.5 text-[12px] text-muted hover:bg-bg hover:text-ink">
                  Reset filters
                </button>
              </div>
            </aside>
          )}

          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12px] text-muted">
                {filteredData.assets.length} assets · {filteredData.pipelines.length} pipelines shown
              </p>
              <div className="flex gap-2">
                {fullscreen && (
                  <button type="button" onClick={resetFilters} className="rounded border border-line px-2.5 py-1 text-[12px] hover:bg-bg">
                    Reset filters
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFullscreen((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded border border-line px-2.5 py-1 text-[12px] hover:bg-bg"
                  aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                >
                  {fullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
                  {fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                </button>
              </div>
            </div>
            <CityMap
              data={filteredData}
              layers={layers}
              selectedId={selectedId}
              focusZoneId={zoneId}
              onSelect={select}
              resetToken={resetToken}
              className={fullscreen ? 'min-h-[70vh] flex-1 border border-line' : 'h-[560px] border border-line'}
            />
            <MapLegend />
          </div>

          {!fullscreen && (
            <aside className="flex flex-col gap-4 rounded-md border border-line bg-surface p-4">
              {!selectedId && <EmptyState title="No asset selected" description="Click a pipeline, asset or incident on the map." />}

              {selectedAsset && <AssetDetails asset={selectedAsset} incidents={relatedIncidents} zoneName={zoneName(selectedAsset.zoneId)} />}
              {selectedPipeline && <PipelineDetails pipeline={selectedPipeline} incidents={relatedIncidents} zoneName={zoneName(selectedPipeline.zoneId)} connectedCount={connectedPipelineIds.size} />}
              {selectedHotspot && <HotspotDetails hotspot={selectedHotspot} />}
              {selectedIncident && !selectedAsset && !selectedPipeline && (
                <div className="flex flex-col gap-2">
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
              )}

              {selectedId && !selectedAsset && !selectedPipeline && !selectedHotspot && !selectedIncident && (
                <EmptyState title="Selection not found" description="The selected item is not in the current dataset." />
              )}

              {selectedId && (
                <button type="button" onClick={() => select(null)} className="self-start text-[12px] text-muted hover:text-ink">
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
        <StatusBadge status={asset.status} />
        <Badge>{zoneName ?? asset.zoneId}</Badge>
      </div>
      <div className="text-[13px]">
        <DetailRow label="Zone" value={zoneName ?? asset.zoneId} />
        <DetailRow label="Installed" value={formatOptional(asset.installedYear)} />
        {isValve && (
          <>
            <DetailRow label="Valve type" value="Isolation / control" />
            <DetailRow label="Related pipeline" value={formatOptional(asset.relatedPipelineId)} />
            <DetailRow label="Last inspection" value={asset.lastInspection ? formatDateTime(asset.lastInspection) : 'Not available'} />
            <DetailRow label="Opening" value={asset.measurements.openingPct !== undefined ? `${asset.measurements.openingPct}%` : 'Not available'} />
          </>
        )}
        {isPump && (
          <>
            <DetailRow label="Capacity" value={formatMeasure(asset.capacityLps, 'L/s')} />
            <DetailRow label="Flow" value={formatMeasure(asset.measurements.flowLps, 'L/s')} />
            <DetailRow label="Power" value={formatMeasure(asset.measurements.powerKw, 'kW')} />
          </>
        )}
        {isSensor && (
          <>
            <DetailRow label="Measurement type" value={formatOptional(asset.sensorType)} />
            <DetailRow label="Latest reading" value={formatMeasure(asset.latestReading, asset.unit ?? '')} />
            <DetailRow label="Unit" value={formatOptional(asset.unit)} />
            <DetailRow label="Sensor status" value={asset.status} />
            <DetailRow label="Last communication" value={asset.lastCommunication ? formatDateTime(asset.lastCommunication) : 'Not available'} />
          </>
        )}
        {isReservoir && (
          <>
            <DetailRow label="Capacity" value={formatMeasure(asset.capacityMl, 'ML')} />
            <DetailRow label="Current level" value={formatMeasure(asset.currentLevelPct, '%', 0)} />
          </>
        )}
        {asset.type === 'junction' && <DetailRow label="Pressure" value={formatMeasure(asset.measurements.pressureBar, 'bar')} />}
      </div>
      <RelatedIncidents incidents={incidents} />
    </div>
  )
}

function PipelineDetails({ pipeline, incidents, zoneName, connectedCount }: { pipeline: Pipeline; incidents: Incident[]; zoneName?: string; connectedCount: number }) {
  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="text-[11px] text-muted">Pipeline · {pipeline.id}</p>
        <h3 className="mt-0.5">{pipeline.name}</h3>
      </div>
      <div className="flex flex-wrap gap-2">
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
        <SeverityBadge severity={hotspot.risk} />
        {hotspot.drainageOverflow && <Badge tone="critical">Drainage overflow</Badge>}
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
