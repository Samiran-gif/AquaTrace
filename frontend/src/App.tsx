import { Suspense, lazy } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell";
import { LoadingState } from "./components/ui/States";

const OverviewPage = lazy(() =>
  import("./pages/OverviewPage").then((m) => ({ default: m.OverviewPage })),
);
const NetworkMapPage = lazy(() =>
  import("./pages/NetworkMapPage").then((m) => ({ default: m.NetworkMapPage })),
);
const SensorsPage = lazy(() =>
  import("./pages/SensorsPage").then((m) => ({ default: m.SensorsPage })),
);
const DetectionsPage = lazy(() =>
  import("./pages/DetectionsPage").then((m) => ({ default: m.DetectionsPage })),
);
const PrioritiesPage = lazy(() =>
  import("./pages/PrioritiesPage").then((m) => ({ default: m.PrioritiesPage })),
);
const InspectionsPage = lazy(() =>
  import("./pages/InspectionsPage").then((m) => ({ default: m.InspectionsPage })),
);
const AnalyticsPage = lazy(() =>
  import("./pages/AnalyticsPage").then((m) => ({ default: m.AnalyticsPage })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Suspense fallback={<LoadingState label="Loading view..." />}>
          <Routes>
            <Route element={<AppShell />}>
              <Route index element={<OverviewPage />} />
              <Route path="/map" element={<NetworkMapPage />} />
              <Route path="/sensors" element={<SensorsPage />} />
              <Route path="/detections" element={<DetectionsPage />} />
              <Route path="/priorities" element={<PrioritiesPage />} />
              <Route path="/inspections" element={<InspectionsPage />} />
              <Route path="/analytics" element={<AnalyticsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
