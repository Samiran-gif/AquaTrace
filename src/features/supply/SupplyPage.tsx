import { useMemo } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, EmptyState, ErrorState, LoadingState, MockBanner, PageHeader, Badge, errorMessage } from '../../components/ui'
import { useSupplyPoints, useSupplyPredictions, useZones } from '../../hooks/useAquaData'
import { isMockMode } from '../../services'
import { useZoneFilter } from '../../store/zoneStore'
import { MAP_COLORS } from '../../components/maps/CityMap'
import type { Severity } from '../../types'

const RISK_COLOR: Record<Severity, string> = { low: MAP_COLORS.normal, medium: MAP_COLORS.warning, high: MAP_COLORS.critical, critical: MAP_COLORS.critical }

export default function SupplyPage() {
  const points = useSupplyPoints()
  const predictions = useSupplyPredictions()
  const zones = useZones()
  const zoneId = useZoneFilter((state) => state.zoneId)
  const setZone = useZoneFilter((state) => state.setZone)

  const zoneName = (id: string) => zones.data?.find((z) => z.id === id)?.name ?? id

  const rows = useMemo(
    () => (points.data ?? []).filter((p) => !zoneId || p.zoneId === zoneId).map((p) => ({ ...p, zone: zoneName(p.zoneId), balance: +(p.supplyMld - p.demandMld).toFixed(1) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [points.data, zoneId, zones.data],
  )

  const riskCounts = useMemo(() => {
    const counts: Record<Severity, number> = { low: 0, medium: 0, high: 0, critical: 0 }
    for (const p of points.data ?? []) counts[p.shortageRisk]++
    return (Object.keys(counts) as Severity[]).map((risk) => ({ risk, zones: counts[risk] }))
  }, [points.data])

  if (points.isPending) return <LoadingState label="Loading supply data" />
  if (points.isError && !points.data) return <ErrorState message={errorMessage(points.error)} onRetry={() => points.refetch()} />

  const predictionFor = (id: string) => predictions.data?.find((p) => p.zoneId === id)

  return (
    <div>
      <PageHeader
        title="Supply Reliability"
        description="Zone-wise supply against demand. Predictions are mock until the ML backend is connected."
      />
      {isMockMode && <MockBanner />}

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Demand vs supply by zone (MLD)">
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#dce5e0" />
                <XAxis dataKey="zone" fontSize={11} />
                <YAxis fontSize={11} label={{ value: 'Million litres/day', angle: -90, position: 'insideLeft', fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="demandMld" name="Demand" fill="#468db5" />
                <Bar dataKey="supplyMld" name="Supply" fill="#258a91" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title="Shortage risk distribution (zones)">
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={riskCounts}>
                <CartesianGrid strokeDasharray="3 3" stroke="#dce5e0" />
                <XAxis dataKey="risk" fontSize={11} />
                <YAxis allowDecimals={false} fontSize={11} label={{ value: 'Zones', angle: -90, position: 'insideLeft', fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="zones">
                  {riskCounts.map((entry) => (
                    <Cell key={entry.risk} fill={RISK_COLOR[entry.risk]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="mt-4">
        <Card
          title="Zone supply detail"
          action={
            <select value={zoneId ?? ''} onChange={(e) => setZone(e.target.value || null)} className="rounded border border-line bg-surface px-2 py-1 text-[12px]" aria-label="Filter by zone">
              <option value="">All zones</option>
              {(zones.data ?? []).map((z) => (
                <option key={z.id} value={z.id}>{z.name}</option>
              ))}
            </select>
          }
        >
          {rows.length === 0 ? (
            <EmptyState title="No zones match the selected filter" />
          ) : (
            <div className="-mx-4 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left">
                <thead className="border-y border-line text-[11px] text-muted uppercase">
                  <tr>
                    <th className="px-4 py-2 font-medium">Zone</th>
                    <th className="px-4 py-2 font-medium">Demand</th>
                    <th className="px-4 py-2 font-medium">Supply</th>
                    <th className="px-4 py-2 font-medium">Balance</th>
                    <th className="px-4 py-2 font-medium">Shortage risk</th>
                    <th className="px-4 py-2 font-medium">24 h predicted shortfall (mock)</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const prediction = predictionFor(row.zoneId)
                    return (
                      <tr key={row.zoneId} className="border-b border-line last:border-0">
                        <td className="px-4 py-2 font-medium text-deep">{row.zone}</td>
                        <td className="px-4 py-2">{row.demandMld.toFixed(1)} MLD</td>
                        <td className="px-4 py-2">{row.supplyMld.toFixed(1)} MLD</td>
                        <td className={`px-4 py-2 ${row.balance < 0 ? 'text-critical' : 'text-success'}`}>{row.balance > 0 ? '+' : ''}{row.balance.toFixed(1)} MLD</td>
                        <td className="px-4 py-2"><Badge tone={row.shortageRisk === 'high' || row.shortageRisk === 'critical' ? 'critical' : row.shortageRisk === 'medium' ? 'warning' : 'success'}>{row.shortageRisk}</Badge></td>
                        <td className="px-4 py-2">{prediction ? `${prediction.predictedShortfallMld.toFixed(1)} MLD (${prediction.confidencePct}% conf.)` : 'Not available'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
