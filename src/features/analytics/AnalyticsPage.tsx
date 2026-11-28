import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, EmptyState, ErrorState, LoadingState, MockBanner, PageHeader, errorMessage } from '../../components/ui'
import { useBuildings, useHotspots, useIncidents, useMaintenance, usePipelines, useSupplyPoints, useZones } from '../../hooks/useAquaData'
import { isMockMode } from '../../services'
import { useZoneFilter } from '../../store/zoneStore'
import { MAP_COLORS } from '../../components/maps/CityMap'
import type { Incident, MaintenanceTask } from '../../types'

type DateRange = '7d' | '30d' | 'all'
const DATE_RANGE_DAYS: Record<DateRange, number | null> = { '7d': 7, '30d': 30, all: null }

/** Anchor "now" to the newest record in the dataset so the prototype stays meaningful over time. */
const ANCHOR = Date.parse('2026-11-28T23:59:59Z')

const inRange = (iso: string, range: DateRange): boolean => {
  const days = DATE_RANGE_DAYS[range]
  if (days === null) return true
  const time = Date.parse(iso)
  return !Number.isNaN(time) && time >= ANCHOR - days * 86_400_000
}

const COLORS = { normal: MAP_COLORS.normal, warning: MAP_COLORS.warning, critical: MAP_COLORS.critical, info: MAP_COLORS.info, accent: MAP_COLORS.zone }

export default function AnalyticsPage() {
  const incidents = useIncidents()
  const maintenance = useMaintenance()
  const pipelines = usePipelines()
  const supply = useSupplyPoints()
  const buildings = useBuildings()
  const hotspots = useHotspots()
  const zones = useZones()
  const zoneId = useZoneFilter((state) => state.zoneId)
  const setZone = useZoneFilter((state) => state.setZone)
  const [range, setRange] = useState<DateRange>('all')

  const zoneName = (id: string) => zones.data?.find((z) => z.id === id)?.name ?? id

  const filteredIncidents = useMemo<Incident[]>(
    () => (incidents.data ?? []).filter((i) => (!zoneId || i.zoneId === zoneId) && inRange(i.reportedAt, range)),
    [incidents.data, zoneId, range],
  )

  const incidentsByZone = useMemo(() => {
    const zoneIds = zones.data?.map((z) => z.id) ?? []
    return zoneIds
      .filter((id) => !zoneId || id === zoneId)
      .map((id) => ({ zone: zoneName(id), incidents: filteredIncidents.filter((i) => i.zoneId === id).length }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredIncidents, zoneId, zones.data])

  const incidentsByMonth = useMemo(() => {
    const byMonth = new Map<string, number>()
    for (const incident of filteredIncidents) {
      const month = incident.reportedAt.slice(0, 7)
      byMonth.set(month, (byMonth.get(month) ?? 0) + 1)
    }
    return [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, count]) => ({ month, count }))
  }, [filteredIncidents])

  const filteredTasks = useMemo<MaintenanceTask[]>(() => {
    const zoneIncidentIds = new Set(filteredIncidents.map((i) => i.id))
    return (maintenance.data ?? []).filter((t) => zoneIncidentIds.has(t.incidentId))
  }, [maintenance.data, filteredIncidents])

  const maintenanceStatus = useMemo(() => {
    const statuses = ['pending', 'scheduled', 'in_progress', 'completed', 'verified'] as const
    return statuses.map((status) => ({ status: status.replace('_', ' '), tasks: filteredTasks.filter((t) => t.status === status).length }))
  }, [filteredTasks])

  const pipelineDistribution = useMemo(() => {
    const list = (pipelines.data ?? []).filter((p) => !zoneId || p.zoneId === zoneId)
    return (['normal', 'warning', 'critical'] as const).map((status) => ({ status, count: list.filter((p) => p.status === status).length }))
  }, [pipelines.data, zoneId])

  const supplyComparison = useMemo(
    () => (supply.data ?? []).filter((s) => !zoneId || s.zoneId === zoneId).map((s) => ({ zone: zoneName(s.zoneId), demand: s.demandMld, supply: s.supplyMld })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [supply.data, zoneId, zones.data],
  )

  const buildingTrend = useMemo(() => {
    const list = (buildings.data ?? []).filter((b) => !zoneId || b.zoneId === zoneId)
    if (list.length === 0) return []
    return Array.from({ length: 14 }, (_, day) => {
      const total = list.reduce((sum, b) => sum + (b.dailyLiters[day] ?? 0), 0)
      return { day: `D${day + 1}`, litres: total }
    })
  }, [buildings.data, zoneId])

  const hotspotDistribution = useMemo(() => {
    const list = (hotspots.data ?? []).filter((h) => !zoneId || h.zoneId === zoneId)
    return (['low', 'medium', 'high', 'critical'] as const).map((risk) => ({ risk, hotspots: list.filter((h) => h.risk === risk).length }))
  }, [hotspots.data, zoneId])

  const loading = incidents.isPending || maintenance.isPending || pipelines.isPending
  const failed = incidents.error ?? maintenance.error ?? pipelines.error
  if (loading) return <LoadingState label="Loading analytics" />
  if (failed) return <ErrorState message={errorMessage(failed)} />

  const completionRate = filteredTasks.length
    ? Math.round((filteredTasks.filter((t) => t.status === 'completed' || t.status === 'verified').length / filteredTasks.length) * 100)
    : null

  return (
    <div>
      <PageHeader
        title="Analytics & Reports"
        description="All charts derive from the same incidents, maintenance tasks and network data as the other modules."
        actions={
          <>
            <select value={range} onChange={(e) => setRange(e.target.value as DateRange)} className="rounded border border-line bg-surface px-2 py-1.5" aria-label="Date range">
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="all">All records</option>
            </select>
            <select value={zoneId ?? ''} onChange={(e) => setZone(e.target.value || null)} className="rounded border border-line bg-surface px-2 py-1.5" aria-label="Zone filter">
              <option value="">All zones</option>
              {(zones.data ?? []).map((z) => (
                <option key={z.id} value={z.id}>{z.name}</option>
              ))}
            </select>
          </>
        }
      />
      {isMockMode && <MockBanner />}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Incidents in view" value={filteredIncidents.length} />
        <Kpi label="Open incidents" value={filteredIncidents.filter((i) => i.status === 'open' || i.status === 'acknowledged' || i.status === 'assigned' || i.status === 'in_progress').length} />
        <Kpi label="Maintenance tasks" value={filteredTasks.length} />
        <Kpi label="Task completion" value={completionRate === null ? 'Not available' : `${completionRate}%`} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card title="Incidents by zone">
          <ChartBox empty={incidentsByZone.every((z) => z.incidents === 0)} emptyText="No incidents in this view">
            <BarChart data={incidentsByZone}>
              <CartesianGrid strokeDasharray="3 3" stroke="#dce5e0" />
              <XAxis dataKey="zone" fontSize={11} />
              <YAxis allowDecimals={false} fontSize={11} label={{ value: 'Incidents', angle: -90, position: 'insideLeft', fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="incidents" fill={COLORS.accent} name="Incidents" />
            </BarChart>
          </ChartBox>
        </Card>

        <Card title="Monthly incident trend">
          <ChartBox empty={incidentsByMonth.length === 0} emptyText="No incidents in this view">
            <LineChart data={incidentsByMonth}>
              <CartesianGrid strokeDasharray="3 3" stroke="#dce5e0" />
              <XAxis dataKey="month" fontSize={11} />
              <YAxis allowDecimals={false} fontSize={11} label={{ value: 'Incidents', angle: -90, position: 'insideLeft', fontSize: 11 }} />
              <Tooltip />
              <Line type="monotone" dataKey="count" stroke={COLORS.critical} name="Incidents" strokeWidth={2} />
            </LineChart>
          </ChartBox>
        </Card>

        <Card title="Maintenance progress">
          <ChartBox empty={filteredTasks.length === 0} emptyText="No maintenance tasks for these incidents">
            <BarChart data={maintenanceStatus}>
              <CartesianGrid strokeDasharray="3 3" stroke="#dce5e0" />
              <XAxis dataKey="status" fontSize={11} />
              <YAxis allowDecimals={false} fontSize={11} label={{ value: 'Tasks', angle: -90, position: 'insideLeft', fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="tasks" fill={COLORS.info} name="Tasks" />
            </BarChart>
          </ChartBox>
        </Card>

        <Card title="Pipeline status distribution">
          <ChartBox empty={pipelineDistribution.every((p) => p.count === 0)} emptyText="No pipelines in this zone">
            <PieChart>
              <Pie data={pipelineDistribution} dataKey="count" nameKey="status" innerRadius={45} outerRadius={80}>
                {pipelineDistribution.map((entry) => (
                  <Cell key={entry.status} fill={COLORS[entry.status]} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ChartBox>
        </Card>

        <Card title="Supply vs demand by zone (MLD)">
          <ChartBox empty={supplyComparison.length === 0} emptyText="No supply data for this zone">
            <BarChart data={supplyComparison}>
              <CartesianGrid strokeDasharray="3 3" stroke="#dce5e0" />
              <XAxis dataKey="zone" fontSize={11} />
              <YAxis fontSize={11} label={{ value: 'MLD', angle: -90, position: 'insideLeft', fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="demand" fill={COLORS.info} name="Demand" />
              <Bar dataKey="supply" fill={COLORS.accent} name="Supply" />
            </BarChart>
          </ChartBox>
        </Card>

        <Card title="Building consumption, 14 days (total litres, mock)">
          <ChartBox empty={buildingTrend.length === 0} emptyText="No buildings in this zone">
            <LineChart data={buildingTrend}>
              <CartesianGrid strokeDasharray="3 3" stroke="#dce5e0" />
              <XAxis dataKey="day" fontSize={11} />
              <YAxis fontSize={11} label={{ value: 'Litres', angle: -90, position: 'insideLeft', fontSize: 11 }} />
              <Tooltip />
              <Line type="monotone" dataKey="litres" stroke={COLORS.accent} name="Litres" strokeWidth={2} />
            </LineChart>
          </ChartBox>
        </Card>

        <Card title="Waterlogging hotspots by risk">
          <ChartBox empty={hotspotDistribution.every((h) => h.hotspots === 0)} emptyText="No hotspots in this zone">
            <BarChart data={hotspotDistribution}>
              <CartesianGrid strokeDasharray="3 3" stroke="#dce5e0" />
              <XAxis dataKey="risk" fontSize={11} />
              <YAxis allowDecimals={false} fontSize={11} label={{ value: 'Hotspots', angle: -90, position: 'insideLeft', fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="hotspots" fill={COLORS.warning} name="Hotspots" />
            </BarChart>
          </ChartBox>
        </Card>
      </div>
    </div>
  )
}

function Kpi({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-md border border-line bg-surface p-3">
      <p className="text-[12px] text-muted">{label}</p>
      <p className="mt-1 text-[20px] font-semibold text-deep">{value}</p>
    </div>
  )
}

function ChartBox({ empty, emptyText, children }: { empty: boolean; emptyText: string; children: React.ReactElement }) {
  if (empty) return <div className="flex h-56 items-center justify-center"><EmptyState title={emptyText} /></div>
  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        {children}
      </ResponsiveContainer>
    </div>
  )
}
