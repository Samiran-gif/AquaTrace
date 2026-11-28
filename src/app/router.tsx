import { createBrowserRouter } from 'react-router-dom'
import { lazy, Suspense, type ReactNode } from 'react'
import { AppShell } from '../components/layout/AppShell'
import { LoadingState } from '../components/ui'
const DashboardPage = lazy(() => import('../features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })))
const LandingPage = lazy(() => import('../features/landing/LandingPage'))
const NetworkPage = lazy(() => import('../features/network/NetworkPage'))
const PipelinePage = lazy(() => import('../features/pipeline/PipelinePage'))
const BuildingsPage = lazy(() => import('../features/buildings/BuildingsPage'))
const SupplyPage = lazy(() => import('../features/supply/SupplyPage'))
const WaterloggingPage = lazy(() => import('../features/waterlogging/WaterloggingPage'))
const IncidentsPage = lazy(() => import('../features/incidents/IncidentsPage'))
const MaintenancePage = lazy(() => import('../features/maintenance/MaintenancePage'))
const AnalyticsPage = lazy(() => import('../features/analytics/AnalyticsPage'))
const SettingsPage = lazy(() => import('../features/settings/SettingsPage'))
const PendingModulePage = lazy(() => import('../features/pending/PendingModulePage'))

const lazyPage = (node: ReactNode) => <Suspense fallback={<LoadingState label="Loading module" />}>{node}</Suspense>

export const router = createBrowserRouter([
  {
    path: '/',
    element: lazyPage(<LandingPage />),
  },
  {
    element: <AppShell />,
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
