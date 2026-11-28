import { Database, Globe, Info, Layers, RefreshCw, RotateCcw } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { Badge, Card, PageHeader } from '../../components/ui'
import { LIVE_REFETCH_INTERVAL_MS, useLiveSyncStatus } from '../../hooks/useAquaData'
import { dataProvider, isMockMode } from '../../services'
import { useSelection, useZoneFilter } from '../../store/zoneStore'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000/api/v1'

export default function SettingsPage() {
  const queryClient = useQueryClient()
  const zoneId = useZoneFilter((state) => state.zoneId)
  const setZone = useZoneFilter((state) => state.setZone)
  const selectedId = useSelection((state) => state.selectedId)
  const select = useSelection((state) => state.select)
  const { lastUpdatedAt, hasError } = useLiveSyncStatus()

  const handleResetFilters = () => {
    setZone(null)
    select(null)
  }

  const handleRefreshCache = () => {
    void queryClient.invalidateQueries()
  }

  return (
    <div>
      <PageHeader
        title="Settings"
        description="Runtime data source configuration, workspace state, and prototype environment details."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Data Provider & Backend Connection">
          <dl className="grid gap-3 text-[13px]">
            <div className="flex items-center justify-between gap-2 border-b border-line pb-2.5">
              <dt className="flex items-center gap-2 text-muted">
                <Database className="size-4" aria-hidden />
                Active data mode
              </dt>
              <dd>
                <Badge tone={isMockMode ? 'warning' : 'success'}>
                  {dataProvider.mode === 'mock' ? 'Mock (Prototype)' : 'API (Live)'}
                </Badge>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 border-b border-line pb-2.5">
              <dt className="flex items-center gap-2 text-muted">
                <Globe className="size-4" aria-hidden />
                Configured API base URL
              </dt>
              <dd className="font-mono text-[12px] text-deep">{API_BASE_URL}</dd>
            </div>
            <div className="flex items-center justify-between gap-2 border-b border-line pb-2.5">
              <dt className="flex items-center gap-2 text-muted">
                <Info className="size-4" aria-hidden />
                Response validation
              </dt>
              <dd>
                <Badge tone="info">Zod schema enforced</Badge>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-2 text-muted">
                <RefreshCw className="size-4" aria-hidden />
                Live polling
              </dt>
              <dd className="text-right text-[12px] text-deep tabular-nums">
                Every {LIVE_REFETCH_INTERVAL_MS / 1000}s ·{' '}
                {hasError
                  ? 'Retrying (cached data retained)'
                  : lastUpdatedAt
                    ? `Updated ${new Date(lastUpdatedAt).toLocaleTimeString()}`
                    : 'Syncing…'}
              </dd>
            </div>
          </dl>
          <p className="mt-4 rounded border border-line bg-bg p-3 text-[12px] text-muted">
            Data mode is controlled at build/startup via <code className="text-deep">VITE_DATA_MODE</code> (
            <code className="text-deep">mock</code> or <code className="text-deep">api</code>) and{' '}
            <code className="text-deep">VITE_API_BASE_URL</code>. In mock mode, incident and maintenance updates are
            stored in memory and reset on page reload.
          </p>
        </Card>

        <Card title="Session & Filter Controls">
          <div className="flex flex-col gap-3 text-[13px]">
            <div className="flex items-center justify-between gap-2 border-b border-line pb-2.5">
              <span className="flex items-center gap-2 text-muted">
                <Layers className="size-4" aria-hidden />
                Active zone filter
              </span>
              <span className="font-medium text-deep">{zoneId ?? 'All zones'}</span>
            </div>
            <div className="flex items-center justify-between gap-2 border-b border-line pb-2.5">
              <span className="text-muted">Selected map/network entity</span>
              <span className="font-mono text-[12px] text-deep">{selectedId ?? 'None'}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 rounded border border-line bg-surface px-3 py-1.5 text-[12px] font-medium text-deep hover:bg-bg"
              >
                <RotateCcw className="size-3.5" aria-hidden />
                Reset zone & selection
              </button>
              <button
                type="button"
                onClick={handleRefreshCache}
                className="inline-flex items-center gap-1.5 rounded bg-accent px-3 py-1.5 text-[12px] font-medium text-white hover:bg-accent/90"
              >
                Refresh cached queries
              </button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  )
}
