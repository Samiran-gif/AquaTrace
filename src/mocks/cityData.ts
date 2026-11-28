import type {
  Asset,
  Building,
  Incident,
  LngLat,
  MaintenanceTask,
  Pipeline,
  PipelineAnomaly,
  Zone,
  WaterloggingHotspot,
  ZoneSupplyPoint,
  SupplyPrediction,
} from '../types'

/*
 * PROTOTYPE CITY DATA — FICTIONAL.
 * Not real municipal data. A synthetic 4x4 block grid near an arbitrary WGS84 origin.
 * Every ID here is referenced consistently across modules (pipeline -> anomaly -> incident -> maintenance).
 */

const ORIGIN_LNG = 77.56
const ORIGIN_LAT = 12.94
const STEP = 0.01
const MID_LNG = 77.58
const MID_LAT = 12.96
const MAX_LNG = ORIGIN_LNG + 4 * STEP
const MAX_LAT = ORIGIN_LAT + 4 * STEP

/** Grid node at column i, row j. Junction IDs use the same i/j indices (J-ij). */
const node = (i: number, j: number): LngLat => [+(ORIGIN_LNG + i * STEP).toFixed(5), +(ORIGIN_LAT + j * STEP).toFixed(5)]

/** Zone is derived from coordinates so asset, pipeline and incident zones can never disagree with their location. */
export const zoneIdOf = (point: LngLat): string => {
  const [lng, lat] = point
  return `Z-${lng < MID_LNG ? 'WEST' : 'EAST'}-${lat >= MID_LAT ? 'NORTH' : 'SOUTH'}`
}

export const ZONES: Zone[] = [
  {
    id: 'Z-WEST-NORTH',
    name: 'West North',
    ring: [[ORIGIN_LNG, MID_LAT], [MID_LNG, MID_LAT], [MID_LNG, MAX_LAT], [ORIGIN_LNG, MAX_LAT], [ORIGIN_LNG, MID_LAT]],
    supplyRisk: 'high',
  },
  {
    id: 'Z-EAST-NORTH',
    name: 'East North',
    ring: [[MID_LNG, MID_LAT], [MAX_LNG, MID_LAT], [MAX_LNG, MAX_LAT], [MID_LNG, MAX_LAT], [MID_LNG, MID_LAT]],
    supplyRisk: 'low',
  },
  {
    id: 'Z-WEST-SOUTH',
    name: 'West South',
    ring: [[ORIGIN_LNG, ORIGIN_LAT], [MID_LNG, ORIGIN_LAT], [MID_LNG, MID_LAT], [ORIGIN_LNG, MID_LAT], [ORIGIN_LNG, ORIGIN_LAT]],
    supplyRisk: 'medium',
  },
  {
    id: 'Z-EAST-SOUTH',
    name: 'East South',
    ring: [[MID_LNG, ORIGIN_LAT], [MAX_LNG, ORIGIN_LAT], [MAX_LNG, MID_LAT], [MID_LNG, MID_LAT], [MID_LNG, ORIGIN_LAT]],
    supplyRisk: 'low',
  },
]

/** Grid edges: horizontal rows at j = 0, 2, 4 and vertical columns at i = 0, 2, 4. */
const EDGES: [[number, number], [number, number]][] = []
for (const j of [0, 2, 4]) for (let i = 0; i < 4; i++) EDGES.push([[i, j], [i + 1, j]])
for (const i of [0, 2, 4]) for (let j = 0; j < 4; j++) EDGES.push([[i, j], [i, j + 1]])

const junctionId = (i: number, j: number) => `J-${i}${j}`

const MATERIALS: Pipeline['material'][] = ['DI', 'HDPE', 'PVC', 'Steel']
const DIAMETERS = [300, 250, 200, 150, 100]

/** Pipeline IDs P-101 .. P-120. Anomalies below reference these exact IDs. */
export const PIPELINES: Pipeline[] = EDGES.map(([a, b], index) => {
  const start = node(...a)
  const end = node(...b)
  const midpoint: LngLat = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2]
  const id = `P-${101 + index}`
  const overrides: Partial<Pipeline> =
    id === 'P-104'
      ? { status: 'critical', flowLps: 41.8, pressureBar: 1.1 }
      : id === 'P-111'
        ? { status: 'warning', flowLps: 22.4, pressureBar: 2.1 }
        : id === 'P-117'
          ? { status: 'warning', flowLps: 15.0, pressureBar: 2.4 }
          : id === 'P-122'
            ? { status: 'critical', flowLps: 9.2, pressureBar: 1.4 }
            : {}
  return {
    id,
    name: `Main ${id}`,
    zoneId: zoneIdOf(midpoint),
    diameterMm: DIAMETERS[index % DIAMETERS.length],
    material: MATERIALS[index % MATERIALS.length],
    lengthM: 1100 + (index % 4) * 40,
    status: 'normal',
    flowLps: +(18 + ((index * 7) % 12) + 0.4).toFixed(1),
    pressureBar: +(3.2 + ((index * 3) % 5) * 0.2).toFixed(1),
    lastUpdated: '2026-11-28T08:00:00Z',
    coordinates: [start, end],
    fromAssetId: junctionId(...a),
    toAssetId: junctionId(...b),
    ...overrides,
  }
})

/** Junctions at every grid node that a pipeline touches. Coordinates match pipeline endpoints. */
const junctionKeys = new Set<string>()
for (const [a, b] of EDGES) {
  junctionKeys.add(`${a[0]}${a[1]}`)
  junctionKeys.add(`${b[0]}${b[1]}`)
}

const junctionAssets: Asset[] = [...junctionKeys].map((key) => {
  const i = Number(key[0])
  const j = Number(key[1])
  const coordinates = node(i, j)
  return {
    id: junctionId(i, j),
    type: 'junction',
    name: `Junction ${i}${j}`,
    zoneId: zoneIdOf(coordinates),
    status: 'normal',
    coordinates,
    measurements: { pressureBar: +(3.4 + (i + j) * 0.05).toFixed(2) },
    installedYear: 2009,
  }
})

const pipelineById = (id: string): Pipeline => {
  const pipeline = PIPELINES.find((item) => item.id === id)
  if (!pipeline) throw new Error(`Unknown pipeline ${id}`)
  return pipeline
}

/** Midpoint of a pipeline, used to place valves and sensors on the line they monitor. */
const midpoint = (pipelineId: string): LngLat => {
  const [[x1, y1], [x2, y2]] = pipelineById(pipelineId).coordinates as [LngLat, LngLat]
  return [(x1 + x2) / 2, (y1 + y2) / 2]
}

const specialAssets: Asset[] = [
  {
    id: 'RS-01',
    type: 'reservoir',
    name: 'Reservoir RS-01 (West South)',
    zoneId: zoneIdOf(node(0, 0)),
    status: 'normal',
    coordinates: [node(0, 0)[0] - 0.003, node(0, 0)[1] - 0.003],
    measurements: { levelPct: 74, capacityMl: 12.5 },
    installedYear: 1998,
  },
  {
    id: 'PM-01',
    type: 'pump',
    name: 'Booster Pump PM-01',
    zoneId: zoneIdOf(node(4, 0)),
    status: 'normal',
    coordinates: [node(4, 0)[0] + 0.003, node(4, 0)[1] - 0.002],
    measurements: { flowLps: 46.2, powerKw: 38.5 },
    installedYear: 2015,
  },
  {
    id: 'PM-02',
    type: 'pump',
    name: 'Booster Pump PM-02',
    zoneId: zoneIdOf(node(0, 4)),
    status: 'warning',
    coordinates: [node(0, 4)[0] - 0.003, node(0, 4)[1] + 0.002],
    measurements: { flowLps: 31.0, powerKw: 30.1 },
    installedYear: 2011,
  },
  {
    id: 'VL-01',
    type: 'valve',
    name: 'Isolation Valve VL-01',
    zoneId: zoneIdOf(midpoint('P-104')),
    status: 'critical',
    coordinates: midpoint('P-104'),
    measurements: { openingPct: 100 },
    installedYear: 2017,
    relatedPipelineId: 'P-104',
    lastInspection: '2026-11-20',
  },
  {
    id: 'VL-02',
    type: 'valve',
    name: 'Control Valve VL-02',
    zoneId: zoneIdOf(midpoint('P-111')),
    status: 'warning',
    coordinates: midpoint('P-111'),
    measurements: { openingPct: 62 },
    installedYear: 2013,
    relatedPipelineId: 'P-111',
    lastInspection: '2026-10-02',
  },
  {
    id: 'SN-01',
    type: 'sensor',
    name: 'Pressure Sensor SN-01',
    zoneId: zoneIdOf(midpoint('P-122')),
    status: 'critical',
    coordinates: midpoint('P-122'),
    measurements: { pressureBar: 1.4 },
    installedYear: 2020,
    relatedPipelineId: 'P-122',
    sensorType: 'Pressure',
    unit: 'bar',
    latestReading: 1.4,
    lastCommunication: '2026-11-28T07:55:00Z',
  },
  {
    id: 'SN-02',
    type: 'sensor',
    name: 'Flow Sensor SN-02',
    zoneId: zoneIdOf(midpoint('P-117')),
    status: 'warning',
    coordinates: midpoint('P-117'),
    measurements: { flowLps: 15.0 },
    installedYear: 2020,
    relatedPipelineId: 'P-117',
    sensorType: 'Flow',
    unit: 'L/s',
    latestReading: 15.0,
    lastCommunication: '2026-11-28T07:58:00Z',
  },
]

export const ASSETS: Asset[] = [...junctionAssets, ...specialAssets]

/** ML output placeholders. Each anomaly references the pipeline and the incident it produced. */
export const PIPELINE_ANOMALIES: PipelineAnomaly[] = [
  { id: 'AN-2201', pipelineId: 'P-104', zoneId: zoneIdOf(midpoint('P-104')), detectedAt: '2026-11-28T06:40:00Z', metric: 'pressure', deviationPct: -38, status: 'open', incidentId: 'INC-1042', isMock: true },
  { id: 'AN-2202', pipelineId: 'P-122', zoneId: zoneIdOf(midpoint('P-122')), detectedAt: '2026-11-28T05:15:00Z', metric: 'flow', deviationPct: 27, status: 'open', incidentId: 'INC-1043', isMock: true },
  { id: 'AN-2203', pipelineId: 'P-111', zoneId: zoneIdOf(midpoint('P-111')), detectedAt: '2026-11-27T22:10:00Z', metric: 'pressure', deviationPct: -14, status: 'reviewed', incidentId: null, isMock: true },
]

const BUILDING_SPOTS: [string, number, number][] = [
  ['Greenfield Residences A', 0.0025, 0.0025],
  ['Lakeview Apartments', 0.0075, 0.0025],
  ['Civic Hospital Annex', 0.0025, 0.0075],
  ['Oakridge Tower', 0.0075, 0.0075],
  ['Stellar Commercial Plaza', 0.0125, 0.0025],
  ['Harbour School', 0.0125, 0.0125],
]

export const BUILDINGS: Building[] = BUILDING_SPOTS.map(([name, dLng, dLat], index) => {
  const coordinates: LngLat = [+(ORIGIN_LNG + dLng).toFixed(5), +(ORIGIN_LAT + dLat).toFixed(5)]
  const averageDailyLiters = 4200 + index * 650
  const dailyLiters = Array.from({ length: 14 }, (_, day) => Math.round(averageDailyLiters * (0.9 + ((day * 5 + index) % 7) * 0.03)))
  const status: Building['status'] = index === 2 ? 'potential_wastage' : index === 4 ? 'unusual' : 'normal'
  if (status === 'potential_wastage') dailyLiters[13] = Math.round(averageDailyLiters * 2.3)
  return {
    id: `BLD-${String(index + 1).padStart(3, '0')}`,
    name,
    zoneId: zoneIdOf(coordinates),
    coordinates,
    averageDailyLiters,
    lastReadingLiters: dailyLiters[13],
    status,
    lastReadingAt: '2026-11-28T07:00:00Z',
    dailyLiters,
  }
})

export const WATERLOGGING_HOTSPOTS: WaterloggingHotspot[] = [
  { id: 'WL-01', name: 'Underpass Lane 3', zoneId: zoneIdOf(node(1, 1)), coordinates: node(1, 1), risk: 'high', drainageOverflow: true, historicalEvents: 6 },
  { id: 'WL-02', name: 'Market Junction', zoneId: zoneIdOf(node(3, 3)), coordinates: node(3, 3), risk: 'medium', drainageOverflow: false, historicalEvents: 3 },
  { id: 'WL-03', name: 'Riverside Road', zoneId: zoneIdOf(node(3, 1)), coordinates: node(3, 1), risk: 'low', drainageOverflow: false, historicalEvents: 1 },
]

/** Monthly rainfall (mm) for the prototype season. Used by the waterlogging and analytics pages. */
export const RAINFALL_MONTHLY = [
  { month: 'Jun', mm: 84 },
  { month: 'Jul', mm: 142 },
  { month: 'Aug', mm: 118 },
  { month: 'Sep', mm: 96 },
  { month: 'Oct', mm: 37 },
  { month: 'Nov', mm: 12 },
]

export const ZONE_SUPPLY: ZoneSupplyPoint[] = [
  { zoneId: 'Z-WEST-NORTH', demandMld: 14.2, supplyMld: 11.1, shortageRisk: 'high' },
  { zoneId: 'Z-EAST-NORTH', demandMld: 11.0, supplyMld: 11.6, shortageRisk: 'low' },
  { zoneId: 'Z-WEST-SOUTH', demandMld: 9.8, supplyMld: 8.9, shortageRisk: 'medium' },
  { zoneId: 'Z-EAST-SOUTH', demandMld: 8.4, supplyMld: 9.0, shortageRisk: 'low' },
]

export const SUPPLY_PREDICTIONS: SupplyPrediction[] = ZONE_SUPPLY.map((zone) => ({
  zoneId: zone.zoneId,
  horizonHours: 24,
  predictedShortfallMld: +Math.max(0, zone.demandMld - zone.supplyMld + 0.6).toFixed(1),
  confidencePct: 70,
  isMock: true,
}))

/** Incidents reference real asset, pipeline, building and hotspot IDs. */
export const INITIAL_INCIDENTS: Incident[] = [
  {
    id: 'INC-1042',
    title: 'Abnormal pressure drop on P-104',
    description: 'Pressure fell 38% below the rolling baseline on this main. Possible burst or valve fault.',
    category: 'pipeline_anomaly',
    severity: 'critical',
    zoneId: zoneIdOf(midpoint('P-104')),
    locationLabel: 'Near VL-01',
    coordinates: midpoint('P-104'),
    assetId: 'VL-01',
    pipelineId: 'P-104',
    detectionSource: 'Anomaly AN-2201 (mock ML output)',
    reportedAt: '2026-11-28T06:45:00Z',
    status: 'assigned',
    assignedStaff: 'R. Mehta (Field Crew 2)',
    history: [
      { at: '2026-11-28T06:45:00Z', text: 'Incident created from anomaly AN-2201' },
      { at: '2026-11-28T07:05:00Z', text: 'Acknowledged by control room' },
      { at: '2026-11-28T07:10:00Z', text: 'Assigned to R. Mehta (Field Crew 2)' },
    ],
  },
  {
    id: 'INC-1043',
    title: 'Flow spike on P-122',
    description: 'Flow 27% above baseline with no matching demand change. Potential leakage.',
    category: 'potential_leakage',
    severity: 'high',
    zoneId: zoneIdOf(midpoint('P-122')),
    locationLabel: 'Near SN-01',
    coordinates: midpoint('P-122'),
    assetId: 'SN-01',
    pipelineId: 'P-122',
    detectionSource: 'Anomaly AN-2202 (mock ML output)',
    reportedAt: '2026-11-28T05:20:00Z',
    status: 'open',
    assignedStaff: null,
    history: [{ at: '2026-11-28T05:20:00Z', text: 'Incident created from anomaly AN-2202' }],
  },
  {
    id: 'INC-1044',
    title: 'Potential continuous flow at Civic Hospital Annex',
    description: 'Last reading is 2.3x the 14-day average. Verify before treating as a confirmed leak.',
    category: 'building_wastage',
    severity: 'medium',
    zoneId: zoneIdOf(BUILDINGS[2].coordinates),
    locationLabel: 'Civic Hospital Annex',
    coordinates: BUILDINGS[2].coordinates,
    assetId: null,
    pipelineId: null,
    detectionSource: 'Building consumption review (BLD-003)',
    reportedAt: '2026-11-27T18:30:00Z',
    status: 'acknowledged',
    assignedStaff: null,
    history: [{ at: '2026-11-27T18:30:00Z', text: 'Incident created from building consumption review' }],
  },
  {
    id: 'INC-1045',
    title: 'Underpass Lane 3 waterlogging',
    description: 'Standing water reported after rainfall. Drainage overflow observed at the underpass sump.',
    category: 'drainage_overflow',
    severity: 'high',
    zoneId: zoneIdOf(node(1, 1)),
    locationLabel: 'Underpass Lane 3',
    coordinates: node(1, 1),
    assetId: null,
    pipelineId: null,
    detectionSource: 'Waterlogging hotspot WL-01',
    reportedAt: '2026-11-26T11:02:00Z',
    status: 'in_progress',
    assignedStaff: 'Drainage Team B',
    history: [
      { at: '2026-11-26T11:02:00Z', text: 'Incident reported' },
      { at: '2026-11-26T12:00:00Z', text: 'Assigned to Drainage Team B' },
      { at: '2026-11-26T13:30:00Z', text: 'Work in progress' },
    ],
  },
]

/** Maintenance tasks reference real incident IDs. */
export const INITIAL_MAINTENANCE: MaintenanceTask[] = [
  {
    id: 'MT-501',
    incidentId: 'INC-1042',
    assetId: 'VL-01',
    assignedStaff: 'R. Mehta (Field Crew 2)',
    priority: 'urgent',
    scheduledDate: '2026-11-28',
    status: 'in_progress',
    inspectionNotes: 'Valve housing dry. Suspected seat wear; pressure transient logged.',
    repairOutcome: '',
    inspectionFindings: 'Valve seat wear suspected; housing dry.',
    verifiedBy: null,
  },
  {
    id: 'MT-502',
    incidentId: 'INC-1045',
    assetId: null,
    assignedStaff: 'Drainage Team B',
    priority: 'high',
    scheduledDate: '2026-11-27',
    status: 'completed',
    inspectionNotes: 'Sump blockage found and cleared.',
    repairOutcome: 'Drain cleared; monitoring for next rainfall.',
    inspectionFindings: 'Sump blocked with debris.',
    verifiedBy: null,
  },
  {
    id: 'MT-503',
    incidentId: 'INC-1043',
    assetId: 'SN-01',
    assignedStaff: 'Inspection Unit 1',
    priority: 'medium',
    scheduledDate: '2026-11-30',
    status: 'scheduled',
    inspectionNotes: '',
    repairOutcome: '',
    inspectionFindings: '',
    verifiedBy: null,
  },
]
