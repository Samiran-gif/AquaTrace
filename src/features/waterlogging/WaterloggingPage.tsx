import { useMemo } from 'react'
import { Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell, Pie, PieChart, CartesianGrid } from 'recharts'
import { Badge, Card, EmptyState, ErrorState, LoadingState, MockBanner, PageHeader, SeverityBadge, errorMessage } from '../../components/ui'
import { useHotspots, useRainfall, useZones, useIncidents } from '../../hooks/useAquaData'
import { isMockMode } from '../../services'
import { useZoneFilter } from '../../store/zoneStore'
import { MAP_COLORS } from '../../components/maps/CityMap'
import type { Severity } from '../../types'
import { Link } from 'react-router-dom'
import { RAINFALL_MONTHLY } from '../../mocks/cityData'

const RISK_ORDER: Severity[] = ['low', 'medium', 'high', 'critical']
const RISK_COLOR: Record<Severity, string> = { low: MAP_COLORS.info, medium: MAP_COLORS.warning, high: MAP_COLORS.critical, critical: MAP_COLORS.critical }

export default function WaterloggingPage() {
  const hotspots = useHotspots()
  const rainfall = useRainfall()
  const zones = useZones()
  const incidents = useIncidents()
  const zoneId = useZoneFilter((state) => state.zoneId)
  const setZone = useZoneFilter((state) => state.setZone)

  const visible = useMemo(() => (hotspots.data ?? []).filter((h) => !zoneId || h.zoneId === zoneId), [hotspots.data, zoneId])

  const distribution = useMemo(
    () => RISK_ORDER.map((risk) => ({ risk, hotspots: visible.filter((h) => h.risk === risk).length })),
    [visible],
  )

  if (hotspots.isPending) return <LoadingState label="Loading waterlogging data" />
  if (hotspots.isError && !hotspots.data) return <ErrorState message={errorMessage(hotspots.error)} onRetry={() => hotspots.refetch()} />

  const zoneName = (id: string) => zones.data?.find((z) => z.id === id)?.name ?? id
  const rainfallData = RAINFALL_MONTHLY
  const linked = (incidents.data ?? []).filter((i) => i.category === 'waterlogging' || i.category === 'drainage_overflow')

  return (
    <div>
      <PageHeader
        title="Waterlogging Monitoring"
        description="Hotspots, drainage overflow and rainfall. Rainfall values are prototype data."
        actions={
          <select value={zoneId ?? ''} onChange={(e) => setZone(e.target.value || null)} className="rounded border border-line bg-surface px-2 py-1.5" aria-label="Filter by zone">
            <option value="">All zones</option>
            {(zones.data ?? []).map((z) => (
              <option key={z.id} value={z.id}>{z.name}</option>
            ))}
          </select>
        }
      />
      {isMockMode && <MockBanner />}

      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Rainfall, last six months (mm, mock)" className="xl:col-span-2">
          {rainfall.isError ? (
            <ErrorState message={errorMessage(rainfall.error)} />
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={rainfallData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#dce5e0" />
                  <XAxis dataKey="month" fontSize={11} />
                  <YAxis fontSize={11} label={{ value: 'mm', angle: -90, position: 'insideLeft', fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="mm" name="Rainfall (mm)" stroke="#468db5" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
        <Card title="Hotspots by risk">
          <div className="h-56">
            {visible.length === 0 ? (
              <EmptyState title="No hotspots in this zone" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={distribution.filter((d) => d.hotspots > 0)} dataKey="hotspots" nameKey="risk" innerRadius={40} outerRadius={70}>
                    {distribution.filter((d) => d.hotspots > 0).map((entry) => (
                      <Cell key={entry.risk} fill={RISK_COLOR[entry.risk]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card title="Hotspots" className="xl:col-span-2">
          {visible.length === 0 ? (
            <EmptyState title="No hotspots match this zone" />
          ) : (
            <div className="-mx-4 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left">
                <thead className="border-y border-line text-[11px] text-muted uppercase">
                  <tr>
                    <th className="px-4 py-2 font-medium">Hotspot</th>
                    <th className="px-4 py-2 font-medium">Zone</th>
                    <th className="px-4 py-2 font-medium">Risk</th>
                    <th className="px-4 py-2 font-medium">Drainage overflow</th>
                    <th className="px-4 py-2 font-medium">Historical events</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((h) => (
                    <tr key={h.id} className="border-b border-line last:border-0">
                      <td className="px-4 py-2"><span className="font-medium text-deep">{h.name}</span><p className="text-[11px] text-muted">{h.id}</p></td>
                      <td className="px-4 py-2">{zoneName(h.zoneId)}</td>
                      <td className="px-4 py-2"><SeverityBadge severity={h.risk} /></td>
                      <td className="px-4 py-2">{h.drainageOverflow ? <Badge tone="critical">Yes</Badge> : 'No'}</td>
                      <td className="px-4 py-2">{h.historicalEvents}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <Card title="Linked incidents">
          {linked.length === 0 ? (
            <EmptyState title="No waterlogging incidents" />
          ) : (
            <ul className="flex flex-col gap-2">
              {linked.map((i) => (
                <li key={i.id} className="rounded border border-line px-2.5 py-2">
                  <Link to={`/incidents?id=${i.id}`} className="font-medium text-accent hover:underline">{i.id}</Link>
                  <p className="text-[12px] text-muted">{i.title}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}
