import { ASSETS, BUILDINGS, INITIAL_INCIDENTS, INITIAL_MAINTENANCE, PIPELINES, PIPELINE_ANOMALIES, RAINFALL_MONTHLY, SUPPLY_PREDICTIONS, WATERLOGGING_HOTSPOTS, ZONES, ZONE_SUPPLY } from '../mocks/cityData'
import type { Incident, IncidentStatus, MaintenanceTask } from '../types'
import type { DataProvider, MaintenanceUpdate, NewIncidentInput, NewMaintenanceInput } from './dataProvider'

/**
 * Mock provider. Returns clearly labeled prototype data. Writes (incidents and
 * maintenance) mutate in-memory state only and are lost on reload; the UI labels this.
 */
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

let incidents: Incident[] = structuredClone(INITIAL_INCIDENTS)
let maintenance: MaintenanceTask[] = structuredClone(INITIAL_MAINTENANCE)

const clone = <T,>(value: T): T => structuredClone(value)

const ZONE_CENTER: [number, number] = [77.58, 12.96]

const nextId = (prefix: string, items: { id: string }[], start: number) => {
  const numbers = items.map((item) => Number(item.id.replace(/\D/g, ''))).filter(Number.isFinite)
  return `${prefix}${Math.max(start, ...numbers) + 1}`
}

export const mockProvider: DataProvider = {
  mode: 'mock',

  async getDashboardOverview() {
    await sleep(150)
    const activeIncidents = incidents.filter((i) => i.status !== 'resolved' && i.status !== 'verified').length
    return {
      monitoredAssets: ASSETS.length + PIPELINES.length,
      activeIncidents,
      criticalPipelineAlerts: PIPELINES.filter((p) => p.status === 'critical').length,
      zonesWithSupplyRisk: ZONES.filter((z) => z.supplyRisk !== 'low').length,
      pendingInspections: maintenance.filter((t) => t.status === 'pending' || t.status === 'scheduled').length,
      openMaintenanceTasks: maintenance.filter((t) => t.status !== 'completed' && t.status !== 'verified').length,
    }
  },

  async getZones() {
    await sleep(120)
    return clone(ZONES)
  },

  async getAssets() {
    await sleep(120)
    return clone(ASSETS)
  },

  async getPipelines() {
    await sleep(150)
    return clone(PIPELINES)
  },

  async getPipelineAnomalies() {
    await sleep(120)
    return clone(PIPELINE_ANOMALIES)
  },

  async getBuildings() {
    await sleep(120)
    return clone(BUILDINGS)
  },

  async getSupplyPoints() {
    await sleep(120)
    return clone(ZONE_SUPPLY)
  },

  async getSupplyPredictions() {
    await sleep(120)
    return clone(SUPPLY_PREDICTIONS)
  },

  async getWaterloggingHotspots() {
    await sleep(120)
    return clone(WATERLOGGING_HOTSPOTS)
  },

  async getRainfall() {
    await sleep(80)
    return RAINFALL_MONTHLY.map((item) => item.mm)
  },

  async getIncidents() {
    await sleep(150)
    return clone(incidents)
  },

  async createIncident(input: NewIncidentInput) {
    await sleep(200)
    const now = new Date().toISOString()
    const created: Incident = {
      id: nextId('INC-', incidents, 1100),
      ...input,
      coordinates: ASSETS.find((a) => a.id === input.assetId)?.coordinates ?? ZONE_CENTER,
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
    await sleep(150)
    const target = incidents.find((i) => i.id === id)
    if (!target) throw new Error(`Incident ${id} not found`)
    target.status = status
    target.history = [...target.history, { at: new Date().toISOString(), text: `Status changed to ${status}` }]
    return clone(target)
  },

  async getMaintenanceTasks() {
    await sleep(150)
    return clone(maintenance)
  },

  async createMaintenanceTask(input: NewMaintenanceInput) {
    await sleep(200)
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
    await sleep(150)
    const target = maintenance.find((t) => t.id === id)
    if (!target) throw new Error(`Maintenance task ${id} not found`)
    Object.assign(target, patch)
    return clone(target)
  },
}
