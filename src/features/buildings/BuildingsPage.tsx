import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Search } from 'lucide-react'
import { Card, EmptyState, ErrorState, LoadingState, MockBanner, PageHeader, errorMessage, SeverityBadge, Badge } from '../../components/ui'
import { useBuildings, useIncidents, useZones } from '../../hooks/useAquaData'
import { isMockMode } from '../../services'
import { useZoneFilter } from '../../store/zoneStore'
import { MAP_COLORS } from '../../components/maps/CityMap'
import type { Building } from '../../types'
import { formatDateTime } from '../../utils/format'

const BUILDING_STATUS_LABEL: Record<Building['status'], string> = {
  normal: 'Normal',
  unusual: 'Unusual pattern',
  potential_wastage: 'Potential wastage',
}
const BUILDING_STATUS_TONE: Record<Building['status'], 'success' | 'warning' | 'critical'> = {
  normal: 'success',
  unusual: 'warning',
  potential_wastage: 'critical',
}

export default function BuildingsPage() {
  const buildings = useBuildings()
  const zones = useZones()
  const incidents = useIncidents()
  const zoneId = useZoneFilter((state) => state.zoneId)
  const setZone = useZoneFilter((state) => state.setZone)
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const visible = useMemo(
    () =>
      (buildings.data ?? []).filter(
        (b) => (!zoneId || b.zoneId === zoneId) && (!query || b.name.toLowerCase().includes(query.toLowerCase()) || b.id.toLowerCase().includes(query.toLowerCase())),
      ),
    [buildings.data, zoneId, query],
  )

  const selected = buildings.data?.find((b) => b.id === selectedId) ?? null
  const relatedIncidents = (incidents.data ?? []).filter((i) => selected && i.coordinates.join() === selected.coordinates.join())

  if (buildings.isPending) return <LoadingState label="Loading buildings" />
  if (buildings.isError && !buildings.data) return <ErrorState message={errorMessage(buildings.error)} onRetry={() => buildings.refetch()} />

  const chart = selected
    ? selected.dailyLiters.map((value, index) => ({ day: `D-${selected.dailyLiters.length - index}`, liters: value, average: selected.averageDailyLiters }))
    : []

  return (
    <div>
      <PageHeader title="Building Wastage" description="Consumption monitoring. Flags indicate possible wastage, not confirmed leaks." />
      {isMockMode && <MockBanner />}

      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Monitored buildings" className="xl:col-span-2">
          <div className="mb-3 flex flex-wrap gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search building"
                className="w-full rounded border border-line bg-bg py-1.5 pr-3 pl-8 focus:border-accent focus:outline-none"
                aria-label="Search buildings"
              />
            </div>
            <select value={zoneId ?? ''} onChange={(e) => setZone(e.target.value || null)} className="rounded border border-line bg-surface px-2 py-1.5" aria-label="Filter by zone">
              <option value="">All zones</option>
              {(zones.data ?? []).map((z) => (
                <option key={z.id} value={z.id}>{z.name}</option>
              ))}
            </select>
          </div>
          {visible.length === 0 ? (
            <EmptyState title="No buildings match" />
          ) : (
            <div className="-mx-4 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left">
                <thead className="border-y border-line text-[11px] text-muted uppercase">
                  <tr>
                    <th className="px-4 py-2 font-medium">Building</th>
                    <th className="px-4 py-2 font-medium">Zone</th>
                    <th className="px-4 py-2 font-medium">Last reading</th>
                    <th className="px-4 py-2 font-medium">14-day average</th>
                    <th className="px-4 py-2 font-medium">Status</th>
                    <th className="px-4 py-2 font-medium">Last reading time</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((b) => (
                    <tr key={b.id} onClick={() => setSelectedId(b.id)} className={`cursor-pointer border-b border-line last:border-0 hover:bg-bg/60 ${selectedId === b.id ? 'bg-accent/5' : ''}`}>
                      <td className="px-4 py-2"><span className="font-medium text-deep">{b.name}</span><p className="text-[11px] text-muted">{b.id}</p></td>
                      <td className="px-4 py-2">{zones.data?.find((z) => z.id === b.zoneId)?.name ?? b.zoneId}</td>
                      <td className="px-4 py-2">{b.lastReadingLiters.toLocaleString()} L</td>
                      <td className="px-4 py-2">{b.averageDailyLiters.toLocaleString()} L</td>
                      <td className="px-4 py-2"><Badge tone={BUILDING_STATUS_TONE[b.status]}>{BUILDING_STATUS_LABEL[b.status]}</Badge></td>
                      <td className="px-4 py-2 whitespace-nowrap text-muted">{formatDateTime(b.lastReadingAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title={selected ? `${selected.name}` : 'Building details'}>
          {!selected ? (
            <EmptyState title="No building selected" description="Choose a building to view its consumption history." />
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2">
                <Badge tone={BUILDING_STATUS_TONE[selected.status]}>{BUILDING_STATUS_LABEL[selected.status]}</Badge>
                <Badge>{zones.data?.find((z) => z.id === selected.zoneId)?.name ?? selected.zoneId}</Badge>
              </div>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#dce5e0" />
                    <XAxis dataKey="day" fontSize={11} />
                    <YAxis fontSize={11} label={{ value: 'Litres/day', angle: -90, position: 'insideLeft', fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="liters" name="Daily consumption" stroke={MAP_COLORS.zone} dot={false} />
                    <Line type="monotone" dataKey="average" name="14-day average" stroke="#718078" strokeDasharray="4 4" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p className="text-[12px] text-muted">
                Last reading is {(selected.lastReadingLiters / selected.averageDailyLiters).toFixed(1)}x the average.
                {selected.status === 'potential_wastage' ? ' Verify on site before treating as a confirmed leak.' : ''}
              </p>
              <div>
                <h3 className="mb-1.5">Related incidents</h3>
                {relatedIncidents.length === 0 ? (
                  <p className="text-muted">None linked.</p>
                ) : (
                  <ul className="flex flex-col gap-1.5">
                    {relatedIncidents.map((incident) => (
                      <li key={incident.id} className="flex items-center justify-between gap-2 rounded border border-line px-2.5 py-1.5">
                        <Link to={`/incidents?id=${incident.id}`} className="text-accent hover:underline">{incident.id}</Link>
                        <SeverityBadge severity={incident.severity} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <Link to="/network" className="text-[12px] text-accent hover:underline">Show on City Network</Link>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
