import { NavLink, Outlet, useLocation, Link } from 'react-router-dom'
import { useState } from 'react'
import {
  Activity,
  AlertOctagon,
  Building2,
  ChartColumn,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Gauge,
  LayoutDashboard,
  Map as MapIcon,
  Menu,
  Settings,
  Wrench,
  X,
  CloudRain,
  UserCircle,
  type LucideIcon,
} from 'lucide-react'
import { isMockMode } from '../../services'
import { useLiveSyncStatus, useZones } from '../../hooks/useAquaData'
import { useZoneFilter } from '../../store/zoneStore'
import { GlobalSearch, NotificationPanel } from '../ui/GlobalTools'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}

const NAV_GROUPS: { heading: string; items: NavItem[] }[] = [
  {
    heading: 'Overview',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/network', label: 'City Network', icon: MapIcon },
    ],
  },
  {
    heading: 'Intelligence',
    items: [
      { to: '/pipelines', label: 'Pipeline Intelligence', icon: Activity },
      { to: '/buildings', label: 'Building Wastage', icon: Building2 },
      { to: '/supply', label: 'Supply Reliability', icon: Gauge },
      { to: '/waterlogging', label: 'Waterlogging Monitoring', icon: CloudRain },
    ],
  },
  {
    heading: 'Operations',
    items: [
      { to: '/incidents', label: 'Incidents', icon: AlertOctagon },
      { to: '/maintenance', label: 'Maintenance', icon: Wrench },
    ],
  },
  {
    heading: 'Insights',
    items: [{ to: '/analytics', label: 'Analytics & Reports', icon: ChartColumn }],
  },
  {
    heading: 'System',
    items: [{ to: '/settings', label: 'Settings', icon: Settings }],
  },
]

const PAGE_TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/network': 'City Network',
  '/pipelines': 'Pipeline Intelligence',
  '/buildings': 'Building Wastage',
  '/supply': 'Supply Reliability',
  '/waterlogging': 'Waterlogging Monitoring',
  '/incidents': 'Incidents',
  '/maintenance': 'Maintenance',
  '/analytics': 'Analytics & Reports',
  '/settings': 'Settings',
}

function Brand({ compact }: { compact: boolean }) {
  return (
    <div className="flex items-center gap-2.5 px-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded bg-accent text-white">
        <Droplets className="size-4" aria-hidden />
      </span>
      {!compact && (
        <div className="leading-tight">
          <p className="text-[15px] font-semibold text-white">AquaTrace</p>
          <p className="text-[11px] text-white/60">Water Intelligence</p>
        </div>
      )}
    </div>
  )
}

function SidebarNav({ compact, onNavigate }: { compact: boolean; onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-4" aria-label="Main">
      {NAV_GROUPS.map((group) => (
        <div key={group.heading}>
          {!compact && <p className="mb-1 px-3 text-[10px] font-semibold tracking-wider text-white/45 uppercase">{group.heading}</p>}
          <ul className="flex flex-col gap-0.5">
            {group.items.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={to === '/'}
                  onClick={onNavigate}
                  title={compact ? label : undefined}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 rounded px-3 py-2 text-[13px] transition-colors ${
                      isActive ? 'bg-white/12 text-white' : 'text-white/70 hover:bg-white/8 hover:text-white'
                    } ${compact ? 'justify-center px-2' : ''}`
                  }
                >
                  <Icon className="size-4 shrink-0" aria-hidden />
                  {!compact && <span className="truncate">{label}</span>}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}

function ZoneSelect() {
  const { data: zones = [] } = useZones()
  const zoneId = useZoneFilter((state) => state.zoneId)
  const setZone = useZoneFilter((state) => state.setZone)
  return (
    <label className="flex items-center gap-2 text-[12px] text-muted">
      <span className="hidden sm:inline">Zone</span>
      <select
        value={zoneId ?? ''}
        onChange={(event) => setZone(event.target.value || null)}
        className="rounded border border-line bg-surface px-2 py-1.5 text-[13px] text-ink focus:border-accent focus:outline-none"
      >
        <option value="">All zones</option>
        {zones.map((zone) => (
          <option key={zone.id} value={zone.id}>
            {zone.name}
          </option>
        ))}
      </select>
    </label>
  )
}

function LiveSyncIndicator() {
  const { lastUpdatedAt, hasError } = useLiveSyncStatus()
  const formatted = lastUpdatedAt
    ? new Date(lastUpdatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : 'Syncing…'

  return (
    <div
      className="hidden items-center gap-1.5 rounded border border-line bg-bg/70 px-2.5 py-1 text-[11px] text-muted md:flex"
      title="Automatic live refresh every 4 seconds (paused when tab is inactive)"
    >
      <span
        className={`size-1.5 rounded-full ${hasError ? 'bg-warning' : 'bg-success'}`}
        aria-hidden
      />
      <span className="font-medium text-deep">{hasError ? 'Retrying' : 'Live 4s'}</span>
      <span className="tabular-nums text-muted">· {formatted}</span>
    </div>
  )
}

function Header({ onMenu }: { onMenu: () => void }) {
  const { pathname } = useLocation()
  const title = PAGE_TITLES[pathname] ?? 'AquaTrace'
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-surface px-4">
      <button type="button" onClick={onMenu} className="rounded p-1.5 text-muted hover:bg-bg lg:hidden" aria-label="Open navigation">
        <Menu className="size-5" />
      </button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[11px] text-muted">
          <Link to="/dashboard" className="hover:text-accent">AquaTrace</Link>
          {pathname !== '/dashboard' && <span> / {title}</span>}
        </p>
        <p className="truncate text-[14px] font-semibold text-deep">{title}</p>
      </div>
      <GlobalSearch />
      <LiveSyncIndicator />
      <ZoneSelect />
      <NotificationPanel />
      <div className="flex items-center gap-2 border-l border-line pl-3">
        <UserCircle className="size-7 text-muted" aria-hidden />
        <div className="hidden leading-tight xl:block">
          <p className="text-[12px] font-medium text-deep">Control Room</p>
          <p className="text-[11px] text-muted">Read-only profile</p>
        </div>
      </div>
    </header>
  )
}

export function AppShell() {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  return (
    <div className="flex h-full min-h-0">
      {/* Desktop sidebar */}
      <aside
        className={`hidden shrink-0 flex-col bg-deep py-4 transition-[width] duration-150 lg:flex ${collapsed ? 'w-16' : 'w-60'}`}
      >
        <Brand compact={collapsed} />
        <div className="mt-6 flex-1 overflow-y-auto px-2">
          <SidebarNav compact={collapsed} />
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          className="mx-2 mt-2 flex items-center justify-center gap-2 rounded px-3 py-2 text-[12px] text-white/60 hover:bg-white/8 hover:text-white"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight className="size-4" /> : <ChevronLeft className="size-4" />}
          {!collapsed && <span>Collapse</span>}
        </button>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" className="absolute inset-0 bg-black/40" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />
          <aside className="relative flex h-full w-64 flex-col bg-deep py-4">
            <div className="flex items-center justify-between pr-3">
              <Brand compact={false} />
              <button type="button" onClick={() => setMobileOpen(false)} className="rounded p-1 text-white/70" aria-label="Close">
                <X className="size-5" />
              </button>
            </div>
            <div className="mt-6 overflow-y-auto px-2">
              <SidebarNav compact={false} onNavigate={() => setMobileOpen(false)} />
            </div>
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <Header onMenu={() => setMobileOpen(true)} />
        {isMockMode && (
          <div className="border-b border-warning/40 bg-warning/10 px-4 py-1.5 text-center text-[12px] text-[#7a5418]">
            Prototype data mode: fictional sample data, not municipal records.
          </div>
        )}
        <main className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
