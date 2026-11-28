import axios from 'axios'
import type { z } from 'zod'
import type { DataProvider } from './dataProvider'
import {
  assetsResponseSchema,
  buildingsResponseSchema,
  dashboardOverviewSchema,
  incidentSchema,
  incidentsResponseSchema,
  maintenanceTaskSchema,
  maintenanceTasksResponseSchema,
  pipelineAnomaliesResponseSchema,
  pipelinesResponseSchema,
  rainfallResponseSchema,
  supplyPointsResponseSchema,
  supplyPredictionsResponseSchema,
  waterloggingHotspotsResponseSchema,
  zonesResponseSchema,
} from './schemas'

/**
 * HTTP provider. Endpoints are PROPOSED contracts (see BACKEND_API_CONTRACT.md) and
 * are not confirmed to exist yet. This provider is only selected when
 * VITE_DATA_MODE=api.
 */
const baseURL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000/api/v1'
const http = axios.create({ baseURL, timeout: 10_000 })

const parseResponse = <T>(schema: z.ZodType<T>, data: unknown, path: string): T => {
  const result = schema.safeParse(data)
  if (!result.success) {
    throw new Error(`Invalid API response from ${path}: ${result.error.issues[0]?.message ?? 'schema mismatch'}`)
  }
  return result.data
}

const get = async <T>(path: string, schema: z.ZodType<T>): Promise<T> => {
  const { data } = await http.get<unknown>(path)
  return parseResponse(schema, data, path)
}

const send = async <T>(method: 'post' | 'patch', path: string, body: unknown, schema: z.ZodType<T>): Promise<T> => {
  const { data } = await http[method]<unknown>(path, body)
  return parseResponse(schema, data, path)
}

export const apiProvider: DataProvider = {
  mode: 'api',
  getDashboardOverview: () => get('/dashboard/overview', dashboardOverviewSchema),
  getZones: () => get('/zones', zonesResponseSchema),
  getAssets: () => get('/assets', assetsResponseSchema),
  getPipelines: () => get('/pipelines', pipelinesResponseSchema),
  getPipelineAnomalies: () => get('/pipeline-anomalies', pipelineAnomaliesResponseSchema),
  getBuildings: () => get('/buildings/consumption', buildingsResponseSchema),
  getSupplyPoints: () => get('/supply/points', supplyPointsResponseSchema),
  getSupplyPredictions: () => get('/supply/predictions', supplyPredictionsResponseSchema),
  getWaterloggingHotspots: () => get('/waterlogging/hotspots', waterloggingHotspotsResponseSchema),
  getRainfall: () => get('/waterlogging/rainfall', rainfallResponseSchema),
  getIncidents: () => get('/incidents', incidentsResponseSchema),
  createIncident: (input) => send('post', '/incidents', input, incidentSchema),
  updateIncidentStatus: (id, status) => send('patch', `/incidents/${id}`, { status }, incidentSchema),
  getMaintenanceTasks: () => get('/maintenance/tasks', maintenanceTasksResponseSchema),
  createMaintenanceTask: (input) => send('post', '/maintenance/tasks', input, maintenanceTaskSchema),
  updateMaintenanceTask: (id, patch) => send('patch', `/maintenance/tasks/${id}`, patch, maintenanceTaskSchema),
}
