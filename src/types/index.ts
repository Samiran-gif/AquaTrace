// Shared domain types for AquaTrace. Backend contracts are documented in BACKEND_API_CONTRACT.md.
// Fields marked optional may be absent from the backend; UI shows "Not available" for them.

export type LngLat = [number, number]

export type OperationalStatus = 'normal' | 'warning' | 'critical'
export type Severity = 'low' | 'medium' | 'high' | 'critical'

export type IncidentCategory =
  | 'pipeline_anomaly'
  | 'potential_leakage'
  | 'building_wastage'
  | 'supply_shortage'
  | 'waterlogging'
  | 'drainage_overflow'

export type IncidentStatus = 'open' | 'acknowledged' | 'assigned' | 'in_progress' | 'resolved' | 'verified'

export type AssetType = 'junction' | 'valve' | 'pump' | 'reservoir' | 'sensor'

export type MaintenanceStatus = 'pending' | 'scheduled' | 'in_progress' | 'completed' | 'verified'
export type MaintenancePriority = 'low' | 'medium' | 'high' | 'urgent'

export interface Zone {
  id: string
  name: string
  /** Polygon ring in WGS84 (closed). */
  ring: LngLat[]
  supplyRisk: 'low' | 'medium' | 'high'
}

export interface Asset {
  id: string
  type: AssetType
  name: string
  zoneId: string
  status: OperationalStatus
  coordinates: LngLat
  /** Free-form measurements (e.g. pressure in bar). Missing keys are shown as "Not available". */
  measurements: Record<string, number>
  installedYear?: number
  /** Valves: pipeline this valve isolates. */
  relatedPipelineId?: string
  /** Valves: ISO date of last inspection. */
  lastInspection?: string
  /** Pumps: rated capacity in L/s. */
  capacityLps?: number
  /** Sensors. */
  sensorType?: string
  unit?: string
  latestReading?: number
  lastCommunication?: string
  /** Reservoirs. */
  capacityMl?: number
  currentLevelPct?: number
}

export interface Pipeline {
  id: string
  name: string
  zoneId: string
  diameterMm: number
  material: 'DI' | 'HDPE' | 'PVC' | 'Steel'
  lengthM?: number
  status: OperationalStatus
  flowLps?: number
  pressureBar?: number
  lastUpdated: string
  coordinates: LngLat[]
  fromAssetId: string
  toAssetId: string
}

export interface PipelineAnomaly {
  id: string
  pipelineId: string
  zoneId: string
  detectedAt: string
  metric: 'flow' | 'pressure'
  deviationPct: number
  status: 'open' | 'reviewed'
  incidentId: string | null
  /** Always true for prototype data: values are sample anomalies, not ML output. */
  isMock: true
}

export interface Building {
  id: string
  name: string
  zoneId: string
  coordinates: LngLat
  averageDailyLiters: number
  lastReadingLiters: number
  status: 'normal' | 'unusual' | 'potential_wastage'
  lastReadingAt: string
  dailyLiters: number[]
}

export interface Incident {
  id: string
  title: string
  description: string
  category: IncidentCategory
  severity: Severity
  zoneId: string
  locationLabel: string
  coordinates: LngLat
  assetId: string | null
  pipelineId: string | null
  /** Where the incident came from, e.g. an anomaly ID or hotspot ID. */
  detectionSource?: string
  reportedAt: string
  status: IncidentStatus
  assignedStaff: string | null
  history: { at: string; text: string }[]
}

export interface MaintenanceTask {
  id: string
  incidentId: string
  assetId: string | null
  assignedStaff: string
  priority: MaintenancePriority
  scheduledDate: string
  status: MaintenanceStatus
  inspectionNotes: string
  repairOutcome: string
  inspectionFindings?: string
  verifiedBy: string | null
}

export interface WaterloggingHotspot {
  id: string
  name: string
  zoneId: string
  coordinates: LngLat
  risk: Severity
  drainageOverflow: boolean
  historicalEvents: number
}

export interface ZoneSupplyPoint {
  zoneId: string
  demandMld: number
  supplyMld: number
  shortageRisk: Severity
}

export interface SupplyPrediction {
  zoneId: string
  horizonHours: number
  predictedShortfallMld: number
  confidencePct: number
  /** Prototype data; labeled as mock until the ML backend provides predictions. */
  isMock: true
}

export interface DashboardOverview {
  monitoredAssets: number
  activeIncidents: number
  criticalPipelineAlerts: number
  zonesWithSupplyRisk: number
  pendingInspections: number
  openMaintenanceTasks: number
}
