import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Area, AreaChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Search } from 'lucide-react'
import { Badge, Card, EmptyState, ErrorState, LoadingState, MockBanner, PageHeader, StatusBadge, errorMessage, IncidentStatusBadge } from '../../components/ui'
import { useAnomalies, useIncidents, usePipelines, useZones } from '../../hooks/useAquaData'
import { isMockMode } from '../../services'
import { useZoneFilter } from '../../store/zoneStore'
import { MAP_COLORS } from '../../components/maps/CityMap'
import type { OperationalStatus, Pipeline } from '../../types'
import { formatDateTime, formatMeasure } from '../../utils/format'

/** Prototype time series for demonstration only; generated from the pipeline's stored values. */
function buildTrend(pipeline: Pipeline | undefined) {
  const base = pipeline?.flowLps ?? 20
  const basePressure = pipeline?.pressureBar ?? 3
  return Array.from({ length: 12 }, (_, index) => {
    const hour = `${String(index * 2).padStart(2, '0')}:00`
    const swing = Math.sin(index / 2) * 0.08
    const anomalyDip = pipeline?.status === 'critical' && index >= 9 ? 0.55 : 1
    return {
      time: hour,
      flow: +(base * (1 + swing) * anomalyDip).toFixed(1),
      pressure: +(basePressure * (1 + swing) * (anomalyDip < 1 ? 0.7 : 1)).toFixed(2),
    }
  })
}

const STATUS_ORDER: OperationalStatus[] = ['normal', 'warning', 'critical']
const STATUS_COLOR: Record<OperationalStatus, string> = {
  normal: MAP_COLORS.normal,
  warning: MAP_COLORS.warning,
  critical: MAP_COLORS.critical,
}

export default function PipelinePage() {
  const pipelines = usePipelines()
  const anomalies = useAnomalies()
  const incidents = useIncidents()
  const zones = useZones()
  const zoneId = useZoneFilter((state) => state.zoneId)
  const setZone = useZoneFilter((state) => state.setZone)
  const navigate = useNavigate()

  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<OperationalStatus | 'all'>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  useEffect(() => {
    const target = searchParams.get('pipeline')
    if (target) {
      setSelectedId(target)
      setSearchParams({}, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])


  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    return (pipelines.data ?? []).filter((pipeline) => {
      if (zoneId && pipeline.zoneId !== zoneId) return false
      if (statusFilter !== 'all' && pipeline.status !== statusFilter) return false
      if (term && !pipeline.id.toLowerCase().includes(term) && !pipeline.name.toLowerCase().includes(term)) return false
      return true
    })
  }, [pipelines.data, query, statusFilter, zoneId])

  const selected = pipelines.data?.find((p) => p.id === selectedId)
  const trend = useMemo(() => buildTrend(selected), [selected])

  const distribution = STATUS_ORDER.map((status) => ({
    name: status,
    value: (pipelines.data ?? []).filter((p) => p.status === status).length,
  }))

  const anomalyTrend = useMemo(() => {
    const byDay = new Map<string, number>()
    for (const anomaly of anomalies.data ?? []) {
      const day = anomaly.detectedAt.slice(5, 10)
      byDay.set(day, (byDay.get(day) ?? 0) + 1)
    }
    return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, count]) => ({ day, count }))
  }, [anomalies.data])

  const relatedIncidents = (incidents.data ?? []).filter((i) => selected && (i.pipelineId === selected.id))
  const relatedAnomalies = (anomalies.data ?? []).filter((a) => selected && a.pipelineId === selected.id)

  const counts = {
    total: pipelines.data?.length ?? 0,
    normal: pipelines.data?.filter((p) => p.status === 'normal').length ?? 0,
    warning: pipelines.data?.filter((p) => p.status === 'warning').length ?? 0,
    critical: pipelines.data?.filter((p) => p.status === 'critical').length ?? 0,
  }

  if (pipelines.isPending) return <LoadingState label="Loading pipelines" />
  if (pipelines.isError && !pipelines.data) return <ErrorState message={errorMessage(pipelines.error)} onRetry={() => pipelines.refetch()} />

  return (
    <div>
      <PageHeader title="Pipeline Intelligence" description="Flow, pressure and anomaly monitoring for the prototype network." />
      {isMockMode && <MockBanner />}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {(['total', 'normal', 'warning', 'critical'] as const).map((key) => (
          <div key={key} className="rounded-md border border-line bg-surface p-3">
            <p className="text-[12px] text-muted capitalize">{key === 'total' ? 'Monitored pipelines' : `${key} pipelines`}</p>
            <p className="mt-1 text-[20px] font-semibold text-deep">{counts[key]}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card title="Status distribution">
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={distribution} dataKey="value" nameKey="name" innerRadius={40} outerRadius={70}>
                  {distribution.map((entry) => (
                    <Cell key={entry.name} fill={STATUS_COLOR[entry.name]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title="Anomaly detections by day (mock)">
          <div className="h-48">
            {anomalyTrend.length === 0 ? (
              <EmptyState title="No anomalies" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={anomalyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#dce5e0" />
                  <XAxis dataKey="day" fontSize={11} />
                  <YAxis allowDecimals={false} fontSize={11} />
                  <Tooltip />
                  <Area type="monotone" dataKey="count" stroke={MAP_COLORS.warning} fill={MAP_COLORS.warning} fillOpacity={0.25} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
        <Card title={selected ? `Flow and pressure · ${selected.id} (mock trend)` : 'Flow and pressure'}>
          {selected ? (
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#dce5e0" />
                  <XAxis dataKey="time" fontSize={11} />
                  <YAxis yAxisId="flow" fontSize={11} />
                  <YAxis yAxisId="pressure" orientation="right" fontSize={11} />
                  <Tooltip />
                  <Legend />
                  <Line yAxisId="flow" type="monotone" dataKey="flow" name="Flow (L/s)" stroke={MAP_COLORS.zone} dot={false} />
                  <Line yAxisId="pressure" type="monotone" dataKey="pressure" name="Pressure (bar)" stroke={MAP_COLORS.info} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="Select a pipeline" description="Flow and pressure trends appear here." />
          )}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card
          title="Pipelines"
          className="xl:col-span-2"
          action={<span className="text-[12px] text-muted">{filtered.length} shown</span>}
        >
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[180px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search pipeline"
                className="w-full rounded border border-line bg-bg py-1.5 pr-3 pl-8 focus:border-accent focus:outline-none"
                aria-label="Search pipelines"
              />
            </div>
            <select
              value={zoneId ?? ''}
              onChange={(event) => setZone(event.target.value || null)}
              className="rounded border border-line bg-surface px-2 py-1.5"
              aria-label="Filter by zone"
            >
              <option value="">All zones</option>
              {(zones.data ?? []).map((zone) => (
                <option key={zone.id} value={zone.id}>{zone.name}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as OperationalStatus | 'all')}
              className="rounded border border-line bg-surface px-2 py-1.5"
              aria-label="Filter by status"
            >
              <option value="all">All statuses</option>
              {STATUS_ORDER.map((status) => (
                <option key={status} value={status} className="capitalize">{status}</option>
              ))}
            </select>
          </div>

          {filtered.length === 0 ? (
            <EmptyState title="No pipelines match these filters" />
          ) : (
            <div className="-mx-4 overflow-x-auto">
              <table className="w-full min-w-[720px] text-left">
                <thead className="border-y border-line text-[11px] text-muted uppercase">
                  <tr>
                    <th className="px-4 py-2 font-medium">Pipeline</th>
                    <th className="px-4 py-2 font-medium">Zone</th>
                    <th className="px-4 py-2 font-medium">Diameter</th>
                    <th className="px-4 py-2 font-medium">Material</th>
                    <th className="px-4 py-2 font-medium">Flow</th>
                    <th className="px-4 py-2 font-medium">Pressure</th>
                    <th className="px-4 py-2 font-medium">Status</th>
                    <th className="px-4 py-2 font-medium">Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((pipeline) => (
                    <tr
                      key={pipeline.id}
                      onClick={() => setSelectedId(pipeline.id)}
                      className={`cursor-pointer border-b border-line last:border-0 hover:bg-bg/60 ${selectedId === pipeline.id ? 'bg-accent/5' : ''}`}
                    >
                      <td className="px-4 py-2 font-medium text-deep">{pipeline.id}</td>
                      <td className="px-4 py-2">{zones.data?.find((z) => z.id === pipeline.zoneId)?.name ?? pipeline.zoneId}</td>
                      <td className="px-4 py-2">{pipeline.diameterMm} mm</td>
                      <td className="px-4 py-2">{pipeline.material}</td>
                      <td className="px-4 py-2">{formatMeasure(pipeline.flowLps, 'L/s')}</td>
                      <td className="px-4 py-2">{formatMeasure(pipeline.pressureBar, 'bar')}</td>
                      <td className="px-4 py-2"><StatusBadge status={pipeline.status} /></td>
                      <td className="px-4 py-2 whitespace-nowrap text-muted">{formatDateTime(pipeline.lastUpdated)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Pipeline details">
          {!selected ? (
            <EmptyState title="No pipeline selected" description="Choose a row to view details." />
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] text-muted">{selected.id}</p>
                  <h3>{selected.name}</h3>
                </div>
                <StatusBadge status={selected.status} />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    useZoneFilter.getState().setZone(selected.zoneId)
                    navigate('/network')
                  }}
                  className="rounded border border-line px-2.5 py-1 text-[12px] hover:bg-bg"
                >
                  Show on city map
                </button>
                <Link to={`/incidents`} className="rounded border border-line px-2.5 py-1 text-[12px] hover:bg-bg">
                  All incidents
                </Link>
              </div>
              <div>
                <h3 className="mb-1.5">Related anomalies</h3>
                {relatedAnomalies.length === 0 ? (
                  <p className="text-muted">None recorded.</p>
                ) : (
                  <ul className="flex flex-col gap-1.5">
                    {relatedAnomalies.map((anomaly) => (
                      <li key={anomaly.id} className="rounded border border-line px-2.5 py-2">
                        <div className="flex items-center justify-between">
                          <span className="font-medium">{anomaly.id}</span>
                          <Badge tone={anomaly.status === 'open' ? 'critical' : 'neutral'}>{anomaly.status}</Badge>
                        </div>
                        <p className="mt-0.5 text-[12px] text-muted">
                          {anomaly.metric} deviation {anomaly.deviationPct > 0 ? '+' : ''}
                          {anomaly.deviationPct}% · mock ML output
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <h3 className="mb-1.5">Related incidents</h3>
                {relatedIncidents.length === 0 ? (
                  <p className="text-muted">None linked.</p>
                ) : (
                  <ul className="flex flex-col gap-1.5">
                    {relatedIncidents.map((incident) => (
                      <li key={incident.id} className="flex items-center justify-between gap-2 rounded border border-line px-2.5 py-1.5">
                        <Link to={`/incidents?id=${incident.id}`} className="truncate text-accent hover:underline">{incident.id}</Link>
                        <IncidentStatusBadge status={incident.status} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
