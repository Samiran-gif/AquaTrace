import { useMemo, useRef, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, Bell, X } from 'lucide-react'
import { useAssets, useBuildings, useIncidents, useMaintenance, usePipelines, useZones, useHotspots } from '../../hooks/useAquaData'
import { useSelection, useZoneFilter } from '../../store/zoneStore'
import { Badge } from './index'
import { PIPELINE_ANOMALIES } from '../../mocks/cityData'
import { isMockMode } from '../../services'

export type SearchKind = 'Asset' | 'Pipeline' | 'Building' | 'Incident' | 'Zone' | 'Maintenance'

export interface SearchResult {
  kind: SearchKind
  id: string
  label: string
  detail: string
  to: string
}

/** Global search across all modules. Each result routes to the page where the entity is shown. */
export function useGlobalSearch(query: string): SearchResult[] {
  const assets = useAssets()
  const pipelines = usePipelines()
  const buildings = useBuildings()
  const incidents = useIncidents()
  const zones = useZones()
  const maintenance = useMaintenance()

  return useMemo(() => {
    const term = query.trim().toLowerCase()
    if (term.length < 2) return []
    const hit = (...fields: string[]) => fields.some((f) => f.toLowerCase().includes(term))
    const results: SearchResult[] = []
    for (const a of assets.data ?? []) if (hit(a.id, a.name)) results.push({ kind: 'Asset', id: a.id, label: a.name, detail: a.id, to: `/network?asset=${a.id}` })
    for (const p of pipelines.data ?? []) if (hit(p.id, p.name)) results.push({ kind: 'Pipeline', id: p.id, label: p.name, detail: `${p.id} · ${p.status}`, to: `/pipelines?pipeline=${p.id}` })
    for (const b of buildings.data ?? []) if (hit(b.id, b.name)) results.push({ kind: 'Building', id: b.id, label: b.name, detail: b.id, to: `/buildings?building=${b.id}` })
    for (const i of incidents.data ?? []) if (hit(i.id, i.title, i.locationLabel)) results.push({ kind: 'Incident', id: i.id, label: i.title, detail: i.id, to: `/incidents?id=${i.id}` })
    for (const z of zones.data ?? []) if (hit(z.id, z.name)) results.push({ kind: 'Zone', id: z.id, label: z.name, detail: z.id, to: `/network` })
    for (const t of maintenance.data ?? []) if (hit(t.id, t.assignedStaff, t.incidentId)) results.push({ kind: 'Maintenance', id: t.id, label: `${t.id} · ${t.assignedStaff}`, detail: t.incidentId, to: `/maintenance?task=${t.id}` })
    return results.slice(0, 12)
  }, [query, assets.data, pipelines.data, buildings.data, incidents.data, zones.data, maintenance.data])
}

export function GlobalSearch() {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const navigate = useNavigate()
  const results = useGlobalSearch(query)
  const select = useSelection((state) => state.select)
  const setZone = useZoneFilter((state) => state.setZone)

  useEffect(() => {
    const handle = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handle)
    return () => document.removeEventListener('mousedown', handle)
  }, [])

  const choose = (result: SearchResult) => {
    if (result.kind === 'Zone') setZone(result.id)
    if (result.kind === 'Asset' || result.kind === 'Pipeline') select(result.id)
    setOpen(false)
    setQuery('')
    navigate(result.to)
  }

  return (
    <div ref={wrapRef} className="relative hidden w-64 md:block">
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden />
      <input
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false)
          if (e.key === 'Enter' && results[0]) choose(results[0])
        }}
        placeholder="Search assets, pipelines, incidents"
        aria-label="Global search"
        className="w-full rounded border border-line bg-bg py-1.5 pr-3 pl-8 text-[13px] focus:border-accent focus:outline-none"
      />
      {open && query.trim().length >= 2 && (
        <ul className="absolute top-full right-0 left-0 z-30 mt-1 max-h-80 overflow-y-auto rounded border border-line bg-surface shadow-lg">
          {results.length === 0 && <li className="px-3 py-2 text-muted">No matches</li>}
          {results.map((result) => (
            <li key={`${result.kind}-${result.id}`}>
              <button type="button" onClick={() => choose(result)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-bg">
                <span className="min-w-0">
                  <span className="block truncate text-deep">{result.label}</span>
                  <span className="block truncate text-[11px] text-muted">{result.detail}</span>
                </span>
                <Badge>{result.kind}</Badge>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export interface Notification {
  id: string
  kind: 'Critical pipeline' | 'New incident' | 'Supply warning' | 'Waterlogging' | 'Maintenance'
  text: string
  to: string
}

/** Notifications derived from current data. Labeled as prototype until a backend feed exists. */
export function useNotifications(): Notification[] {
  const pipelines = usePipelines()
  const incidents = useIncidents()
  const maintenance = useMaintenance()
  const hotspots = useHotspots()

  return useMemo(() => {
    const list: Notification[] = []
    for (const p of pipelines.data ?? []) {
      if (p.status === 'critical') list.push({ id: `n-${p.id}`, kind: 'Critical pipeline', text: `${p.id} is in critical status`, to: `/pipelines?pipeline=${p.id}` })
    }
    for (const i of (incidents.data ?? []).filter((x) => x.status === 'open')) {
      list.push({ id: `n-${i.id}`, kind: 'New incident', text: `${i.id}: ${i.title}`, to: `/incidents?id=${i.id}` })
    }
    for (const a of PIPELINE_ANOMALIES.filter((x) => x.status === 'open')) {
      list.push({ id: `n-${a.id}`, kind: 'Critical pipeline', text: `Anomaly ${a.id} on ${a.pipelineId} (mock ML output)`, to: `/pipelines?pipeline=${a.pipelineId}` })
    }
    for (const h of (hotspots.data ?? []).filter((x) => x.risk === 'high')) {
      list.push({ id: `n-${h.id}`, kind: 'Waterlogging', text: `High-risk hotspot ${h.name}`, to: '/waterlogging' })
    }
    for (const t of (maintenance.data ?? []).filter((x) => x.status === 'pending' || x.status === 'scheduled')) {
      list.push({ id: `n-${t.id}`, kind: 'Maintenance', text: `${t.id} pending for ${t.assignedStaff}`, to: `/maintenance?task=${t.id}` })
    }
    return list
  }, [pipelines.data, incidents.data, maintenance.data, hotspots.data])
}

export function NotificationPanel() {
  const [open, setOpen] = useState(false)
  const notifications = useNotifications()
  const navigate = useNavigate()

  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} className="relative rounded p-1.5 text-muted hover:bg-bg" aria-label="Notifications" aria-expanded={open}>
        <Bell className="size-5" />
        {notifications.length > 0 && <span className="absolute top-0.5 right-0.5 flex size-4 items-center justify-center rounded-full bg-critical text-[9px] font-semibold text-white">{notifications.length}</span>}
      </button>
      {open && (
        <div className="absolute top-full right-0 z-40 mt-2 w-80 rounded border border-line bg-surface shadow-lg">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <p className="font-semibold text-deep">Notifications</p>
            <button type="button" onClick={() => setOpen(false)} className="text-muted" aria-label="Close notifications"><X className="size-4" /></button>
          </div>
          {isMockMode && <p className="border-b border-line bg-warning/10 px-3 py-1.5 text-[11px] text-[#7a5418]">Prototype notifications derived from mock data.</p>}
          {notifications.length === 0 ? (
            <p className="px-3 py-4 text-muted">No notifications.</p>
          ) : (
            <ul className="max-h-80 divide-y divide-line overflow-y-auto">
              {notifications.map((n) => (
                <li key={n.id}>
                  <button type="button" onClick={() => { setOpen(false); navigate(n.to) }} className="flex w-full flex-col gap-0.5 px-3 py-2 text-left hover:bg-bg">
                    <span className="text-[11px] text-muted">{n.kind}</span>
                    <span className="text-ink">{n.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
