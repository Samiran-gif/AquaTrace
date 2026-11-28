import {
  ASSETS,
  BUILDINGS,
  INITIAL_INCIDENTS,
  INITIAL_MAINTENANCE,
  PIPELINES,
  PIPELINE_ANOMALIES,
  RAINFALL_MONTHLY,
  SUPPLY_PREDICTIONS,
  WATERLOGGING_HOTSPOTS,
  ZONES,
  ZONE_SUPPLY,
} from '../mocks/cityData'
import type {
  Asset,
  Building,
  Incident,
  IncidentStatus,
  MaintenanceTask,
  Pipeline,
  ZoneSupplyPoint,
} from '../types'
import type { DataProvider, MaintenanceUpdate, NewIncidentInput, NewMaintenanceInput } from './dataProvider'

/**
 * Mock provider. Returns clearly labeled prototype data. Telemetry values evolve
 * gently every ~4s to simulate live updates while preserving IDs, routes, and
 * in-memory incident/maintenance mutations.
 */
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

let incidents: Incident[] = structuredClone(INITIAL_INCIDENTS)
let maintenance: MaintenanceTask[] = structuredClone(INITIAL_MAINTENANCE)
let liveAssets: Asset[] = structuredClone(ASSETS)
let livePipelines: Pipeline[] = structuredClone(PIPELINES)
let liveBuildings: Building[] = structuredClone(BUILDINGS)
let liveSupply: ZoneSupplyPoint[] = structuredClone(ZONE_SUPPLY)

let lastTickAt = 0
let tickStep = 0

const clone = <T,>(value: T): T => structuredClone(value)

const ZONE_CENTER: [number, number] = [77.58, 12.96]

const nextId = (prefix: string, items: { id: string }[], start: number) => {
  const numbers = items.map((item) => Number(item.id.replace(/\D/g, ''))).filter(Number.isFinite)
  return `${prefix}${Math.max(start, ...numbers) + 1}`
}

/** Advances prototype telemetry smoothly at most once every 3.5 seconds across concurrent reads. */
function tickTelemetry() {
  const nowMs = Date.now()
  if (nowMs - lastTickAt < 3_500) return
  lastTickAt = nowMs
  tickStep += 1
  const nowIso = new Date(nowMs).toISOString()

  livePipelines = livePipelines.map((p, idx) => {
    const wave = Math.sin((tickStep + idx * 0.7) * 0.8)
    const flow = p.flowLps !== undefined ? Math.max(1, +(p.flowLps + wave * 0.45).toFixed(1)) : undefined
    const pressure = p.pressureBar !== undefined ? Math.max(0.4, +(p.pressureBar + wave * 0.04).toFixed(2)) : undefined
    return { ...p, flowLps: flow, pressureBar: pressure, lastUpdated: nowIso }
  })

  liveAssets = liveAssets.map((a, idx) => {
    const wave = Math.cos((tickStep + idx * 0.5) * 0.7)
    const nextMeasurements = { ...a.measurements }
    if (typeof nextMeasurements.pressure === 'number') {
      nextMeasurements.pressure = Math.max(0.3, +(nextMeasurements.pressure + wave * 0.04).toFixed(2))
    }
    if (typeof nextMeasurements.flow === 'number') {
      nextMeasurements.flow = Math.max(0.5, +(nextMeasurements.flow + wave * 0.35).toFixed(1))
    }
    const latestReading = a.latestReading !== undefined ? Math.max(0.2, +(a.latestReading + wave * 0.08).toFixed(2)) : undefined
    const currentLevelPct =
      a.currentLevelPct !== undefined ? Math.min(99, Math.max(15, Math.round(a.currentLevelPct + wave * 0.6))) : undefined
    return {
      ...a,
      measurements: nextMeasurements,
      latestReading,
      currentLevelPct,
      lastCommunication: a.lastCommunication ? nowIso : undefined,
    }
  })

  liveBuildings = liveBuildings.map((b, idx) => {
    const wave = Math.sin((tickStep + idx * 0.9) * 0.65)
    const delta = Math.round(b.averageDailyLiters * 0.012 * wave)
    return {
      ...b,
      lastReadingLiters: Math.max(100, b.lastReadingLiters + delta),
      lastReadingAt: nowIso,
    }
  })

  liveSupply = liveSupply.map((s, idx) => {
    const wave = Math.sin((tickStep + idx) * 0.75)
    return {
      ...s,
      supplyMld: Math.max(1, +(s.supplyMld + wave * 0.08).toFixed(2)),
      demandMld: Math.max(1, +(s.demandMld + Math.cos(tickStep + idx) * 0.06).toFixed(2)),
    }
  })
}

export const mockProvider: DataProvider = {
  mode: 'mock',

  async getDashboardOverview() {
    await sleep(120)
    tickTelemetry()
    const activeIncidents = incidents.filter((i) => i.status !== 'resolved' && i.status !== 'verified').length
    return {
      monitoredAssets: liveAssets.length + livePipelines.length,
      activeIncidents,
      criticalPipelineAlerts: livePipelines.filter((p) => p.status === 'critical').length,
      zonesWithSupplyRisk: ZONES.filter((z) => z.supplyRisk !== 'low').length,
      pendingInspections: maintenance.filter((t) => t.status === 'pending' || t.status === 'scheduled').length,
      openMaintenanceTasks: maintenance.filter((t) => t.status !== 'completed' && t.status !== 'verified').length,
    }
  },

  async getZones() {
    await sleep(100)
    return clone(ZONES)
  },

  async getAssets() {
    await sleep(100)
    tickTelemetry()
    return clone(liveAssets)
  },

  async getPipelines() {
    await sleep(120)
    tickTelemetry()
    return clone(livePipelines)
  },

  async getPipelineAnomalies() {
    await sleep(100)
    return clone(PIPELINE_ANOMALIES)
  },

  async getBuildings() {
    await sleep(100)
    tickTelemetry()
    return clone(liveBuildings)
  },

  async getSupplyPoints() {
    await sleep(100)
    tickTelemetry()
    return clone(liveSupply)
  },

  async getSupplyPredictions() {
    await sleep(100)
    return clone(SUPPLY_PREDICTIONS)
  },

  async getWaterloggingHotspots() {
    await sleep(100)
    return clone(WATERLOGGING_HOTSPOTS)
  },

  async getRainfall() {
    await sleep(80)
    return RAINFALL_MONTHLY.map((item) => item.mm)
  },

  async getIncidents() {
    await sleep(120)
    return clone(incidents)
  },

  async createIncident(input: NewIncidentInput) {
    await sleep(150)
    const now = new Date().toISOString()
    const created: Incident = {
      id: nextId('INC-', incidents, 1100),
      ...input,
      coordinates: liveAssets.find((a) => a.id === input.assetId)?.coordinates ?? ZONE_CENTER,
      pipelineId: null,
      reportedAt: now,
      status: 'open',
      assignedStaff: null,
      history: [{ at: now, text: 'Incident created (prototype, not saved to backend)' }],
    }
    incidents = [created, ...incidents]
    return clone(created)
  },

  async updateIncidentStatus(id: string, status: IncidentStatus) {
    await sleep(120)
    const target = incidents.find((i) => i.id === id)
    if (!target) throw new Error(`Incident ${id} not found`)
    target.status = status
    target.history = [...target.history, { at: new Date().toISOString(), text: `Status changed to ${status}` }]
    return clone(target)
  },

  async getMaintenanceTasks() {
    await sleep(120)
    return clone(maintenance)
  },

  async createMaintenanceTask(input: NewMaintenanceInput) {
    await sleep(150)
    const task: MaintenanceTask = {
      id: nextId('MT-', maintenance, 500),
      ...input,
      status: 'scheduled',
      inspectionNotes: '',
      repairOutcome: '',
      inspectionFindings: '',
      verifiedBy: null,
    }
    maintenance = [task, ...maintenance]
    return clone(task)
  },

  async updateMaintenanceTask(id: string, patch: MaintenanceUpdate) {
    await sleep(120)
    const target = maintenance.find((t) => t.id === id)
    if (!target) throw new Error(`Maintenance task ${id} not found`)
    Object.assign(target, patch)
    return clone(target)
  },
}
