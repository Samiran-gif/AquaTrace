import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router-dom'
import { router } from './app/router'
import { WaterPortalOverlay } from './components/ui/WaterPortalOverlay'
import { LIVE_REFETCH_INTERVAL_MS } from './hooks/useAquaData'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 3_000,
      refetchInterval: LIVE_REFETCH_INTERVAL_MS,
      refetchIntervalInBackground: false,
      refetchOnWindowFocus: false,
    },
  },
})

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <WaterPortalOverlay />
    </QueryClientProvider>
  )
}
