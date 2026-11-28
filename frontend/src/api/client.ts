import type {
  AlertList,
  AlertRead,
  AlertSummary,
  AlertUpdatePayload,
  AnalyticsInsights,
  AnalyticsOverview,
  AnalyticsTrends,
  AnalyticsZones,
  AuthUser,
  Detection,
  DetectionList,
  DetectionSummary,
  ErrorEnvelope,
  HealthResponse,
  InspectionCreatePayload,
  InspectionList,
  InspectionRead,
  InspectionSummary,
  InspectionUpdatePayload,
  LatestReadingsResponse,
  ListResponse,
  LoginPayload,
  LoginResponse,
  LogoutResponse,
  MapCollection,
  NodeRead,
  PagedReadings,
  PipelineRead,
  PriorityDetail,
  PriorityList,
  PrioritySummary,
  SensorRead,
  ZoneRead,
} from "../types/api";

const RAW_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";
export const API_BASE_URL = RAW_BASE.replace(/\/$/, "");
const API_PREFIX = "/api/v1";

let authToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function setOnUnauthorized(handler: (() => void) | null): void {
  onUnauthorizedHandler = handler;
}

export class ApiError extends Error {
  status: number;
  code: string;
  details: unknown;

  constructor(status: number, code: string, message: string, details: unknown = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") {
      sp.set(k, String(v));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const authHeaders: Record<string, string> = authToken
    ? { Authorization: `Bearer ${authToken}` }
    : {};

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...authHeaders,
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let code = `http_${res.status}`;
    let message = `Request failed with status ${res.status}`;
    let details: unknown = null;
    try {
      const body = (await res.json()) as Partial<ErrorEnvelope>;
      if (body?.error) {
        code = body.error.code || code;
        message = body.error.message || message;
        details = body.error.details ?? null;
      }
    } catch {
      // Response body was not JSON; keep HTTP fallback message.
    }
    if (res.status === 401 && path !== `${API_PREFIX}/auth/login`) {
      onUnauthorizedHandler?.();
    }
    throw new ApiError(res.status, code, message, details);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export const api = {
  health: () => request<HealthResponse>("/health"),

  // Auth
  login: (payload: LoginPayload) =>
    request<LoginResponse>(`${API_PREFIX}/auth/login`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  logout: () =>
    request<LogoutResponse>(`${API_PREFIX}/auth/logout`, {
      method: "POST",
    }),
  me: () => request<AuthUser>(`${API_PREFIX}/auth/me`),

  // Network & GeoJSON Map
  getMap: (params: { zone_id?: string; status?: string } = {}) =>
    request<MapCollection>(`${API_PREFIX}/network/map${buildQuery(params)}`),
  listZones: (params: { status?: string } = {}) =>
    request<ListResponse<ZoneRead>>(`${API_PREFIX}/zones${buildQuery(params)}`),
  getZone: (zoneId: string) => request<ZoneRead>(`${API_PREFIX}/zones/${zoneId}`),
  listNodes: (params: { zone_id?: string; node_type?: string; status?: string } = {}) =>
    request<ListResponse<NodeRead>>(`${API_PREFIX}/nodes${buildQuery(params)}`),
  getNode: (nodeId: string) => request<NodeRead>(`${API_PREFIX}/nodes/${nodeId}`),
  listPipelines: (params: { zone_id?: string; status?: string; material?: string } = {}) =>
    request<ListResponse<PipelineRead>>(`${API_PREFIX}/pipelines${buildQuery(params)}`),
  getPipeline: (pipelineId: string) => request<PipelineRead>(`${API_PREFIX}/pipelines/${pipelineId}`),

  // Sensors & Readings
  listSensors: (params: { zone_id?: string; sensor_type?: string; asset_id?: string } = {}) =>
    request<ListResponse<SensorRead>>(`${API_PREFIX}/sensors${buildQuery(params)}`),
  getSensor: (sensorId: string) => request<SensorRead>(`${API_PREFIX}/sensors/${sensorId}`),
  getSensorReadings: (
    sensorId: string,
    params: {
      start_time?: string;
      end_time?: string;
      quality?: string;
      sort?: "asc" | "desc";
      limit?: number;
      offset?: number;
    } = {},
  ) => request<PagedReadings>(`${API_PREFIX}/sensors/${sensorId}/readings${buildQuery(params)}`),
  getLatestZoneReadings: (zoneId: string, params: { sensor_type?: string } = {}) =>
    request<LatestReadingsResponse>(`${API_PREFIX}/zones/${zoneId}/readings/latest${buildQuery(params)}`),

  // Detections
  listDetections: (
    params: {
      zone_id?: string;
      sensor_id?: string;
      anomaly_type?: string;
      severity?: string;
      detection_method?: string;
      limit?: number;
      offset?: number;
    } = {},
  ) => request<DetectionList>(`${API_PREFIX}/detections${buildQuery(params)}`),
  getDetectionSummary: (params: { zone_id?: string; sensor_id?: string } = {}) =>
    request<DetectionSummary>(`${API_PREFIX}/detections/summary${buildQuery(params)}`),
  getDetection: (detectionId: string) => request<Detection>(`${API_PREFIX}/detections/${detectionId}`),

  // Priorities
  listPriorities: (
    params: {
      zone_id?: string;
      asset_type?: string;
      category?: string;
      evidence_strength?: string;
      inspection_only?: boolean;
      sort?: string;
      order?: "asc" | "desc";
      limit?: number;
      offset?: number;
    } = {},
  ) => request<PriorityList>(`${API_PREFIX}/priorities${buildQuery(params)}`),
  getPrioritySummary: (params: { zone_id?: string; asset_type?: string } = {}) =>
    request<PrioritySummary>(`${API_PREFIX}/priorities/summary${buildQuery(params)}`),
  getPriority: (assetId: string) => request<PriorityDetail>(`${API_PREFIX}/priorities/${assetId}`),

  // Inspections
  listInspections: (
    params: {
      asset_id?: string;
      zone_id?: string;
      status?: string;
      priority_category?: string;
      sort?: string;
      order?: "asc" | "desc";
      limit?: number;
      offset?: number;
    } = {},
  ) => request<InspectionList>(`${API_PREFIX}/inspections${buildQuery(params)}`),
  getInspectionSummary: () => request<InspectionSummary>(`${API_PREFIX}/inspections/summary`),
  getInspection: (inspectionId: string) => request<InspectionRead>(`${API_PREFIX}/inspections/${inspectionId}`),
  createInspection: (payload: InspectionCreatePayload) =>
    request<InspectionRead>(`${API_PREFIX}/inspections`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateInspection: (inspectionId: string, payload: InspectionUpdatePayload) =>
    request<InspectionRead>(`${API_PREFIX}/inspections/${inspectionId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  // Analytics
  getAnalyticsOverview: () => request<AnalyticsOverview>(`${API_PREFIX}/analytics/overview`),
  getAnalyticsZones: () => request<AnalyticsZones>(`${API_PREFIX}/analytics/zones`),
  getAnalyticsTrends: (params: { zone_id?: string; sensor_id?: string } = {}) =>
    request<AnalyticsTrends>(`${API_PREFIX}/analytics/trends${buildQuery(params)}`),
  getAnalyticsInsights: () => request<AnalyticsInsights>(`${API_PREFIX}/analytics/insights`),

  // Alerts
  getAlertSummary: () => request<AlertSummary>(`${API_PREFIX}/alerts/summary`),
  listAlerts: (params: {
    status?: string;
    severity?: string;
    zone_id?: string;
    asset_id?: string;
    limit?: number;
    offset?: number;
  } = {}) => request<AlertList>(`${API_PREFIX}/alerts${buildQuery(params)}`),
  getAlert: (alertId: string) => request<AlertRead>(`${API_PREFIX}/alerts/${alertId}`),
  updateAlert: (alertId: string, payload: AlertUpdatePayload) =>
    request<AlertRead>(`${API_PREFIX}/alerts/${alertId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
};
