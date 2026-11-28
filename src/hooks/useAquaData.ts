import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { dataProvider } from '../services'
import type { IncidentStatus, MaintenanceTask } from '../types'
import type { MaintenanceUpdate, NewIncidentInput, NewMaintenanceInput } from '../services/dataProvider'

/** Query keys are centralized so mutations can invalidate the right caches. */
export const queryKeys = {
  overview: ['overview'] as const,
  zones: ['zones'] as const,
  assets: ['assets'] as const,
  pipelines: ['pipelines'] as const,
  anomalies: ['pipeline-anomalies'] as const,
  buildings: ['buildings'] as const,
  supply: ['supply'] as const,
  predictions: ['supply-predictions'] as const,
  hotspots: ['waterlogging-hotspots'] as const,
  rainfall: ['rainfall'] as const,
  incidents: ['incidents'] as const,
  maintenance: ['maintenance'] as const,
}

export const useOverview = () => useQuery({ queryKey: queryKeys.overview, queryFn: () => dataProvider.getDashboardOverview() })
export const useZones = () => useQuery({ queryKey: queryKeys.zones, queryFn: () => dataProvider.getZones() })
export const useAssets = () => useQuery({ queryKey: queryKeys.assets, queryFn: () => dataProvider.getAssets() })
export const usePipelines = () => useQuery({ queryKey: queryKeys.pipelines, queryFn: () => dataProvider.getPipelines() })
export const useAnomalies = () => useQuery({ queryKey: queryKeys.anomalies, queryFn: () => dataProvider.getPipelineAnomalies() })
export const useBuildings = () => useQuery({ queryKey: queryKeys.buildings, queryFn: () => dataProvider.getBuildings() })
export const useSupplyPoints = () => useQuery({ queryKey: queryKeys.supply, queryFn: () => dataProvider.getSupplyPoints() })
export const useSupplyPredictions = () => useQuery({ queryKey: queryKeys.predictions, queryFn: () => dataProvider.getSupplyPredictions() })
export const useHotspots = () => useQuery({ queryKey: queryKeys.hotspots, queryFn: () => dataProvider.getWaterloggingHotspots() })
export const useRainfall = () => useQuery({ queryKey: queryKeys.rainfall, queryFn: () => dataProvider.getRainfall() })
export const useIncidents = () => useQuery({ queryKey: queryKeys.incidents, queryFn: () => dataProvider.getIncidents() })
export const useMaintenance = () => useQuery({ queryKey: queryKeys.maintenance, queryFn: () => dataProvider.getMaintenanceTasks() })

export function useCreateIncident() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: NewIncidentInput) => dataProvider.createIncident(input),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.incidents }),
  })
}

export function useUpdateIncidentStatus() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: IncidentStatus }) => dataProvider.updateIncidentStatus(id, status),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.incidents })
      void client.invalidateQueries({ queryKey: queryKeys.overview })
    },
  })
}

export function useCreateMaintenance() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: NewMaintenanceInput) => dataProvider.createMaintenanceTask(input),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.maintenance })
      void client.invalidateQueries({ queryKey: queryKeys.overview })
    },
  })
}

export function useUpdateMaintenance() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: MaintenanceUpdate }) => dataProvider.updateMaintenanceTask(id, patch),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.maintenance })
      void client.invalidateQueries({ queryKey: queryKeys.overview })
    },
  })
}

export type { MaintenanceTask }
