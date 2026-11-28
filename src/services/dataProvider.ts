import type {
  Asset,
  Building,
  DashboardOverview,
  Incident,
  IncidentStatus,
  MaintenanceStatus,
  MaintenanceTask,
  Pipeline,
  PipelineAnomaly,
  SupplyPrediction,
  WaterloggingHotspot,
  Zone,
  ZoneSupplyPoint,
} from '../types'

/**
 * Single contract every data source must satisfy. Feature hooks depend only on this
 * interface, never on mock or HTTP code directly.
 */
export interface DataProvider {
  readonly mode: 'mock' | 'api'
  getDashboardOverview(): Promise<DashboardOverview>
  getZones(): Promise<Zone[]>
  getAssets(): Promise<Asset[]>
  getPipelines(): Promise<Pipeline[]>
  getPipelineAnomalies(): Promise<PipelineAnomaly[]>
  getBuildings(): Promise<Building[]>
  getSupplyPoints(): Promise<ZoneSupplyPoint[]>
  getSupplyPredictions(): Promise<SupplyPrediction[]>
  getWaterloggingHotspots(): Promise<WaterloggingHotspot[]>
  getRainfall(): Promise<number[]>
  getIncidents(): Promise<Incident[]>
  createIncident(input: NewIncidentInput): Promise<Incident>
  updateIncidentStatus(id: string, status: IncidentStatus): Promise<Incident>
  getMaintenanceTasks(): Promise<MaintenanceTask[]>
  createMaintenanceTask(input: NewMaintenanceInput): Promise<MaintenanceTask>
  updateMaintenanceTask(id: string, patch: MaintenanceUpdate): Promise<MaintenanceTask>
}

export interface NewIncidentInput {
  title: string
  description: string
  category: Incident['category']
  severity: Incident['severity']
  zoneId: string
  locationLabel: string
  assetId: string | null
}

export interface NewMaintenanceInput {
  incidentId: string
  assetId: string | null
  assignedStaff: string
  priority: MaintenanceTask['priority']
  scheduledDate: string
}

export interface MaintenanceUpdate {
  status?: MaintenanceStatus
  inspectionNotes?: string
  repairOutcome?: string
}
