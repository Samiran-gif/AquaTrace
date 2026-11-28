import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, setAuthToken } from "../api/client";
import { AppRoutes } from "../App";
import { DetailDrawer, DisclaimerBanner, EmptyState, ErrorState, LoadingState } from "../components/ui/States";
import { AuthProvider } from "../context/AuthContext";
import { OverviewPage } from "../pages/OverviewPage";
import { PrioritiesPage } from "../pages/PrioritiesPage";
import { InspectionsPage } from "../pages/InspectionsPage";
import { DetectionsPage } from "../pages/DetectionsPage";
import { SensorsPage } from "../pages/SensorsPage";
import { AnalyticsPage } from "../pages/AnalyticsPage";
import type { UserRole } from "../types/api";

function wrap(ui: React.ReactNode, options?: { role?: UserRole | null; initialEntries?: string[] }) {
  const role = options && "role" in options ? options.role : "operator";
  window.sessionStorage.clear();
  setAuthToken(null);
  if (role) {
    window.sessionStorage.setItem("aquatrace_auth_token", "test-token");
    vi.spyOn(api, "me").mockResolvedValue({
      id: "USR-1",
      username: `test_${role}`,
      email: `${role}@aquatrace.local`,
      role,
      is_active: true,
      created_at: "2026-11-29T00:00:00Z",
    });
  }
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={options?.initialEntries}>
        <AuthProvider>{ui}</AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("Shared UI states", () => {
  it("renders loading, empty, disclaimer, and error with retry", async () => {
    const onRetry = vi.fn();
    render(
      <div>
        <DisclaimerBanner />
        <LoadingState label="Fetching..." />
        <EmptyState title="Nothing here" />
        <ErrorState error={new ApiError(404, "not_found", "Missing asset")} onRetry={onRetry} />
      </div>,
    );

    expect(screen.getByText(/Simulated Dataset/i)).toBeInTheDocument();
    expect(screen.getByText("Fetching...")).toBeInTheDocument();
    expect(screen.getByText("Nothing here")).toBeInTheDocument();
    expect(screen.getByText("not_found")).toBeInTheDocument();
    expect(screen.getByText("Missing asset")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("closes DetailDrawer on Escape key press", async () => {
    const onClose = vi.fn();
    render(
      <DetailDrawer open title="Test Drawer" onClose={onClose}>
        <p>Drawer body</p>
      </DetailDrawer>,
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("OverviewPage", () => {
  afterEach(() => vi.restoreAllMocks());

  it("renders KPI cards, zone summary, and insights from API data", async () => {
    vi.spyOn(api, "getAnalyticsOverview").mockResolvedValueOnce({
      assets: { nodes: 12, pipelines: 17, total: 29 },
      zones: { total: 3 },
      sensors: { total: 18, by_type: { flow: 6, pressure: 12 }, by_status: { operational: 15 } },
      readings: {
        total: 5184,
        by_quality: { good: 5000, suspect: 50, bad: 5, missing: 129 },
        usable_share: 0.9645,
      },
      anomalies: {
        total: 10,
        by_type: {},
        by_severity: { high: 4, medium: 3, low: 3 },
        by_method: { rule: 6, robust_z: 4 },
        data_quality_issues: 184,
      },
      priorities: {
        total_assets: 29,
        by_category: { critical: 2, high: 3, moderate: 4, low: 19, insufficient_evidence: 1 },
      },
      inspections: { total: 1, by_status: { open: 1 } },
      engine: { detection_config_fingerprint: "abc", priority_config_fingerprint: "def" },
      generated_from: "simulated",
      note: "Simulated overview note",
      data_source: "simulated",
    });
    vi.spyOn(api, "getAnalyticsZones").mockResolvedValueOnce({
      items: [
        {
          zone_id: "ZN-01",
          assets: { nodes: 4, pipelines: 6, total: 10 },
          sensors: {
            total: 6,
            by_type: {},
            by_status: {},
            assets_with_sensor: 6,
            coverage_share: 0.6,
          },
          readings: {
            total: 1728,
            by_quality: { good: 1700, suspect: 10, bad: 0, missing: 18 },
            usable_share: 0.98,
          },
          anomalies: { total: 5, by_type: {}, by_severity: {}, data_quality_issues: 28 },
          priorities: { total_assets: 10, by_category: {}, inspection_candidates: 2 },
          inspections: { total: 0, by_status: {} },
        },
      ],
      count: 1,
      generated_from: "simulated",
      note: "Simulated",
      data_source: "simulated",
    });
    vi.spyOn(api, "getAnalyticsTrends").mockResolvedValueOnce({
      bucket: "day",
      range: { start: null, end: null },
      filters: { zone_id: null, sensor_id: null },
      anomaly_trend: [{ period: "2026-11-25", total: 4, by_type: {} }],
      reading_quality_trend: [],
      inspection_completion_trend: { series: [], total_completed_in_range: 0, note: "Empty" },
      generated_from: "simulated",
      note: "Simulated",
      data_source: "simulated",
    });
    vi.spyOn(api, "getAnalyticsInsights").mockResolvedValueOnce({
      count: 1,
      items: [
        {
          rule: "zone_priority_elevated",
          level: "info",
          subject: "ZN-01",
          text: "ZN-01 has elevated assets.",
          evidence: {},
          data_source: "simulated",
        },
      ],
      limitations: ["Simulated only"],
      thresholds: { zone_detection_share: 0.5, missing_share: 0.02, suspect_share: 0.01 },
      generated_from: "simulated",
      data_source: "simulated",
    });

    render(wrap(<OverviewPage />));

    await waitFor(() => {
      expect(screen.getByText("Network Overview")).toBeInTheDocument();
    });
    expect(screen.getByText("29")).toBeInTheDocument();
    expect(screen.getByText("96.5%")).toBeInTheDocument();
    expect(screen.getByText("ZN-01 has elevated assets.")).toBeInTheDocument();
  });
});

describe("PrioritiesPage & InspectionsPage", () => {
  afterEach(() => vi.restoreAllMocks());

  it("renders priority list and opens detail drawer", async () => {
    vi.spyOn(api, "listZones").mockResolvedValueOnce({ items: [], count: 0, data_source: "simulated" });
    vi.spyOn(api, "getPrioritySummary").mockResolvedValueOnce({
      total_prioritized_assets: 1,
      category_distribution: { critical: 1, high: 0, moderate: 0, low: 0, insufficient_evidence: 0 },
      zone_distribution: { "ZN-01": 1 },
      type_distribution: { node: 0, pipeline: 1 },
      inspection_candidates: { count: 1, asset_ids: ["PL-001"] },
      insufficient_evidence: { count: 0, asset_ids: [] },
      top_priorities: [],
      scope_note: "Simulated priority",
      engine_version: "phase5.1",
      detection_config_fingerprint: "a",
      priority_config_fingerprint: "b",
      data_source: "simulated",
    });
    vi.spyOn(api, "listPriorities").mockResolvedValueOnce({
      items: [
        {
          asset_id: "PL-001",
          asset_type: "pipeline",
          zone_id: "ZN-01",
          asset_status: "operational",
          priority_score: 85,
          priority_category: "critical",
          contributing_detection_count: 2,
          contributing_detection_ids: ["DT-SN-FL-001-0200"],
          distinct_evidence_count: 1,
          evidence_summary: "2 detections",
          data_quality_summary: {
            usable_readings: 280,
            total_readings: 288,
            issues: 8,
            excluded_from_evidence: 8,
            by_issue: {},
          },
          recommended_action: "Schedule field inspection.",
          evidence_strength: "full",
          is_inspection_candidate: true,
          data_source: "simulated",
        },
      ],
      count: 1,
      total: 1,
      limit: 200,
      offset: 0,
      sort: "priority_score",
      order: "desc",
      engine_version: "phase5.1",
      detection_config_fingerprint: "a",
      priority_config_fingerprint: "b",
      data_source: "simulated",
    });
    vi.spyOn(api, "getPriority").mockResolvedValueOnce({
      asset_id: "PL-001",
      asset_type: "pipeline",
      zone_id: "ZN-01",
      asset_status: "operational",
      priority_score: 85,
      priority_category: "critical",
      contributing_detection_count: 1,
      contributing_detection_ids: ["DT-SN-FL-001-0200"],
      distinct_evidence_count: 1,
      evidence_summary: "1 detection",
      data_quality_summary: {
        usable_readings: 280,
        total_readings: 288,
        issues: 8,
        excluded_from_evidence: 8,
        by_issue: {},
      },
      recommended_action: "Schedule field inspection.",
      evidence_strength: "full",
      is_inspection_candidate: true,
      data_source: "simulated",
      sensor_ids: ["SN-FL-001"],
      scoring_factors: [{ name: "high_severity", points: 45, detail: "1 high severity detection" }],
      score_calculation: "Score = min(100, high_severity 45) = 85; category critical.",
      evidence_references: [],
      neighbour_context: [],
      limitations: [],
      thresholds: { categories: { critical_min: 75, high_min: 50, moderate_min: 25 }, min_usable_readings: 20 },
    });

    render(wrap(<PrioritiesPage />));

    await waitFor(() => {
      expect(screen.getByText("PL-001")).toBeInTheDocument();
    });
    await userEvent.click(screen.getByText("PL-001"));
    await waitFor(() => {
      expect(screen.getByText("Priority Detail — PL-001")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Create Inspection Task" })).toBeInTheDocument();
  });

  it("renders empty inspections state when no tasks exist", async () => {
    vi.spyOn(api, "listZones").mockResolvedValueOnce({ items: [], count: 0, data_source: "simulated" });
    vi.spyOn(api, "listPriorities").mockResolvedValueOnce({
      items: [],
      count: 0,
      total: 0,
      limit: 500,
      offset: 0,
      sort: "priority_score",
      order: "desc",
      engine_version: "phase5.1",
      detection_config_fingerprint: "a",
      priority_config_fingerprint: "b",
      data_source: "simulated",
    });
    vi.spyOn(api, "getInspectionSummary").mockResolvedValueOnce({
      total_tasks: 0,
      status_distribution: { open: 0, assigned: 0, in_progress: 0, completed: 0, cancelled: 0 },
      zone_distribution: {},
      priority_distribution: {},
      active_count: 0,
      completed_count: 0,
      cancelled_count: 0,
      scope_note: "Simulated inspections",
      data_source: "simulated",
    });
    vi.spyOn(api, "listInspections").mockResolvedValueOnce({
      items: [],
      count: 0,
      total: 0,
      limit: 200,
      offset: 0,
      sort: "created_at",
      order: "desc",
      data_source: "simulated",
    });

    render(wrap(<InspectionsPage />));

    await waitFor(() => {
      expect(screen.getByText("No inspection tasks yet")).toBeInTheDocument();
    });
  });

  it("creates an inspection task and handles backend validation error on transition", async () => {
    vi.spyOn(api, "listZones").mockResolvedValue({ items: [], count: 0, data_source: "simulated" });
    vi.spyOn(api, "listPriorities").mockResolvedValue({
      items: [
        {
          asset_id: "PL-001",
          asset_type: "pipeline",
          zone_id: "ZN-01",
          asset_status: "operational",
          priority_score: 85,
          priority_category: "critical",
          contributing_detection_count: 1,
          contributing_detection_ids: [],
          distinct_evidence_count: 1,
          evidence_summary: "",
          data_quality_summary: { usable_readings: 280, total_readings: 288, issues: 0, excluded_from_evidence: 0, by_issue: {} },
          recommended_action: "",
          evidence_strength: "full",
          is_inspection_candidate: true,
          data_source: "simulated",
        },
      ],
      count: 1,
      total: 1,
      limit: 500,
      offset: 0,
      sort: "priority_score",
      order: "desc",
      engine_version: "phase5.1",
      detection_config_fingerprint: "a",
      priority_config_fingerprint: "b",
      data_source: "simulated",
    });
    vi.spyOn(api, "getInspectionSummary").mockResolvedValue({
      total_tasks: 0,
      status_distribution: { open: 0, assigned: 0, in_progress: 0, completed: 0, cancelled: 0 },
      zone_distribution: {},
      priority_distribution: {},
      active_count: 0,
      completed_count: 0,
      cancelled_count: 0,
      scope_note: "Simulated inspections",
      data_source: "simulated",
    });
    vi.spyOn(api, "listInspections").mockResolvedValue({
      items: [],
      count: 0,
      total: 0,
      limit: 200,
      offset: 0,
      sort: "created_at",
      order: "desc",
      data_source: "simulated",
    });
    const createdTask = {
      inspection_id: "INS-0001",
      asset_id: "PL-001",
      asset_type: "pipeline" as const,
      zone_id: "ZN-01",
      related_detection_ids: [],
      priority_score: 85,
      priority_category: "critical" as const,
      priority_snapshot_at: "2026-11-29T00:00:00Z",
      title: "Inspect PL-001",
      description: "",
      recommended_action: "Field check",
      status: "open" as const,
      created_at: "2026-11-29T00:00:00Z",
      updated_at: "2026-11-29T00:00:00Z",
      assigned_to: null,
      notes: [],
      completed_at: null,
      origin: "priority" as const,
      data_source: "simulated" as const,
    };
    const createSpy = vi.spyOn(api, "createInspection").mockResolvedValueOnce(createdTask);
    vi.spyOn(api, "getInspection").mockResolvedValue(createdTask);
    vi.spyOn(api, "updateInspection").mockRejectedValueOnce(
      new ApiError(400, "bad_request", "Status 'assigned' requires assigned_to"),
    );

    render(wrap(<InspectionsPage />));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /New Inspection/i })).toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole("button", { name: /New Inspection/i }));
    await userEvent.click(screen.getByRole("button", { name: "Create Task" }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.getByText("Inspection INS-0001")).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Mark assigned" })).toBeInTheDocument();
    });

    await userEvent.click(screen.getByRole("button", { name: "Mark assigned" }));
    await waitFor(() => {
      expect(screen.getByText("Status 'assigned' requires assigned_to")).toBeInTheDocument();
    });
  });
});

describe("DetectionsPage, SensorsPage & AnalyticsPage", () => {
  afterEach(() => vi.restoreAllMocks());

  it("renders detections list, pagination info, and detail drawer", async () => {
    vi.spyOn(api, "listZones").mockResolvedValueOnce({ items: [], count: 0, data_source: "simulated" });
    vi.spyOn(api, "getDetectionSummary").mockResolvedValueOnce({
      total_detections: 1,
      by_severity: { high: 1, medium: 0, low: 0 },
      by_anomaly_type: {},
      by_method: {},
      needs_inspection: 1,
      persistent: 1,
      affected_zones: [],
      affected_sensors: [],
      data_quality: { total_issues: 0, excluded_from_evidence: 0, by_issue: {}, by_sensor: {} },
      scope_note: "Simulated detections",
      engine_version: "phase4.1",
      config_fingerprint: "abc",
      data_source: "simulated",
    });
    const det = {
      detection_id: "DT-SN-FL-001-0200",
      sensor_id: "SN-FL-001",
      asset_id: "PL-001",
      zone_id: "ZN-01",
      scope: "sensor" as const,
      timestamp: "2026-11-27T02:00:00Z",
      anomaly_type: "flow_surge" as const,
      severity: "high" as const,
      method: "rule" as const,
      score: 1.5,
      observed_value: 48,
      unit: "L/s",
      baseline: { type: "rolling_median" as const, value: 12, scale: 1.2, neighbours: 16, limit: 35 },
      explanation: "Flow surge observed.",
      data_quality: "good" as const,
      data_source: "simulated" as const,
      needs_inspection: true,
      persistent: true,
      run_length: 3,
      run_start: "2026-11-27T01:45:00Z",
      run_end: "2026-11-27T02:15:00Z",
    };
    vi.spyOn(api, "listDetections").mockResolvedValueOnce({
      items: [det],
      count: 1,
      total: 1,
      limit: 100,
      offset: 0,
      engine_version: "phase4.1",
      config_fingerprint: "abc",
      data_source: "simulated",
    });
    vi.spyOn(api, "getDetection").mockResolvedValueOnce(det);

    render(wrap(<DetectionsPage />));

    await waitFor(() => {
      expect(screen.getByText("DT-SN-FL-001-0200")).toBeInTheDocument();
    });
    expect(screen.getByText("Showing 1–1 of 1")).toBeInTheDocument();
    await userEvent.click(screen.getByText("DT-SN-FL-001-0200"));
    await waitFor(() => {
      expect(screen.getByText("Flow surge observed.")).toBeInTheDocument();
    });
  });

  it("renders sensors directory and latest zone readings", async () => {
    vi.spyOn(api, "listZones").mockResolvedValueOnce({ items: [], count: 0, data_source: "simulated" });
    vi.spyOn(api, "listSensors").mockResolvedValueOnce({
      items: [
        {
          sensor_id: "SN-PR-001",
          sensor_type: "pressure",
          asset_id: "ND-001",
          asset_type: "node",
          zone_id: "ZN-01",
          unit: "kPa",
          status: "operational",
          installation: { installed_on: "2022-01-01", model: "PT-100", calibration_due: "2027-01-01" },
          metadata: { data_source: "simulated", notes: null },
        },
      ],
      count: 1,
      data_source: "simulated",
    });
    vi.spyOn(api, "getSensor").mockResolvedValueOnce({
      sensor_id: "SN-PR-001",
      sensor_type: "pressure",
      asset_id: "ND-001",
      asset_type: "node",
      zone_id: "ZN-01",
      unit: "kPa",
      status: "operational",
      installation: { installed_on: "2022-01-01", model: "PT-100", calibration_due: "2027-01-01" },
      metadata: { data_source: "simulated", notes: null },
    });
    vi.spyOn(api, "getSensorReadings").mockResolvedValueOnce({
      items: [
        {
          reading_id: "RD-1",
          sensor_id: "SN-PR-001",
          asset_id: "ND-001",
          zone_id: "ZN-01",
          timestamp: "2026-11-25T00:00:00Z",
          value: 420.5,
          unit: "kPa",
          quality: "good",
          data_source: "simulated",
        },
      ],
      count: 1,
      total: 1,
      limit: 120,
      offset: 0,
      data_source: "simulated",
    });
    vi.spyOn(api, "getLatestZoneReadings").mockResolvedValueOnce({
      zone_id: "ZN-01",
      sensor_type: null,
      as_of: "2026-11-25T00:00:00Z",
      items: [],
      count: 0,
      data_source: "simulated",
    });

    render(wrap(<SensorsPage />));

    await waitFor(() => {
      expect(screen.getByText("PT-100")).toBeInTheDocument();
    });
    expect(screen.getByText("420.5 kPa")).toBeInTheDocument();
  });

  it("renders analytics limitations and fingerprints", async () => {
    vi.spyOn(api, "getAnalyticsOverview").mockResolvedValueOnce({
      assets: { nodes: 12, pipelines: 17, total: 29 },
      zones: { total: 3 },
      sensors: { total: 18, by_type: {}, by_status: {} },
      readings: { total: 5184, by_quality: { good: 5000, suspect: 50, bad: 5, missing: 129 }, usable_share: 0.9645 },
      anomalies: { total: 10, by_type: {}, by_severity: {}, by_method: {}, data_quality_issues: 184 },
      priorities: { total_assets: 29, by_category: {} },
      inspections: { total: 0, by_status: {} },
      engine: { detection_config_fingerprint: "fp-det", priority_config_fingerprint: "fp-pri" },
      generated_from: "simulated",
      note: "Simulated",
      data_source: "simulated",
    });
    vi.spyOn(api, "getAnalyticsZones").mockResolvedValueOnce({
      items: [],
      count: 0,
      generated_from: "simulated",
      note: "Simulated",
      data_source: "simulated",
    });
    vi.spyOn(api, "getAnalyticsTrends").mockResolvedValueOnce({
      bucket: "day",
      range: { start: null, end: null },
      filters: { zone_id: null, sensor_id: null },
      anomaly_trend: [],
      reading_quality_trend: [],
      inspection_completion_trend: { series: [], total_completed_in_range: 0, note: "Empty" },
      generated_from: "simulated",
      note: "Simulated",
      data_source: "simulated",
    });
    vi.spyOn(api, "getAnalyticsInsights").mockResolvedValueOnce({
      count: 0,
      items: [],
      limitations: ["Simulated dataset: all insights describe fictional data."],
      thresholds: { zone_detection_share: 0.5, missing_share: 0.02, suspect_share: 0.01 },
      generated_from: "simulated",
      data_source: "simulated",
    });

    render(wrap(<AnalyticsPage />));

    await waitFor(() => {
      expect(screen.getByText("Operational Analytics")).toBeInTheDocument();
    });
    expect(screen.getByText("fp-det")).toBeInTheDocument();
    expect(screen.getByText("Simulated dataset: all insights describe fictional data.")).toBeInTheDocument();
  });

  it("paginates detections and resets offset when a filter changes", async () => {
    vi.spyOn(api, "listZones").mockResolvedValue({ items: [], count: 0, data_source: "simulated" });
    vi.spyOn(api, "getDetectionSummary").mockResolvedValue({
      total_detections: 150,
      by_severity: { high: 150 },
      by_anomaly_type: {},
      by_method: {},
      needs_inspection: 150,
      persistent: 0,
      affected_zones: [],
      affected_sensors: [],
      data_quality: { total_issues: 0, excluded_from_evidence: 0, by_issue: {}, by_sensor: {} },
      scope_note: "Simulated",
      engine_version: "phase4.1",
      config_fingerprint: "abc",
      data_source: "simulated",
    });
    const makeDet = (id: string) => ({
      detection_id: id,
      sensor_id: "SN-FL-001",
      asset_id: "PL-001",
      zone_id: "ZN-01",
      scope: "sensor" as const,
      timestamp: "2026-11-27T02:00:00Z",
      anomaly_type: "flow_surge" as const,
      severity: "high" as const,
      method: "rule" as const,
      score: 1.5,
      observed_value: 48,
      unit: "L/s",
      baseline: { type: "rolling_median" as const, value: 12, scale: 1.2, neighbours: 16, limit: 35 },
      explanation: "Flow surge",
      data_quality: "good" as const,
      data_source: "simulated" as const,
      needs_inspection: true,
      persistent: false,
      run_length: 1,
      run_start: null,
      run_end: null,
    });
    const listSpy = vi.spyOn(api, "listDetections").mockImplementation(async (params) => {
      const offset = params?.offset ?? 0;
      return {
        items: [makeDet(offset === 0 ? "DT-SN-FL-001-0001" : "DT-SN-FL-001-0101")],
        count: 1,
        total: 150,
        limit: 100,
        offset,
        engine_version: "phase4.1",
        config_fingerprint: "abc",
        data_source: "simulated",
      };
    });

    render(wrap(<DetectionsPage />));

    await waitFor(() => {
      expect(screen.getByText("DT-SN-FL-001-0001")).toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => {
      expect(listSpy).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 100 }));
    });
    await userEvent.click(screen.getByRole("button", { name: "Previous" }));
    await waitFor(() => {
      expect(listSpy).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 0 }));
    });
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => {
      expect(listSpy).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 100 }));
    });
    await userEvent.selectOptions(screen.getByLabelText("Filter detections by severity"), "high");
    await waitFor(() => {
      expect(listSpy).toHaveBeenLastCalledWith(expect.objectContaining({ severity: "high", offset: 0 }));
    });
  });

  it("supports unassigning and adding notes to an inspection, and syncs default create asset", async () => {
    vi.spyOn(api, "listZones").mockRejectedValueOnce(new ApiError(500, "zones_err", "Zones unavailable"));
    vi.spyOn(api, "listPriorities").mockResolvedValue({
      items: [
        {
          asset_id: "ND-005",
          asset_type: "node",
          zone_id: "ZN-02",
          asset_status: "operational",
          priority_score: 70,
          priority_category: "high",
          contributing_detection_count: 1,
          contributing_detection_ids: [],
          distinct_evidence_count: 1,
          evidence_summary: "",
          data_quality_summary: { usable_readings: 280, total_readings: 288, issues: 0, excluded_from_evidence: 0, by_issue: {} },
          recommended_action: "",
          evidence_strength: "full",
          is_inspection_candidate: true,
          data_source: "simulated",
        },
      ],
      count: 1,
      total: 1,
      limit: 500,
      offset: 0,
      sort: "priority_score",
      order: "desc",
      engine_version: "phase5.1",
      detection_config_fingerprint: "a",
      priority_config_fingerprint: "b",
      data_source: "simulated",
    });
    vi.spyOn(api, "getInspectionSummary").mockResolvedValue({
      total_tasks: 1,
      status_distribution: { open: 0, assigned: 1, in_progress: 0, completed: 0, cancelled: 0 },
      zone_distribution: { "ZN-02": 1 },
      priority_distribution: { high: 1 },
      active_count: 1,
      completed_count: 0,
      cancelled_count: 0,
      scope_note: "Simulated",
      data_source: "simulated",
    });
    const assignedTask = {
      inspection_id: "INS-0002",
      asset_id: "ND-005",
      asset_type: "node" as const,
      zone_id: "ZN-02",
      related_detection_ids: [],
      priority_score: 70,
      priority_category: "high" as const,
      priority_snapshot_at: "2026-11-29T00:00:00Z",
      title: "Inspect ND-005",
      description: "",
      recommended_action: "Check valve",
      status: "assigned" as const,
      created_at: "2026-11-29T00:00:00Z",
      updated_at: "2026-11-29T00:00:00Z",
      assigned_to: "crew-north",
      notes: [],
      completed_at: null,
      origin: "priority" as const,
      data_source: "simulated" as const,
    };
    vi.spyOn(api, "listInspections").mockResolvedValue({
      items: [assignedTask],
      count: 1,
      total: 1,
      limit: 200,
      offset: 0,
      sort: "created_at",
      order: "desc",
      data_source: "simulated",
    });
    vi.spyOn(api, "getInspection").mockResolvedValue(assignedTask);
    const updateSpy = vi.spyOn(api, "updateInspection").mockResolvedValue(assignedTask);

    render(wrap(<InspectionsPage />));

    await waitFor(() => {
      expect(screen.getByText("INS-0002")).toBeInTheDocument();
    });
    // Zone-filter error banner is surfaced
    expect(screen.getByText("Zones unavailable")).toBeInTheDocument();

    // Create form syncs default asset to ND-005 (first returned asset)
    await userEvent.click(screen.getByRole("button", { name: /New Inspection/i }));
    const assetSelect = screen.getByLabelText("Asset") as HTMLSelectElement;
    expect(assetSelect.value).toBe("ND-005");

    // Open drawer and test Unassign + Save Note
    await userEvent.click(screen.getByText("INS-0002"));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Unassign" })).toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole("button", { name: "Unassign" }));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith("INS-0002", { unassign: true });
    });

    await userEvent.type(screen.getByPlaceholderText("Operational note..."), "Valve checked");
    await userEvent.click(screen.getByRole("button", { name: "Save Note" }));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith("INS-0002", { notes: "Valve checked" });
    });
  });

  it("updates analytics trends when zone filter changes", async () => {
    vi.spyOn(api, "getAnalyticsOverview").mockResolvedValue({
      assets: { nodes: 12, pipelines: 17, total: 29 },
      zones: { total: 1 },
      sensors: { total: 6, by_type: {}, by_status: {} },
      readings: { total: 100, by_quality: { good: 100, suspect: 0, bad: 0, missing: 0 }, usable_share: 1 },
      anomalies: { total: 2, by_type: {}, by_severity: {}, by_method: {}, data_quality_issues: 0 },
      priorities: { total_assets: 29, by_category: {} },
      inspections: { total: 0, by_status: {} },
      engine: { detection_config_fingerprint: "fp-det", priority_config_fingerprint: "fp-pri" },
      generated_from: "simulated",
      note: "Simulated",
      data_source: "simulated",
    });
    vi.spyOn(api, "getAnalyticsZones").mockResolvedValue({
      items: [
        {
          zone_id: "ZN-01",
          assets: { nodes: 4, pipelines: 6, total: 10 },
          sensors: { total: 6, by_type: {}, by_status: {}, assets_with_sensor: 6, coverage_share: 0.6 },
          readings: { total: 100, by_quality: { good: 100, suspect: 0, bad: 0, missing: 0 }, usable_share: 1 },
          anomalies: { total: 2, by_type: {}, by_severity: {}, data_quality_issues: 0 },
          priorities: { total_assets: 10, by_category: {}, inspection_candidates: 1 },
          inspections: { total: 0, by_status: {} },
        },
      ],
      count: 1,
      generated_from: "simulated",
      note: "Simulated",
      data_source: "simulated",
    });
    const trendsSpy = vi.spyOn(api, "getAnalyticsTrends").mockResolvedValue({
      bucket: "day",
      range: { start: null, end: null },
      filters: { zone_id: null, sensor_id: null },
      anomaly_trend: [],
      reading_quality_trend: [],
      inspection_completion_trend: { series: [], total_completed_in_range: 0, note: "Empty" },
      generated_from: "simulated",
      note: "Simulated",
      data_source: "simulated",
    });
    vi.spyOn(api, "getAnalyticsInsights").mockResolvedValue({
      count: 0,
      items: [],
      limitations: [],
      thresholds: { zone_detection_share: 0.5, missing_share: 0.02, suspect_share: 0.01 },
      generated_from: "simulated",
      data_source: "simulated",
    });

    render(wrap(<AnalyticsPage />));

    await waitFor(() => {
      expect(screen.getByText("Operational Analytics")).toBeInTheDocument();
    });
    await userEvent.selectOptions(screen.getByRole("combobox"), "ZN-01");
    await waitFor(() => {
      expect(trendsSpy).toHaveBeenLastCalledWith({ zone_id: "ZN-01" });
    });
  });
});

describe("Phase 12 Frontend Auth & Role-Aware UI", () => {
  afterEach(() => {
    window.sessionStorage.clear();
    setAuthToken(null);
    vi.restoreAllMocks();
  });

  it("redirects unauthenticated users to /login and handles login success and failure", async () => {
    const loginSpy = vi
      .spyOn(api, "login")
      .mockRejectedValueOnce(new ApiError(401, "unauthorized", "Invalid credentials"))
      .mockResolvedValueOnce({
        access_token: "fresh-token",
        token_type: "bearer",
        expires_at: "2026-11-29T08:00:00Z",
        user: {
          id: "USR-1",
          username: "op_alice",
          email: "alice@aquatrace.local",
          role: "operator",
          is_active: true,
          created_at: "2026-11-29T00:00:00Z",
        },
      });
    vi.spyOn(api, "health").mockResolvedValue({ status: "ok", service: "phased-api", version: "0.1.0" });
    vi.spyOn(api, "listZones").mockResolvedValue({ items: [], count: 0, data_source: "simulated" });
    vi.spyOn(api, "getPrioritySummary").mockResolvedValue({
      total_prioritized_assets: 0,
      category_distribution: {},
      zone_distribution: {},
      type_distribution: {},
      inspection_candidates: { count: 0, asset_ids: [] },
      insufficient_evidence: { count: 0, asset_ids: [] },
      top_priorities: [],
      scope_note: "Simulated",
      engine_version: "phase5.1",
      detection_config_fingerprint: "a",
      priority_config_fingerprint: "b",
      data_source: "simulated",
    });
    vi.spyOn(api, "listPriorities").mockResolvedValue({
      items: [],
      count: 0,
      total: 0,
      limit: 200,
      offset: 0,
      sort: "priority_score",
      order: "desc",
      engine_version: "phase5.1",
      detection_config_fingerprint: "a",
      priority_config_fingerprint: "b",
      data_source: "simulated",
    });

    render(wrap(<AppRoutes />, { role: null, initialEntries: ["/priorities"] }));

    await waitFor(() => {
      expect(screen.getByText("AquaTrace Sign In")).toBeInTheDocument();
    });

    await userEvent.type(screen.getByLabelText("Username or Email"), "op_alice");
    await userEvent.type(screen.getByLabelText("Password"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(screen.getByText("Invalid credentials")).toBeInTheDocument();
    });

    await userEvent.clear(screen.getByLabelText("Password"));
    await userEvent.type(screen.getByLabelText("Password"), "CorrectPassword1!");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(loginSpy).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(screen.getByText("Asset Priority Triage")).toBeInTheDocument();
    });
    expect(screen.getByText("op_alice")).toBeInTheDocument();

    // Sign out revokes session and returns to /login
    const logoutSpy = vi.spyOn(api, "logout").mockResolvedValueOnce({ revoked: true, message: "Session revoked" });
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => {
      expect(logoutSpy).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.getByText("AquaTrace Sign In")).toBeInTheDocument();
    });
  });

  it("hides mutation controls for viewer role on PrioritiesPage and InspectionsPage", async () => {
    vi.spyOn(api, "listZones").mockResolvedValue({ items: [], count: 0, data_source: "simulated" });
    vi.spyOn(api, "getPrioritySummary").mockResolvedValue({
      total_prioritized_assets: 1,
      category_distribution: { critical: 1 },
      zone_distribution: { "ZN-01": 1 },
      type_distribution: { pipeline: 1 },
      inspection_candidates: { count: 1, asset_ids: ["PL-001"] },
      insufficient_evidence: { count: 0, asset_ids: [] },
      top_priorities: [],
      scope_note: "Simulated",
      engine_version: "phase5.1",
      detection_config_fingerprint: "a",
      priority_config_fingerprint: "b",
      data_source: "simulated",
    });
    vi.spyOn(api, "listPriorities").mockResolvedValue({
      items: [
        {
          asset_id: "PL-001",
          asset_type: "pipeline",
          zone_id: "ZN-01",
          asset_status: "operational",
          priority_score: 85,
          priority_category: "critical",
          contributing_detection_count: 1,
          contributing_detection_ids: [],
          distinct_evidence_count: 1,
          evidence_summary: "1 det",
          data_quality_summary: { usable_readings: 280, total_readings: 288, issues: 0, excluded_from_evidence: 0, by_issue: {} },
          recommended_action: "Inspect",
          evidence_strength: "full",
          is_inspection_candidate: true,
          data_source: "simulated",
        },
      ],
      count: 1,
      total: 1,
      limit: 200,
      offset: 0,
      sort: "priority_score",
      order: "desc",
      engine_version: "phase5.1",
      detection_config_fingerprint: "a",
      priority_config_fingerprint: "b",
      data_source: "simulated",
    });
    vi.spyOn(api, "getPriority").mockResolvedValue({
      asset_id: "PL-001",
      asset_type: "pipeline",
      zone_id: "ZN-01",
      asset_status: "operational",
      priority_score: 85,
      priority_category: "critical",
      contributing_detection_count: 1,
      contributing_detection_ids: [],
      distinct_evidence_count: 1,
      evidence_summary: "1 det",
      data_quality_summary: { usable_readings: 280, total_readings: 288, issues: 0, excluded_from_evidence: 0, by_issue: {} },
      recommended_action: "Inspect",
      evidence_strength: "full",
      is_inspection_candidate: true,
      data_source: "simulated",
      sensor_ids: ["SN-FL-001"],
      scoring_factors: [],
      score_calculation: "Score = 85",
      evidence_references: [],
      neighbour_context: [],
      limitations: [],
      thresholds: { categories: { critical_min: 75 }, min_usable_readings: 20 },
    });

    const { unmount } = render(wrap(<PrioritiesPage />, { role: "viewer" }));
    await waitFor(() => {
      expect(screen.getByText("PL-001")).toBeInTheDocument();
    });
    await userEvent.click(screen.getByText("PL-001"));
    await waitFor(() => {
      expect(screen.getByText("Priority Detail — PL-001")).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: "Create Inspection Task" })).not.toBeInTheDocument();
    expect(screen.getByText(/Viewer role: read-only access/i)).toBeInTheDocument();
    unmount();

    vi.spyOn(api, "getInspectionSummary").mockResolvedValue({
      total_tasks: 0,
      status_distribution: {},
      zone_distribution: {},
      priority_distribution: {},
      active_count: 0,
      completed_count: 0,
      cancelled_count: 0,
      scope_note: "Simulated",
      data_source: "simulated",
    });
    vi.spyOn(api, "listInspections").mockResolvedValue({
      items: [],
      count: 0,
      total: 0,
      limit: 200,
      offset: 0,
      sort: "created_at",
      order: "desc",
      data_source: "simulated",
    });

    render(wrap(<InspectionsPage />, { role: "viewer" }));
    await waitFor(() => {
      expect(screen.getByText("Read-only (viewer)")).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /New Inspection/i })).not.toBeInTheDocument();
  });
});

describe("Phase 13 Alerts Page", () => {
  it("renders alerts summary and list for viewer (read-only)", async () => {
    vi.spyOn(api, "getAlertSummary").mockResolvedValue({
      total: 5,
      by_status: { open: 3, acknowledged: 1, resolved: 1 },
      by_severity: { high: 2, medium: 3 },
      open_count: 3,
      acknowledged_count: 1,
      escalated_count: 0,
      resolved_count: 1,
      dismissed_count: 0,
      high_severity_open: 2,
      scope_note: "Simulated alerts.",
      data_source: "simulated",
    });
    vi.spyOn(api, "listAlerts").mockResolvedValue({
      items: [
        {
          alert_id: "ALT-aabbccdd11223344",
          detection_id: "DT-SN-PR-001-0001",
          asset_id: "ND-001",
          asset_type: "node",
          zone_id: "ZN-01",
          sensor_id: "SN-PR-001",
          anomaly_type: "pressure_low",
          severity: "high",
          status: "open",
          title: "[HIGH] Low Pressure Anomaly — ND-001",
          summary: "Low pressure detected on ND-001.",
          observed_value: 1.2,
          unit: "bar",
          detected_at: "2026-01-01T12:00:00Z",
          created_at: "2026-01-01T12:00:00Z",
          updated_at: "2026-01-01T12:00:00Z",
          acknowledged_by: null,
          acknowledged_at: null,
          resolved_by: null,
          resolved_at: null,
          notes: null,
          related_inspection_id: null,
          data_source: "simulated",
        },
      ],
      count: 1,
      total: 5,
      limit: 100,
      offset: 0,
      data_source: "simulated",
    });

    const { AlertsPage } = await import("../pages/AlertsPage");
    render(wrap(<AlertsPage />, { role: "viewer" }));

    await waitFor(() => {
      expect(screen.getByText("Alert Monitoring")).toBeInTheDocument();
    });
    expect(screen.getByText("[HIGH] Low Pressure Anomaly — ND-001")).toBeInTheDocument();
    // Viewer badge shown
    expect(screen.getByText(/Viewer.*read-only/i)).toBeInTheDocument();
  });
});
