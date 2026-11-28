import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import gsap from 'gsap'
import { ArrowRight } from 'lucide-react'
import { MockBanner, PageHeader, StatTile, Card, LoadingState, ErrorState, EmptyState, errorMessage, SeverityBadge, IncidentStatusBadge } from '../../components/ui'
import { useAnomalies, useIncidents, useMaintenance, useOverview, usePipelines, useZones, useSupplyPredictions, useHotspots, useSupplyPoints } from '../../hooks/useAquaData'
import { useZoneFilter } from '../../store/zoneStore'
import { isMockMode } from '../../services'
import { formatDateTime, formatTimeAgo } from '../../utils/format'
import { CityMapPreview } from './CityMapPreview'

export function DashboardPage() {
  const location = useLocation()
  const portalReveal = Boolean((location.state as { portalReveal?: boolean } | null)?.portalReveal)
  const containerRef = useRef<HTMLDivElement>(null)
  const hasRevealedRef = useRef(false)

  const overview = useOverview()
  const incidents = useIncidents()
  const zones = useZones()
  const pipelines = usePipelines()
  const anomalies = useAnomalies()
  const maintenance = useMaintenance()
  const predictions = useSupplyPredictions()
  const supply = useSupplyPoints()
  const hotspots = useHotspots()
  const zoneId = useZoneFilter((state) => state.zoneId)

  useEffect(() => {
    if (!portalReveal || hasRevealedRef.current || overview.isPending || overview.isError) return
    const reducedMotion =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reducedMotion) {
      hasRevealedRef.current = true
      return
    }

    const root = containerRef.current
    if (!root) return
    hasRevealedRef.current = true

    const ctx = gsap.context(() => {
      gsap.from(root, {
        opacity: 0,
        duration: 0.38,
        ease: 'power2.out',
        clearProps: 'opacity',
      })
      gsap.from('[data-dashboard-stagger]', {
        y: 14,
        opacity: 0,
        duration: 0.44,
        stagger: 0.045,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      })
    }, containerRef)

    return () => ctx.revert()
  }, [portalReveal, overview.isPending, overview.isError])

  if (overview.isPending) return <LoadingState label="Loading dashboard" />
  if (overview.isError && !overview.data) return <ErrorState message={errorMessage(overview.error)} onRetry={() => overview.refetch()} />

  const data = overview.data
  const recentIncidents = (incidents.data ?? []).filter((i) => !zoneId || i.zoneId === zoneId).slice(0, 6)
  const pipelineCounts = {
    normal: pipelines.data?.filter((p) => p.status === 'normal').length ?? 0,
    warning: pipelines.data?.filter((p) => p.status === 'warning').length ?? 0,
    critical: pipelines.data?.filter((p) => p.status === 'critical').length ?? 0,
  }

  return (
    <div
      ref={containerRef}
      className={portalReveal ? 'relative rounded-lg shadow-[0_0_48px_rgba(37,138,145,0.14)]' : undefined}
    >
      <PageHeader
        title="Dashboard"
        description="City-wide water infrastructure status"
      />
      {isMockMode && <MockBanner />}

      <div data-dashboard-stagger className="grid grid-cols-2 gap-3 xl:grid-cols-6">
        <StatTile label="Monitored assets" value={data.monitoredAssets} hint="Assets and pipelines" />
        <StatTile label="Active incidents" value={data.activeIncidents} tone="critical" hint="Not yet resolved" />
        <StatTile label="Critical pipeline alerts" value={data.criticalPipelineAlerts} tone="critical" />
        <StatTile label="Zones with supply risk" value={data.zonesWithSupplyRisk} tone="warning" />
        <StatTile label="Pending inspections" value={data.pendingInspections} tone="info" />
        <StatTile label="Open maintenance tasks" value={data.openMaintenanceTasks} tone="info" />
      </div>

      <div data-dashboard-stagger className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card
          title="City overview"
          className="xl:col-span-2"
          action={
            <Link to="/network" className="inline-flex items-center gap-1 text-[12px] font-medium text-accent hover:underline">
              Open City Network <ArrowRight className="size-3.5" />
            </Link>
          }
        >
          <CityMapPreview />
        </Card>

        <Card title="Intelligence summary">
          <ul className="flex flex-col gap-3">
            <li className="flex items-start justify-between gap-2">
              <div>
                <p className="font-medium text-deep">Pipeline health</p>
                <p className="text-muted">{pipelineCounts.normal} normal, {pipelineCounts.warning} warning, {pipelineCounts.critical} critical</p>
              </div>
              <Link to="/pipelines" className="text-[12px] text-accent hover:underline">View</Link>
            </li>
            <li className="flex items-start justify-between gap-2">
              <div>
                <p className="font-medium text-deep">Pipeline anomalies</p>
                <p className="text-muted">{anomalies.data?.filter((a) => a.status === 'open').length ?? 0} open (ML output placeholder)</p>
              </div>
              <Link to="/pipelines" className="text-[12px] text-accent hover:underline">View</Link>
            </li>
            <li className="flex items-start justify-between gap-2">
              <div>
                <p className="font-medium text-deep">Supply reliability</p>
                <p className="text-muted">
                  {supply.data?.filter((s) => s.shortageRisk !== 'low').length ?? 0} zones with elevated shortage risk (mock prediction)
                </p>
              </div>
              <span className="text-[11px] text-muted">{predictions.data?.length ?? 0} predictions</span>
            </li>
            <li className="flex items-start justify-between gap-2">
              <div>
                <p className="font-medium text-deep">Waterlogging risk</p>
                <p className="text-muted">{hotspots.data?.filter((h) => h.risk === 'high').length ?? 0} high-risk hotspots</p>
              </div>
              <span className="text-[11px] text-muted">{hotspots.data?.length ?? 0} tracked</span>
            </li>
          </ul>
        </Card>
      </div>

      <div data-dashboard-stagger className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card
          title="Recent incidents"
          className="xl:col-span-2"
          action={<Link to="/incidents" className="text-[12px] font-medium text-accent hover:underline">All incidents</Link>}
        >
          {incidents.isPending && <LoadingState />}
          {incidents.isError && <ErrorState message={errorMessage(incidents.error)} onRetry={() => incidents.refetch()} />}
          {incidents.data && recentIncidents.length === 0 && <EmptyState title="No incidents in this zone" />}
          {incidents.data && recentIncidents.length > 0 && (
            <div className="-mx-4 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left">
                <thead className="border-y border-line text-[11px] text-muted uppercase">
                  <tr>
                    <th className="px-4 py-2 font-medium">Incident</th>
                    <th className="px-4 py-2 font-medium">Location</th>
                    <th className="px-4 py-2 font-medium">Asset</th>
                    <th className="px-4 py-2 font-medium">Severity</th>
                    <th className="px-4 py-2 font-medium">Status</th>
                    <th className="px-4 py-2 font-medium">Reported</th>
                  </tr>
                </thead>
                <tbody>
                  {recentIncidents.map((incident) => (
                    <tr key={incident.id} className="border-b border-line last:border-0 hover:bg-bg/60">
                      <td className="px-4 py-2">
                        <Link to={`/incidents?id=${incident.id}`} className="font-medium text-deep hover:text-accent">{incident.id}</Link>
                        <p className="text-[12px] text-muted">{incident.title}</p>
                      </td>
                      <td className="px-4 py-2">{incident.locationLabel}</td>
                      <td className="px-4 py-2 text-muted">{incident.assetId ?? incident.pipelineId ?? '—'}</td>
                      <td className="px-4 py-2"><SeverityBadge severity={incident.severity} /></td>
                      <td className="px-4 py-2"><IncidentStatusBadge status={incident.status} /></td>
                      <td className="px-4 py-2 whitespace-nowrap text-muted" title={formatDateTime(incident.reportedAt)}>{formatTimeAgo(incident.reportedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Zone overview">
          <ul className="flex flex-col divide-y divide-line">
            {(zones.data ?? []).map((zone) => {
              const point = supply.data?.find((s) => s.zoneId === zone.id)
              const openIncidents = (incidents.data ?? []).filter((i) => i.zoneId === zone.id && i.status !== 'resolved' && i.status !== 'verified').length
              return (
                <li key={zone.id} className="flex items-center justify-between py-2">
                  <div>
                    <p className="font-medium text-deep">{zone.name}</p>
                    <p className="text-[12px] text-muted">
                      {openIncidents} open incidents · supply risk {zone.supplyRisk}
                    </p>
                  </div>
                  {point && (
                    <span className="text-[12px] text-muted">
                      {point.supplyMld.toFixed(1)} / {point.demandMld.toFixed(1)} MLD
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        </Card>
      </div>

      <div data-dashboard-stagger className="mt-4">
        <Card
          title="Maintenance overview"
          action={<Link to="/maintenance" className="text-[12px] font-medium text-accent hover:underline">Open maintenance</Link>}
        >
          {maintenance.isPending && <LoadingState />}
          {maintenance.data && (
            <div className="grid gap-3 md:grid-cols-3">
              {maintenance.data.slice(0, 3).map((task) => (
                <div key={task.id} className="rounded border border-line p-3">
                  <p className="font-medium text-deep">{task.id} · {task.assignedStaff}</p>
                  <p className="mt-0.5 text-[12px] text-muted">Incident {task.incidentId} · scheduled {task.scheduledDate}</p>
                  <p className="mt-2 text-[12px] capitalize text-ink">Status: {task.status.replace('_', ' ')}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
