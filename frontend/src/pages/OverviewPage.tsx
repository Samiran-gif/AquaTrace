import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Info, ShieldAlert } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api/client";
import { EmptyState, ErrorState, KpiCard, LoadingState } from "../components/ui/States";

export function OverviewPage() {
  const overviewQ = useQuery({ queryKey: ["analytics", "overview"], queryFn: api.getAnalyticsOverview });
  const zonesQ = useQuery({ queryKey: ["analytics", "zones"], queryFn: api.getAnalyticsZones });
  const trendsQ = useQuery({ queryKey: ["analytics", "trends"], queryFn: () => api.getAnalyticsTrends() });
  const insightsQ = useQuery({ queryKey: ["analytics", "insights"], queryFn: api.getAnalyticsInsights });

  if (overviewQ.isLoading || zonesQ.isLoading || trendsQ.isLoading || insightsQ.isLoading) {
    return <LoadingState label="Loading network overview..." />;
  }
  if (overviewQ.isError) return <ErrorState error={overviewQ.error} onRetry={overviewQ.refetch} />;
  if (zonesQ.isError) return <ErrorState error={zonesQ.error} onRetry={zonesQ.refetch} />;
  if (trendsQ.isError) return <ErrorState error={trendsQ.error} onRetry={trendsQ.refetch} />;
  if (insightsQ.isError) return <ErrorState error={insightsQ.error} onRetry={insightsQ.refetch} />;

  const ov = overviewQ.data;
  const zones = zonesQ.data?.items ?? [];
  const trends = trendsQ.data;
  const insights = insightsQ.data?.items ?? [];

  if (!ov) return <EmptyState title="No overview data available" />;

  const usablePct =
    ov.readings.usable_share !== null ? `${(ov.readings.usable_share * 100).toFixed(1)}%` : "—";
  const activeInspections =
    (ov.inspections.by_status.open ?? 0) +
    (ov.inspections.by_status.assigned ?? 0) +
    (ov.inspections.by_status.in_progress ?? 0);
  const candidates =
    (ov.priorities.by_category.critical ?? 0) + (ov.priorities.by_category.high ?? 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Network Overview</h2>
          <p className="text-xs text-slate-500">{ov.note}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/map"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Open Network Map <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <Link
            to="/priorities"
            className="inline-flex items-center gap-1.5 rounded-md bg-sky-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-800"
          >
            Triage Priorities <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard
          label="Network Assets"
          value={ov.assets.total}
          subtext={`${ov.zones.total} zones · ${ov.assets.nodes} nodes · ${ov.assets.pipelines} pipelines`}
          accent="sky"
        />
        <KpiCard
          label="Sensors"
          value={ov.sensors.total}
          subtext={`${ov.sensors.by_status.operational ?? 0} operational · ${ov.sensors.by_type.pressure ?? 0} pressure / ${ov.sensors.by_type.flow ?? 0} flow`}
          accent="emerald"
        />
        <KpiCard
          label="Readings Usable"
          value={usablePct}
          subtext={`${ov.readings.total.toLocaleString()} total · ${ov.anomalies.data_quality_issues} quality issues`}
          accent="slate"
        />
        <KpiCard
          label="Detections"
          value={ov.anomalies.total}
          subtext={`${ov.anomalies.by_severity.high ?? 0} high · ${ov.anomalies.by_severity.medium ?? 0} medium · ${ov.anomalies.by_severity.low ?? 0} low`}
          accent="amber"
        />
        <KpiCard
          label="Triage & Tasks"
          value={candidates}
          subtext={`critical/high candidates · ${activeInspections} active inspections`}
          accent="red"
        />
      </div>

      {/* Zone Comparison + Daily Anomaly Trend */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800">Zone Summary</h3>
            <Link to="/analytics" className="text-xs font-medium text-sky-700 hover:underline">
              Full Analytics
            </Link>
          </div>
          {zones.length === 0 ? (
            <EmptyState title="No zones returned" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Zone</th>
                    <th className="py-2 pr-3 font-medium">Assets</th>
                    <th className="py-2 pr-3 font-medium">Coverage</th>
                    <th className="py-2 pr-3 font-medium">Detections</th>
                    <th className="py-2 font-medium">Candidates</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {zones.map((z) => (
                    <tr key={z.zone_id} className="hover:bg-slate-50">
                      <td className="py-2 pr-3 font-mono font-semibold text-slate-800">{z.zone_id}</td>
                      <td className="py-2 pr-3 tabular-nums">{z.assets.total}</td>
                      <td className="py-2 pr-3 tabular-nums">
                        {z.sensors.coverage_share !== null
                          ? `${(z.sensors.coverage_share * 100).toFixed(0)}%`
                          : "—"}
                      </td>
                      <td className="py-2 pr-3 tabular-nums">{z.anomalies.total}</td>
                      <td className="py-2 tabular-nums">{z.priorities.inspection_candidates}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800">Daily Anomaly Trend (UTC)</h3>
            <Link to="/detections" className="text-xs font-medium text-sky-700 hover:underline">
              View Detections
            </Link>
          </div>
          {!trends || trends.anomaly_trend.length === 0 ? (
            <EmptyState title="No anomaly trend points" />
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trends.anomaly_trend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: "#475569" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#475569" }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="total" name="Detections" fill="#0369a1" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Rule-based insights */}
      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-800">
            Rule-Based Operational Insights ({insights.length})
          </h3>
          <Link to="/inspections" className="text-xs font-medium text-sky-700 hover:underline">
            Inspection Queue
          </Link>
        </div>
        {insights.length === 0 ? (
          <EmptyState title="No insights triggered" />
        ) : (
          <ul className="divide-y divide-slate-100">
            {insights.map((ins, idx) => (
              <li key={`${ins.rule}-${ins.subject ?? idx}`} className="flex items-start gap-3 py-2.5 text-xs">
                {ins.level === "warning" ? (
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                ) : (
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold text-slate-700">
                      {ins.rule}
                    </span>
                    {ins.subject && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                        {ins.subject}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-slate-600">{ins.text}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
