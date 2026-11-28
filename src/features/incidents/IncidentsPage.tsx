import { useEffect, useMemo, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, Search, X } from 'lucide-react'
import { Badge, Button, Card, EmptyState, ErrorState, IncidentStatusBadge, LoadingState, MockBanner, PageHeader, SeverityBadge, errorMessage } from '../../components/ui'
import { useAssets, useCreateIncident, useIncidents, useUpdateIncidentStatus, useZones } from '../../hooks/useAquaData'
import { isMockMode } from '../../services'
import type { Incident, IncidentCategory, IncidentStatus, Severity } from '../../types'
import { formatDateTime, formatTimeAgo } from '../../utils/format'

const CATEGORY_LABEL: Record<IncidentCategory, string> = {
  pipeline_anomaly: 'Pipeline anomaly',
  potential_leakage: 'Potential leakage',
  building_wastage: 'Building wastage',
  supply_shortage: 'Supply shortage',
  waterlogging: 'Waterlogging',
  drainage_overflow: 'Drainage overflow',
}

const STATUS_LABEL: Record<IncidentStatus, string> = {
  open: 'Open',
  acknowledged: 'Acknowledged',
  assigned: 'Assigned',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  verified: 'Verified',
}

const SEVERITY_ORDER: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 }

/** Next status options for the workflow. Verified closes the loop after resolved. */
const NEXT_STATUSES: Record<IncidentStatus, IncidentStatus[]> = {
  open: ['acknowledged'],
  acknowledged: ['assigned'],
  assigned: ['in_progress'],
  in_progress: ['resolved'],
  resolved: ['verified', 'in_progress'],
  verified: [],
}

const createSchema = z.object({
  title: z.string().trim().min(5, 'Enter at least 5 characters').max(120),
  description: z.string().trim().min(10, 'Describe the issue in at least 10 characters').max(1000),
  category: z.enum(['pipeline_anomaly', 'potential_leakage', 'building_wastage', 'supply_shortage', 'waterlogging', 'drainage_overflow']),
  severity: z.enum(['low', 'medium', 'high', 'critical']),
  zoneId: z.string().min(1, 'Select a zone'),
  locationLabel: z.string().trim().min(3, 'Enter a location').max(120),
  assetId: z.string(),
})

type CreateForm = z.infer<typeof createSchema>

export default function IncidentsPage() {
  const incidents = useIncidents()
  const zones = useZones()
  const assets = useAssets()
  const [searchParams, setSearchParams] = useSearchParams()
  const createIncident = useCreateIncident()
  const updateStatus = useUpdateIncidentStatus()

  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<IncidentStatus | 'all'>('all')
  const [severityFilter, setSeverityFilter] = useState<Severity | 'all'>('all')
  const [zoneFilter, setZoneFilter] = useState<string>('all')
  const [sortKey, setSortKey] = useState<'reported' | 'severity'>('reported')
  const [selectedId, setSelectedId] = useState<string | null>(searchParams.get('id'))
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    const id = searchParams.get('id')
    if (id) setSelectedId(id)
  }, [searchParams])

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase()
    const list = (incidents.data ?? []).filter((incident) => {
      if (statusFilter !== 'all' && incident.status !== statusFilter) return false
      if (severityFilter !== 'all' && incident.severity !== severityFilter) return false
      if (zoneFilter !== 'all' && incident.zoneId !== zoneFilter) return false
      if (term && !`${incident.id} ${incident.title} ${incident.locationLabel} ${incident.assetId ?? ''}`.toLowerCase().includes(term)) return false
      return true
    })
    return list.sort((a, b) =>
      sortKey === 'severity'
        ? SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
        : new Date(b.reportedAt).getTime() - new Date(a.reportedAt).getTime(),
    )
  }, [incidents.data, query, statusFilter, severityFilter, zoneFilter, sortKey])

  const selected = incidents.data?.find((i) => i.id === selectedId) ?? null
  const zoneName = (id: string) => zones.data?.find((z) => z.id === id)?.name ?? id

  const openDrawer = (id: string) => {
    setSelectedId(id)
    setSearchParams({ id })
  }
  const closeDrawer = () => {
    setSelectedId(null)
    setSearchParams({})
  }

  if (incidents.isPending) return <LoadingState label="Loading incidents" />
  if (incidents.isError && !incidents.data) return <ErrorState message={errorMessage(incidents.error)} onRetry={() => incidents.refetch()} />

  return (
    <div>
      <PageHeader
        title="Incidents"
        description="Central incident register shared by all modules."
        actions={
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus className="size-4" /> New incident
          </Button>
        }
      />
      {isMockMode && <MockBanner />}

      <Card>
        <div className="mb-3 flex flex-wrap gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search ID, title, location, asset"
              className="w-full rounded border border-line bg-bg py-1.5 pr-3 pl-8 focus:border-accent focus:outline-none"
              aria-label="Search incidents"
            />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as IncidentStatus | 'all')} className="rounded border border-line bg-surface px-2 py-1.5" aria-label="Filter by status">
            <option value="all">All statuses</option>
            {(Object.keys(STATUS_LABEL) as IncidentStatus[]).map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s]}</option>
            ))}
          </select>
          <select value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value as Severity | 'all')} className="rounded border border-line bg-surface px-2 py-1.5" aria-label="Filter by severity">
            <option value="all">All severities</option>
            {(['critical', 'high', 'medium', 'low'] as Severity[]).map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select value={zoneFilter} onChange={(e) => setZoneFilter(e.target.value)} className="rounded border border-line bg-surface px-2 py-1.5" aria-label="Filter by zone">
            <option value="all">All zones</option>
            {(zones.data ?? []).map((zone) => (
              <option key={zone.id} value={zone.id}>{zone.name}</option>
            ))}
          </select>
          <select value={sortKey} onChange={(e) => setSortKey(e.target.value as 'reported' | 'severity')} className="rounded border border-line bg-surface px-2 py-1.5" aria-label="Sort incidents">
            <option value="reported">Newest first</option>
            <option value="severity">Highest severity</option>
          </select>
        </div>

        {visible.length === 0 ? (
          <EmptyState title="No incidents match these filters" />
        ) : (
          <div className="-mx-4 overflow-x-auto">
            <table className="w-full min-w-[820px] text-left">
              <thead className="border-y border-line text-[11px] text-muted uppercase">
                <tr>
                  <th className="px-4 py-2 font-medium">ID</th>
                  <th className="px-4 py-2 font-medium">Title</th>
                  <th className="px-4 py-2 font-medium">Category</th>
                  <th className="px-4 py-2 font-medium">Location</th>
                  <th className="px-4 py-2 font-medium">Severity</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium">Reported</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((incident) => (
                  <tr
                    key={incident.id}
                    onClick={() => openDrawer(incident.id)}
                    className={`cursor-pointer border-b border-line last:border-0 hover:bg-bg/60 ${selectedId === incident.id ? 'bg-accent/5' : ''}`}
                  >
                    <td className="px-4 py-2 font-medium text-deep">{incident.id}</td>
                    <td className="px-4 py-2">{incident.title}</td>
                    <td className="px-4 py-2 text-muted">{CATEGORY_LABEL[incident.category]}</td>
                    <td className="px-4 py-2">{incident.locationLabel}</td>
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

      {selected && (
        <IncidentDrawer
          incident={selected}
          zoneName={zoneName(selected.zoneId)}
          onClose={closeDrawer}
          onStatusChange={(status) => updateStatus.mutate({ id: selected.id, status })}
          statusPending={updateStatus.isPending}
          statusError={updateStatus.isError ? errorMessage(updateStatus.error) : null}
        />
      )}

      {creating && (
        <CreateIncidentDialog
          zones={zones.data ?? []}
          assets={assets.data ?? []}
          submitting={createIncident.isPending}
          submitError={createIncident.isError ? errorMessage(createIncident.error) : null}
          onClose={() => {
            setCreating(false)
            createIncident.reset()
          }}
          onSubmit={(values) =>
            createIncident.mutate(
              { ...values, assetId: values.assetId || null },
              {
                onSuccess: (created) => {
                  setCreating(false)
                  openDrawer(created.id)
                },
              },
            )
          }
        />
      )}
    </div>
  )
}

function IncidentDrawer({
  incident,
  zoneName,
  onClose,
  onStatusChange,
  statusPending,
  statusError,
}: {
  incident: Incident
  zoneName: string
  onClose: () => void
  onStatusChange: (status: IncidentStatus) => void
  statusPending: boolean
  statusError: string | null
}) {
  const next = NEXT_STATUSES[incident.status]
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button type="button" className="absolute inset-0 bg-black/30" onClick={onClose} aria-label="Close details" />
      <aside className="relative flex h-full w-full max-w-md flex-col overflow-y-auto bg-surface shadow-xl" role="dialog" aria-label={`Incident ${incident.id}`}>
        <header className="flex items-start justify-between gap-3 border-b border-line p-4">
          <div>
            <p className="text-[11px] text-muted">{incident.id} · {CATEGORY_LABEL[incident.category]}</p>
            <h2 className="mt-0.5 text-[16px]">{incident.title}</h2>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 text-muted hover:bg-bg" aria-label="Close">
            <X className="size-5" />
          </button>
        </header>

        <div className="flex flex-col gap-4 p-4">
          <div className="flex flex-wrap gap-2">
            <SeverityBadge severity={incident.severity} />
            <IncidentStatusBadge status={incident.status} />
          </div>
          <p>{incident.description}</p>

          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-[13px]">
            <dt className="text-muted">Zone</dt>
            <dd>{zoneName}</dd>
            <dt className="text-muted">Location</dt>
            <dd>{incident.locationLabel}</dd>
            <dt className="text-muted">Related asset</dt>
            <dd>{incident.assetId ?? incident.pipelineId ?? 'None linked'}</dd>
            <dt className="text-muted">Assigned staff</dt>
            <dd>{incident.assignedStaff ?? 'Unassigned'}</dd>
            <dt className="text-muted">Reported</dt>
            <dd>{formatDateTime(incident.reportedAt)}</dd>
          </dl>

          <div>
            <h3 className="mb-2">Update status</h3>
            {next.length === 0 ? (
              <p className="text-muted">No further status changes.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {next.map((status) => (
                  <Button key={status} onClick={() => onStatusChange(status)} disabled={statusPending}>
                    Move to {STATUS_LABEL[status]}
                  </Button>
                ))}
              </div>
            )}
            {statusError && <p className="mt-2 text-critical">{statusError}</p>}
            {isMockMode && <p className="mt-2 text-[11px] text-muted">Prototype mode: status changes are kept in memory only.</p>}
          </div>

          <div>
            <h3 className="mb-2">History</h3>
            <ol className="flex flex-col gap-2 border-l border-line pl-3">
              {[...incident.history].reverse().map((entry, index) => (
                <li key={`${entry.at}-${index}`}>
                  <p>{entry.text}</p>
                  <p className="text-[11px] text-muted">{formatDateTime(entry.at)}</p>
                </li>
              ))}
            </ol>
          </div>

          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            <Link to="/network" className="rounded border border-line px-2.5 py-1 text-[12px] hover:bg-bg">View on City Network</Link>
            <Link to="/maintenance" className="rounded border border-line px-2.5 py-1 text-[12px] hover:bg-bg">Maintenance tasks</Link>
            <Badge>{incident.reportedAt.slice(0, 10)}</Badge>
          </div>
        </div>
      </aside>
    </div>
  )
}

function CreateIncidentDialog({
  zones,
  assets,
  submitting,
  submitError,
  onClose,
  onSubmit,
}: {
  zones: { id: string; name: string }[]
  assets: { id: string; name: string; zoneId: string }[]
  submitting: boolean
  submitError: string | null
  onClose: () => void
  onSubmit: (values: CreateForm) => void
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CreateForm>({
    resolver: zodResolver(createSchema),
    defaultValues: { title: '', description: '', category: 'pipeline_anomaly', severity: 'medium', zoneId: zones[0]?.id ?? '', locationLabel: '', assetId: '' },
  })

  const field = 'w-full rounded border border-line bg-surface px-2.5 py-1.5 focus:border-accent focus:outline-none'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" role="dialog" aria-modal="true" aria-label="Create incident">
      <form onSubmit={handleSubmit(onSubmit)} className="flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-md bg-surface shadow-xl">
        <header className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-[16px]">New incident</h2>
          <button type="button" onClick={onClose} className="rounded p-1 text-muted hover:bg-bg" aria-label="Close">
            <X className="size-5" />
          </button>
        </header>
        <div className="flex flex-col gap-3 overflow-y-auto p-4">
          <label className="flex flex-col gap-1">
            <span className="text-[12px] text-muted">Title</span>
            <input className={field} {...register('title')} />
            {errors.title && <span className="text-[12px] text-critical">{errors.title.message}</span>}
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] text-muted">Description</span>
            <textarea rows={3} className={field} {...register('description')} />
            {errors.description && <span className="text-[12px] text-critical">{errors.description.message}</span>}
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] text-muted">Category</span>
              <select className={field} {...register('category')}>
                {(Object.keys(CATEGORY_LABEL) as IncidentCategory[]).map((c) => (
                  <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] text-muted">Severity</span>
              <select className={field} {...register('severity')}>
                {(['low', 'medium', 'high', 'critical'] as Severity[]).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] text-muted">Zone</span>
              <select className={field} {...register('zoneId')}>
                {zones.map((zone) => (
                  <option key={zone.id} value={zone.id}>{zone.name}</option>
                ))}
              </select>
              {errors.zoneId && <span className="text-[12px] text-critical">{errors.zoneId.message}</span>}
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] text-muted">Related asset (optional)</span>
              <select className={field} {...register('assetId')}>
                <option value="">None</option>
                {assets.map((asset) => (
                  <option key={asset.id} value={asset.id}>{asset.id} · {asset.name}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] text-muted">Location</span>
            <input className={field} {...register('locationLabel')} />
            {errors.locationLabel && <span className="text-[12px] text-critical">{errors.locationLabel.message}</span>}
          </label>
          {submitError && <p className="text-critical">{submitError}</p>}
          {isMockMode && <p className="text-[11px] text-muted">Prototype mode: the incident is kept in memory only and is not saved to the backend.</p>}
        </div>
        <footer className="flex justify-end gap-2 border-t border-line px-4 py-3">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? 'Creating…' : 'Create incident'}
          </Button>
        </footer>
      </form>
    </div>
  )
}
