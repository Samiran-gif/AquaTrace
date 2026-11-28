export type AssetStatus = "operational" | "maintenance" | "degraded" | "offline";
export type UserRole = "admin" | "operator" | "viewer";

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
}

export interface LoginPayload {
  identifier: string;
  password: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: "bearer";
  expires_at: string;
  user: AuthUser;
}

export interface LogoutResponse {
  revoked: boolean;
  message: string;
}
export type AssetType = "node" | "pipeline";
export type SensorType = "flow" | "pressure";
export type ReadingQuality = "good" | "suspect" | "bad" | "missing";
export type AnomalyType =
  | "pressure_low"
  | "pressure_high"
  | "flow_surge"
  | "flow_deviation"
  | "zero_flow"
  | "statistical_outlier";
export type Severity = "low" | "medium" | "high";
export type DetectionMethod = "rule" | "robust_z";
export type PriorityCategory =
  | "critical"
  | "high"
  | "moderate"
  | "low"
  | "insufficient_evidence";
export type EvidenceStrength = "insufficient" | "low" | "moderate" | "full";
export type InspectionStatus =
  | "open"
  | "assigned"
  | "in_progress"
  | "completed"
  | "cancelled";

export interface ErrorEnvelope {
  error: {
    code: string;
    message: string;
    details: unknown;
  };
}

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
}

export interface RecordMetadata {
  data_source: "simulated";
  notes?: string | null;
}

export interface ZoneRead {
  id: string;
  name: string;
  description: string;
  status: AssetStatus;
  boundary: { type: string; coordinates: number[][][] };
  node_count: number;
  pipeline_count: number;
  total_length_m: number;
  metadata: RecordMetadata;
}

export interface NodeRead {
  id: string;
  zone_id: string;
  node_type: string;
  coordinates: [number, number];
  elevation_m: number;
  status: AssetStatus;
  metadata: RecordMetadata;
}

export interface PipelineRead {
  id: string;
  zone_id: string;
  from_node_id: string;
  to_node_id: string;
  material: string;
  diameter_mm: number;
  installation_year: number;
  length_m: number;
  status: AssetStatus;
  geometry: { type: string; coordinates: [number, number][] };
  metadata: RecordMetadata;
}

export interface ListResponse<T> {
  items: T[];
  count: number;
  data_source: "simulated";
}

export interface MapFeature {
  type: "Feature";
  id: string;
  geometry: {
    type: "Polygon" | "LineString" | "Point";
    coordinates: unknown;
  };
  properties: {
    kind: "zone" | "pipeline" | "node";
    zone_id: string;
    status: AssetStatus;
    name?: string;
    node_count?: number;
    pipeline_count?: number;
    total_length_m?: number;
    from_node_id?: string;
    to_node_id?: string;
    material?: string;
    diameter_mm?: number;
    installation_year?: number;
    length_m?: number;
    node_type?: string;
    elevation_m?: number;
  };
}

export interface MapCollection {
  type: "FeatureCollection";
  features: MapFeature[];
  bbox: [number, number, number, number] | null;
  data_source: "simulated";
  disclaimer: string;
  counts: { zones: number; pipelines: number; nodes: number };
}

export interface SensorRead {
  sensor_id: string;
  sensor_type: SensorType;
  asset_id: string;
  asset_type: AssetType;
  zone_id: string;
  unit: string;
  status: AssetStatus;
  installation: {
    installed_on: string;
    model: string;
    calibration_due: string;
  };
  metadata: RecordMetadata;
}

export interface ReadingRead {
  reading_id: string;
  sensor_id: string;
  asset_id: string;
  zone_id: string;
  timestamp: string;
  value: number | null;
  unit: string;
  quality: ReadingQuality;
  data_source: "simulated";
}

export interface PagedReadings {
  items: ReadingRead[];
  count: number;
  total: number;
  limit: number;
  offset: number;
  data_source: "simulated";
}

export interface LatestReadingsResponse {
  zone_id: string;
  sensor_type: SensorType | null;
  as_of: string | null;
  items: ReadingRead[];
  count: number;
  data_source: "simulated";
}

export interface Detection {
  detection_id: string;
  sensor_id: string;
  asset_id: string;
  zone_id: string;
  scope: "sensor";
  timestamp: string;
  anomaly_type: AnomalyType;
  severity: Severity;
  method: DetectionMethod;
  score: number;
  observed_value: number;
  unit: string;
  baseline: {
    type: "rolling_median" | "none";
    value: number | null;
    scale: number | null;
    neighbours: number;
    limit: number | null;
  };
  explanation: string;
  data_quality: ReadingQuality;
  data_source: "simulated";
  needs_inspection: boolean;
  persistent: boolean;
  run_length: number;
  run_start: string | null;
  run_end: string | null;
}

export interface DetectionList {
  items: Detection[];
  count: number;
  total: number;
  limit: number;
  offset: number;
  engine_version: string;
  config_fingerprint: string;
  data_source: "simulated";
}

export interface DetectionSummary {
  total_detections: number;
  by_severity: Record<string, number>;
  by_anomaly_type: Record<string, number>;
  by_method: Record<string, number>;
  needs_inspection: number;
  persistent: number;
  affected_zones: { zone_id: string; detection_count: number; sensor_count: number }[];
  affected_sensors: { sensor_id: string; detection_count: number }[];
  data_quality: {
    total_issues: number;
    excluded_from_evidence: number;
    by_issue: Record<string, number>;
    by_sensor: Record<string, number>;
  };
  scope_note: string;
  engine_version: string;
  config_fingerprint: string;
  data_source: "simulated";
}

export interface PriorityItem {
  asset_id: string;
  asset_type: AssetType;
  zone_id: string;
  asset_status: AssetStatus;
  priority_score: number | null;
  priority_category: PriorityCategory;
  contributing_detection_count: number;
  contributing_detection_ids: string[];
  distinct_evidence_count: number;
  evidence_summary: string;
  data_quality_summary: {
    usable_readings: number;
    total_readings: number;
    issues: number;
    excluded_from_evidence: number;
    by_issue: Record<string, number>;
  };
  recommended_action: string;
  evidence_strength: EvidenceStrength;
  is_inspection_candidate: boolean;
  data_source: "simulated";
}

export interface PriorityDetail extends PriorityItem {
  sensor_ids: string[];
  scoring_factors: { name: string; points: number; detail: string }[];
  score_calculation: string;
  evidence_references: {
    detection_id: string;
    sensor_id: string;
    anomaly_type: string;
    severity: Severity;
    timestamp: string;
    persistent: boolean;
  }[];
  neighbour_context: { related_id: string; detection_count: number }[];
  limitations: string[];
  thresholds: {
    categories: Record<string, number>;
    min_usable_readings: number;
  };
}

export interface PriorityList {
  items: PriorityItem[];
  count: number;
  total: number;
  limit: number;
  offset: number;
  sort: string;
  order: "asc" | "desc";
  engine_version: string;
  detection_config_fingerprint: string;
  priority_config_fingerprint: string;
  data_source: "simulated";
}

export interface PrioritySummary {
  total_prioritized_assets: number;
  category_distribution: Record<string, number>;
  zone_distribution: Record<string, number>;
  type_distribution: Record<string, number>;
  inspection_candidates: { count: number; asset_ids: string[] };
  insufficient_evidence: { count: number; asset_ids: string[] };
  top_priorities: {
    asset_id: string;
    asset_type: string;
    zone_id: string;
    priority_score: number;
    priority_category: string;
    evidence_strength: string;
  }[];
  scope_note: string;
  engine_version: string;
  detection_config_fingerprint: string;
  priority_config_fingerprint: string;
  data_source: "simulated";
}

export type AlertStatus =
  | "open"
  | "acknowledged"
  | "escalated"
  | "resolved"
  | "dismissed";

export interface AlertRead {
  alert_id: string;
  detection_id: string;
  asset_id: string;
  asset_type: AssetType;
  zone_id: string;
  sensor_id: string;
  anomaly_type: AnomalyType;
  severity: Severity;
  status: AlertStatus;
  title: string;
  summary: string;
  observed_value: number;
  unit: string;
  detected_at: string;
  created_at: string;
  updated_at: string;
  acknowledged_by: string | null;
  acknowledged_at: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  notes: string | null;
  related_inspection_id: string | null;
  data_source: "simulated";
}

export interface AlertList {
  items: AlertRead[];
  count: number;
  total: number;
  limit: number;
  offset: number;
  data_source: "simulated";
}

export interface AlertSummary {
  total: number;
  by_status: Record<string, number>;
  by_severity: Record<string, number>;
  open_count: number;
  acknowledged_count: number;
  escalated_count: number;
  resolved_count: number;
  dismissed_count: number;
  high_severity_open: number;
  scope_note: string;
  data_source: "simulated";
}

export interface AlertUpdatePayload {
  status?: AlertStatus;
  notes?: string;
}

export interface InspectionNote {
  timestamp: string;
  text: string;
}

export interface InspectionRead {
  inspection_id: string;
  asset_id: string;
  asset_type: AssetType;
  zone_id: string;
  related_detection_ids: string[];
  priority_score: number | null;
  priority_category: PriorityCategory | null;
  priority_snapshot_at: string | null;
  title: string;
  description: string;
  recommended_action: string;
  status: InspectionStatus;
  created_at: string;
  updated_at: string;
  assigned_to: string | null;
  notes: InspectionNote[];
  completed_at: string | null;
  origin: "priority" | "manual";
  data_source: "simulated";
}

export interface InspectionList {
  items: InspectionRead[];
  count: number;
  total: number;
  limit: number;
  offset: number;
  sort: string;
  order: "asc" | "desc";
  data_source: "simulated";
}

export interface InspectionSummary {
  total_tasks: number;
  status_distribution: Record<string, number>;
  zone_distribution: Record<string, number>;
  priority_distribution: Record<string, number>;
  active_count: number;
  completed_count: number;
  cancelled_count: number;
  scope_note: string;
  data_source: "simulated";
}

export interface InspectionCreatePayload {
  asset_id: string;
  title?: string;
  description?: string;
  related_detection_ids?: string[];
  assigned_to?: string;
}

export interface InspectionUpdatePayload {
  status?: InspectionStatus;
  assigned_to?: string;
  unassign?: boolean;
  notes?: string;
}

export interface AnalyticsOverview {
  assets: { nodes: number; pipelines: number; total: number };
  zones: { total: number };
  sensors: {
    total: number;
    by_type: Record<string, number>;
    by_status: Record<string, number>;
  };
  readings: {
    total: number;
    by_quality: Record<ReadingQuality, number>;
    usable_share: number | null;
  };
  anomalies: {
    total: number;
    by_type: Record<string, number>;
    by_severity: Record<string, number>;
    by_method: Record<string, number>;
    data_quality_issues: number;
  };
  priorities: {
    total_assets: number;
    by_category: Record<string, number>;
  };
  inspections: {
    total: number;
    by_status: Record<string, number>;
  };
  engine: {
    detection_config_fingerprint: string;
    priority_config_fingerprint: string;
  };
  generated_from: "simulated";
  note: string;
  data_source: "simulated";
}

export interface ZoneAnalyticsItem {
  zone_id: string;
  assets: { nodes: number; pipelines: number; total: number };
  sensors: {
    total: number;
    by_type: Record<string, number>;
    by_status: Record<string, number>;
    assets_with_sensor: number;
    coverage_share: number | null;
  };
  readings: {
    total: number;
    by_quality: Record<ReadingQuality, number>;
    usable_share: number | null;
  };
  anomalies: {
    total: number;
    by_type: Record<string, number>;
    by_severity: Record<string, number>;
    data_quality_issues: number;
  };
  priorities: {
    total_assets: number;
    by_category: Record<string, number>;
    inspection_candidates: number;
  };
  inspections: {
    total: number;
    by_status: Record<string, number>;
  };
}

export interface AnalyticsZones {
  items: ZoneAnalyticsItem[];
  count: number;
  generated_from: "simulated";
  note: string;
  data_source: "simulated";
}

export interface AnalyticsTrends {
  bucket: "day";
  range: { start: string | null; end: string | null };
  filters: { zone_id: string | null; sensor_id: string | null };
  anomaly_trend: { period: string; total: number; by_type: Record<string, number> }[];
  reading_quality_trend: {
    period: string;
    total: number;
    by_quality: Record<ReadingQuality, number>;
    usable_share: number | null;
  }[];
  inspection_completion_trend: {
    series: { period: string; completed: number }[];
    total_completed_in_range: number;
    note: string;
  };
  generated_from: "simulated";
  note: string;
  data_source: "simulated";
}

export interface AnalyticsInsights {
  count: number;
  items: {
    rule: string;
    level: "warning" | "info";
    subject: string | null;
    text: string;
    evidence: Record<string, unknown>;
    data_source: "simulated";
  }[];
  limitations: string[];
  thresholds: {
    zone_detection_share: number;
    missing_share: number;
    suspect_share: number;
  };
  generated_from: "simulated";
  data_source: "simulated";
}
