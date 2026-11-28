import { createBrowserRouter } from 'react-router-dom'
import { lazy, Suspense, type ComponentType, type ReactNode } from 'react'
import { AppShell } from '../components/layout/AppShell'
import { ErrorState, LoadingState } from '../components/ui'

/** Retries a dynamic module import once on transient fetch failure (e.g. dev HMR or network hiccup). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lazyWithRetry<T extends ComponentType<any>>(factory: () => Promise<{ default: T }>) {
  return lazy(async () => {
    try {
      return await factory()
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250))
      return await factory()
    }
  })
}

const DashboardPage = lazyWithRetry(() => import('../features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })))
const LandingPage = lazyWithRetry(() => import('../features/landing/LandingPage'))
const NetworkPage = lazyWithRetry(() => import('../features/network/NetworkPage'))
const PipelinePage = lazyWithRetry(() => import('../features/pipeline/PipelinePage'))
const BuildingsPage = lazyWithRetry(() => import('../features/buildings/BuildingsPage'))
const SupplyPage = lazyWithRetry(() => import('../features/supply/SupplyPage'))
const WaterloggingPage = lazyWithRetry(() => import('../features/waterlogging/WaterloggingPage'))
const IncidentsPage = lazyWithRetry(() => import('../features/incidents/IncidentsPage'))
const MaintenancePage = lazyWithRetry(() => import('../features/maintenance/MaintenancePage'))
const AnalyticsPage = lazyWithRetry(() => import('../features/analytics/AnalyticsPage'))
const SettingsPage = lazyWithRetry(() => import('../features/settings/SettingsPage'))
const PendingModulePage = lazyWithRetry(() => import('../features/pending/PendingModulePage'))

const lazyPage = (node: ReactNode) => <Suspense fallback={<LoadingState label="Loading module" />}>{node}</Suspense>

const routeErrorElement = (
  <ErrorState
    message="Failed to load this module. Please retry."
    onRetry={() => window.location.reload()}
  />
)

export const router = createBrowserRouter([
  {
    path: '/',
    element: lazyPage(<LandingPage />),
    errorElement: routeErrorElement,
  },
  {
    element: <AppShell />,
    errorElement: routeErrorElement,
    children: [
      { path: 'dashboard', element: lazyPage(<DashboardPage />) },
      { path: 'network', element: lazyPage(<NetworkPage />) },
      { path: 'pipelines', element: lazyPage(<PipelinePage />) },
      { path: 'buildings', element: lazyPage(<BuildingsPage />) },
      { path: 'supply', element: lazyPage(<SupplyPage />) },
      { path: 'waterlogging', element: lazyPage(<WaterloggingPage />) },
      { path: 'incidents', element: lazyPage(<IncidentsPage />) },
      { path: 'maintenance', element: lazyPage(<MaintenancePage />) },
      { path: 'analytics', element: lazyPage(<AnalyticsPage />) },
      { path: 'settings', element: lazyPage(<SettingsPage />) },
      { path: '*', element: lazyPage(<PendingModulePage title="Page not found" phase="" />) },
    ],
  },
])
