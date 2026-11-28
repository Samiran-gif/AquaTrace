export interface StorySectionData {
  id: string
  code: string
  eyebrow: string
  title: string
  description: string
  highlights: string[]
  visualVariant: 'challenge' | 'network' | 'detection' | 'management' | 'unified'
}

export interface HorizontalStageData {
  step: string
  title: string
  subtitle: string
  summary: string
  capabilities: string[]
}

export interface SampleStatData {
  id: string
  value: number
  suffix?: string
  label: string
  detail: string
}

export const LANDING_NAV_LINKS = [
  { id: 'section-a', label: 'Challenge' },
  { id: 'section-b', label: 'Network' },
  { id: 'section-c', label: 'Detection' },
  { id: 'section-d', label: 'Management' },
  { id: 'section-e', label: 'Platform' },
  { id: 'horizontal-sequence', label: 'Workflow' },
  { id: 'sample-metrics', label: 'Metrics' },
] as const

export const STORY_SECTIONS: StorySectionData[] = [
  {
    id: 'section-a',
    code: '01',
    eyebrow: 'Section A · The Urban Water Challenge',
    title: 'Cities run on water networks they can barely see.',
    description:
      'Aging underground mains, fragmented telemetry, and delayed field reporting turn minor pressure drops into costly bursts, supply shortfalls, and localized flooding.',
    highlights: [
      'Subsurface failures often surface hours or days after pressure shifts begin.',
      'Disconnected spreadsheets and siloed maps slow down dispatch decisions.',
      'Reactive repairs cost more than early, zone-aware intervention.',
    ],
    visualVariant: 'challenge',
  },
  {
    id: 'section-b',
    code: '02',
    eyebrow: 'Section B · See the Hidden Network',
    title: 'Every junction, valve, pump, and main in one living map.',
    description:
      'AquaTrace unifies urban water zones, distribution pipelines, reservoirs, and live sensor nodes into an interactive geospatial twin built for control-room clarity.',
    highlights: [
      'Filter by operational zone, asset type, and live status in seconds.',
      'Inspect pipe diameter, material, flow rate, and isolation valves in context.',
      'Trace upstream and downstream connections from any selected node.',
    ],
    visualVariant: 'network',
  },
  {
    id: 'section-c',
    code: '03',
    eyebrow: 'Section C · Detect Before It Becomes Critical',
    title: 'Spot pressure drops and anomalies before a break escalates.',
    description:
      'Continuous pipeline intelligence flags abnormal flow and pressure deviations early, linking suspected leakage signals directly to structured incident workflows.',
    highlights: [
      'Surface critical and warning corridors with deviation telemetry.',
      'Separate confirmed leaks from candidate anomalies requiring field checks.',
      'Route incidents to maintenance crews with full asset history.',
    ],
    visualVariant: 'detection',
  },
  {
    id: 'section-d',
    code: '04',
    eyebrow: 'Section D · Intelligent Water Management',
    title: 'Balance supply reliability, building wastage, and flood risk.',
    description:
      'Beyond the pipe network, AquaTrace tracks zone-level supply versus demand, flags unusual building consumption, and monitors urban waterlogging hotspots.',
    highlights: [
      'Compare daily zone supply against demand and projected shortfalls.',
      'Identify buildings with sustained consumption spikes against 14-day baselines.',
      'Correlate rainfall trends with drainage overflow and flood-prone junctions.',
    ],
    visualVariant: 'management',
  },
  {
    id: 'section-e',
    code: '05',
    eyebrow: 'Section E · One Unified Intelligence Platform',
    title: 'From telemetry signal to verified repair — in one workspace.',
    description:
      'Operations teams, analysts, and field supervisors work from a single source of truth connecting GIS maps, diagnostics, incident triage, and maintenance verification.',
    highlights: [
      'Ten integrated operational modules sharing one consistent data contract.',
      'Cross-module search and deep links from map alerts to repair tickets.',
      'Built for both prototype simulation and live FastAPI/ML integration.',
    ],
    visualVariant: 'unified',
  },
]

export const HORIZONTAL_STAGES: HorizontalStageData[] = [
  {
    step: '01',
    title: 'Infrastructure Visibility',
    subtitle: 'Geospatial Network Twin',
    summary:
      'Map every zone, reservoir, pump station, valve, and pipeline corridor with instant layer toggling and asset-level inspection.',
    capabilities: ['Multi-layer MapLibre GIS', 'Zone & status filtering', 'Connected pipe tracing'],
  },
  {
    step: '02',
    title: 'Pipeline Intelligence',
    subtitle: 'Flow & Pressure Diagnostics',
    summary:
      'Monitor flow rates and pressure bars across transmission and distribution mains to surface anomalies before failure.',
    capabilities: ['Anomaly deviation tracking', 'Corridor health breakdown', 'Direct incident linking'],
  },
  {
    step: '03',
    title: 'Water Supply Monitoring',
    subtitle: 'Demand, Wastage & Drainage',
    summary:
      'Track zone supply-demand balance, spot potential building wastage against 14-day baselines, and watch waterlogging hotspots.',
    capabilities: ['Zone MLD balance', '14-day building baselines', 'Rainfall & hotspot risk'],
  },
  {
    step: '04',
    title: 'Incident Response',
    subtitle: 'Triage to Verified Repair',
    summary:
      'Log incidents with structured validation, assign field staff, record inspection notes, and verify completed maintenance.',
    capabilities: ['Status lifecycle tracking', 'Staff dispatch & notes', 'Analytics & audit trail'],
  },
]

export const SAMPLE_STATS: SampleStatData[] = [
  {
    id: 'assets',
    value: 52,
    label: 'Monitored Assets & Mains',
    detail: 'Sample prototype inventory (junctions, valves, pumps, reservoirs, sensors & pipelines)',
  },
  {
    id: 'pipelines',
    value: 24,
    label: 'Pipeline Segments Tracked',
    detail: 'Demo distribution corridors with flow and pressure telemetry',
  },
  {
    id: 'zones',
    value: 4,
    label: 'Urban Supply Zones',
    detail: 'Sample city sectors modeled for supply, wastage, and waterlogging',
  },
  {
    id: 'modules',
    value: 10,
    label: 'Unified Platform Modules',
    detail: 'Integrated operational views from GIS network to maintenance verification',
  },
]
