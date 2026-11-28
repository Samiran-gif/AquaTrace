import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api/client";
import { EmptyState, ErrorState, KpiCard, LoadingState } from "../components/ui/States";

export function AnalyticsPage() {
  const [zoneId, setZoneId] = useState<string>("");

  const overviewQ = useQuery({ queryKey: ["analytics", "overview"], queryFn: api.getAnalyticsOverview });
  const zonesQ = useQuery({ queryKey: ["analytics", "zones"], queryFn: api.getAnalyticsZones });
  const trendsQ = useQuery({
    queryKey: ["analytics", "trends", zoneId],
    queryFn: () => api.getAnalyticsTrends({ zone_id: zoneId || undefined }),
  });
  const insightsQ = useQuery({ queryKey: ["analytics", "insights"], queryFn: api.getAnalyticsInsights });

  if (overviewQ.isLoading || zonesQ.isLoading || trendsQ.isLoading || insightsQ.isLoading) {
    return <LoadingState label="Loading operational analytics..." />;
  }
  if (overviewQ.isError) return <ErrorState error={overviewQ.error} onRetry={overviewQ.refetch} />;
  if (zonesQ.isError) return <ErrorState error={zonesQ.error} onRetry={zonesQ.refetch} />;
  if (trendsQ.isError) return <ErrorState error={trendsQ.error} onRetry={trendsQ.refetch} />;
  if (insightsQ.isError) return <ErrorState error={insightsQ.error} onRetry={insightsQ.refetch} />;

  const ov = overviewQ.data;
  const zones = zonesQ.data?.items ?? [];
  const trends = trendsQ.data;
  const insights = insightsQ.data;

  if (!ov || !trends || !insights) return <EmptyState title="No analytics available" />;

  const zoneChartData = zones.map((z) => ({
    zone_id: z.zone_id,
    detections: z.anomalies.total,
    quality_issues: z.anomalies.data_quality_issues,
    candidates: z.priorities.inspection_candidates,
  }));

  const qualityTrendData = trends.reading_quality_trend.map((p) => ({
    period: p.period,
    good: p.by_quality.good ?? 0,
    suspect: p.by_quality.suspect ?? 0,
    bad: p.by_quality.bad ?? 0,
    missing: p.by_quality.missing ?? 0,
    usable_pct: p.usable_share !== null ? Number((p.usable_share * 100).toFixed(2)) : 0,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Operational Analytics</h2>
          <p className="text-xs text-slate-500">
            Fingerprints: detection <span className="font-mono">{ov.engine.detection_config_fingerprint}</span> ·
            priority <span className="font-mono">{ov.engine.priority_config_fingerprint}</span>
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-600">
          <span>Trend Zone Filter:</span>
          <select
            value={zoneId}
            onChange={(e) => setZoneId(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
          >
            <option value="">All zones</option>
            {zones.map((z) => (
              <option key={z.zone_id} value={z.zone_id}>
                {z.zone_id}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Total Readings" value={ov.readings.total.toLocaleString()} accent="sky" />
        <KpiCard
          label="Usable Share"
          value={ov.readings.usable_share !== null ? `${(ov.readings.usable_share * 100).toFixed(2)}%` : "—"}
          accent="emerald"
        />
        <KpiCard label="Total Detections" value={ov.anomalies.total} accent="amber" />
        <KpiCard
          label="Completed Tasks (Trend)"
          value={trends.inspection_completion_trend.total_completed_in_range}
          subtext={trends.inspection_completion_trend.note}
          accent="slate"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-800">Zone Comparison</h3>
          {zoneChartData.length === 0 ? (
            <EmptyState title="No zone comparison data" />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={zoneChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="zone_id" tick={{ fontSize: 11, fill: "#475569" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#475569" }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="detections" name="Detections" fill="#0369a1" />
                  <Bar dataKey="quality_issues" name="Quality Issues" fill="#d97706" />
                  <Bar dataKey="candidates" name="Priority Candidates" fill="#dc2626" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-800">Reading Quality Trend (% Usable)</h3>
          {qualityTrendData.length === 0 ? (
            <EmptyState title="No reading quality trend data" />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={qualityTrendData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: "#475569" }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#475569" }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line
                    type="monotone"
                    dataKey="usable_pct"
                    name="Usable Readings (%)"
                    stroke="#0f766e"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Limitations & Thresholds */}
      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="mb-2 text-sm font-semibold text-slate-800">Analytics Limitations & Thresholds</h3>
        <p className="mb-2 text-xs text-slate-600">
          Thresholds: zone detection share {(insights.thresholds.zone_detection_share * 100).toFixed(0)}% ·
          missing share {(insights.thresholds.missing_share * 100).toFixed(0)}% ·
          suspect share {(insights.thresholds.suspect_share * 100).toFixed(0)}%
        </p>
        <ul className="list-disc space-y-1 pl-5 text-xs text-slate-600">
          {insights.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
