import { z } from 'zod'

const lngLatSchema = z.tuple([z.number(), z.number()])
const operationalStatusSchema = z.enum(['normal', 'warning', 'critical'])
const severitySchema = z.enum(['low', 'medium', 'high', 'critical'])

const incidentCategorySchema = z.enum([
  'pipeline_anomaly',
  'potential_leakage',
  'building_wastage',
  'supply_shortage',
  'waterlogging',
  'drainage_overflow',
])

const incidentStatusSchema = z.enum([
  'open',
  'acknowledged',
  'assigned',
  'in_progress',
  'resolved',
  'verified',
])

const assetTypeSchema = z.enum(['junction', 'valve', 'pump', 'reservoir', 'sensor'])
const maintenanceStatusSchema = z.enum(['pending', 'scheduled', 'in_progress', 'completed', 'verified'])
const maintenancePrioritySchema = z.enum(['low', 'medium', 'high', 'urgent'])

export const zoneSchema = z.object({
  id: z.string(),
  name: z.string(),
  ring: z.array(lngLatSchema),
  supplyRisk: z.enum(['low', 'medium', 'high']),
})

export const assetSchema = z.object({
  id: z.string(),
  type: assetTypeSchema,
  name: z.string(),
  zoneId: z.string(),
  status: operationalStatusSchema,
  coordinates: lngLatSchema,
  measurements: z.record(z.string(), z.number()),
  installedYear: z.number().optional(),
  relatedPipelineId: z.string().optional(),
  lastInspection: z.string().optional(),
  capacityLps: z.number().optional(),
  sensorType: z.string().optional(),
  unit: z.string().optional(),
  latestReading: z.number().optional(),
  lastCommunication: z.string().optional(),
  capacityMl: z.number().optional(),
  currentLevelPct: z.number().optional(),
})

export const pipelineSchema = z.object({
  id: z.string(),
  name: z.string(),
  zoneId: z.string(),
  diameterMm: z.number(),
  material: z.enum(['DI', 'HDPE', 'PVC', 'Steel']),
  lengthM: z.number().optional(),
  status: operationalStatusSchema,
  flowLps: z.number().optional(),
  pressureBar: z.number().optional(),
  lastUpdated: z.string(),
  coordinates: z.array(lngLatSchema),
  fromAssetId: z.string(),
  toAssetId: z.string(),
})

export const pipelineAnomalySchema = z.object({
  id: z.string(),
  pipelineId: z.string(),
  zoneId: z.string(),
  detectedAt: z.string(),
  metric: z.enum(['flow', 'pressure']),
  deviationPct: z.number(),
  status: z.enum(['open', 'reviewed']),
  incidentId: z.string().nullable(),
  isMock: z.literal(true),
})

export const buildingSchema = z.object({
  id: z.string(),
  name: z.string(),
  zoneId: z.string(),
  coordinates: lngLatSchema,
  averageDailyLiters: z.number(),
  lastReadingLiters: z.number(),
  status: z.enum(['normal', 'unusual', 'potential_wastage']),
  lastReadingAt: z.string(),
  dailyLiters: z.array(z.number()),
})

export const incidentSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  category: incidentCategorySchema,
  severity: severitySchema,
  zoneId: z.string(),
  locationLabel: z.string(),
  coordinates: lngLatSchema,
  assetId: z.string().nullable(),
  pipelineId: z.string().nullable(),
  detectionSource: z.string().optional(),
  reportedAt: z.string(),
  status: incidentStatusSchema,
  assignedStaff: z.string().nullable(),
  history: z.array(z.object({ at: z.string(), text: z.string() })),
})

export const maintenanceTaskSchema = z.object({
  id: z.string(),
  incidentId: z.string(),
  assetId: z.string().nullable(),
  assignedStaff: z.string(),
  priority: maintenancePrioritySchema,
  scheduledDate: z.string(),
  status: maintenanceStatusSchema,
  inspectionNotes: z.string(),
  repairOutcome: z.string(),
  inspectionFindings: z.string().optional(),
  verifiedBy: z.string().nullable(),
})

export const waterloggingHotspotSchema = z.object({
  id: z.string(),
  name: z.string(),
  zoneId: z.string(),
  coordinates: lngLatSchema,
  risk: severitySchema,
  drainageOverflow: z.boolean(),
  historicalEvents: z.number(),
})

export const zoneSupplyPointSchema = z.object({
  zoneId: z.string(),
  demandMld: z.number(),
  supplyMld: z.number(),
  shortageRisk: severitySchema,
})

export const supplyPredictionSchema = z.object({
  zoneId: z.string(),
  horizonHours: z.number(),
  predictedShortfallMld: z.number(),
  confidencePct: z.number(),
  isMock: z.literal(true),
})

export const dashboardOverviewSchema = z.object({
  monitoredAssets: z.number(),
  activeIncidents: z.number(),
  criticalPipelineAlerts: z.number(),
  zonesWithSupplyRisk: z.number(),
  pendingInspections: z.number(),
  openMaintenanceTasks: z.number(),
})

export const zonesResponseSchema = z.array(zoneSchema)
export const assetsResponseSchema = z.array(assetSchema)
export const pipelinesResponseSchema = z.array(pipelineSchema)
export const pipelineAnomaliesResponseSchema = z.array(pipelineAnomalySchema)
export const buildingsResponseSchema = z.array(buildingSchema)
export const supplyPointsResponseSchema = z.array(zoneSupplyPointSchema)
export const supplyPredictionsResponseSchema = z.array(supplyPredictionSchema)
export const waterloggingHotspotsResponseSchema = z.array(waterloggingHotspotSchema)
export const rainfallResponseSchema = z.array(z.number())
export const incidentsResponseSchema = z.array(incidentSchema)
export const maintenanceTasksResponseSchema = z.array(maintenanceTaskSchema)
