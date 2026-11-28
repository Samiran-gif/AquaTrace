import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../api/client";
import {
  DetailDrawer,
  EmptyState,
  ErrorState,
  KpiCard,
  LoadingState,
  QualityBadge,
  SeverityBadge,
  formatUtc,
} from "../components/ui/States";

export function DetectionsPage() {
  const [zoneFilter, setZoneFilter] = useState("");
  const [severityFilter, setSeverityFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [methodFilter, setMethodFilter] = useState("");
  const [offset, setOffset] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const limit = 100;

  const zonesQ = useQuery({ queryKey: ["zones"], queryFn: () => api.listZones() });
  const summaryQ = useQuery({
    queryKey: ["detections", "summary", zoneFilter],
    queryFn: () => api.getDetectionSummary({ zone_id: zoneFilter || undefined }),
  });
  const listQ = useQuery({
    queryKey: ["detections", "list", zoneFilter, severityFilter, typeFilter, methodFilter, offset],
    queryFn: () =>
      api.listDetections({
        zone_id: zoneFilter || undefined,
        severity: severityFilter || undefined,
        anomaly_type: typeFilter || undefined,
        detection_method: methodFilter || undefined,
        limit,
        offset,
      }),
  });
  const detailQ = useQuery({
    queryKey: ["detection", selectedId],
    queryFn: () => api.getDetection(selectedId!),
    enabled: Boolean(selectedId),
  });

  if (summaryQ.isLoading || listQ.isLoading || zonesQ.isLoading) {
    return <LoadingState label="Loading anomaly detections..." />;
  }
  if (summaryQ.isError) return <ErrorState error={summaryQ.error} onRetry={summaryQ.refetch} />;
  if (listQ.isError) return <ErrorState error={listQ.error} onRetry={listQ.refetch} />;

  const summary = summaryQ.data;
  const items = listQ.data?.items ?? [];

  const sevData = summary
    ? Object.entries(summary.by_severity).map(([severity, count]) => ({ severity, count }))
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Anomaly Detections</h2>
          <p className="text-xs text-slate-500">
            {summary?.scope_note ?? "Sensor-level observations on simulated readings."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="Filter detections by zone"
            value={zoneFilter}
            onChange={(e) => {
              setZoneFilter(e.target.value);
              setOffset(0);
            }}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
          >
            <option value="">All zones</option>
            {(zonesQ.data?.items ?? []).map((z) => (
              <option key={z.id} value={z.id}>
                {z.id}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter detections by severity"
            value={severityFilter}
            onChange={(e) => {
              setSeverityFilter(e.target.value);
              setOffset(0);
            }}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
          >
            <option value="">All severities</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <select
            aria-label="Filter detections by type"
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setOffset(0);
            }}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
          >
            <option value="">All anomaly types</option>
            <option value="pressure_low">pressure_low</option>
            <option value="pressure_high">pressure_high</option>
            <option value="flow_surge">flow_surge</option>
            <option value="flow_deviation">flow_deviation</option>
            <option value="zero_flow">zero_flow</option>
            <option value="statistical_outlier">statistical_outlier</option>
          </select>

          <select
            aria-label="Filter detections by method"
            value={methodFilter}
            onChange={(e) => {
              setMethodFilter(e.target.value);
              setOffset(0);
            }}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
          >
            <option value="">All methods</option>
            <option value="rule">Rule</option>
            <option value="robust_z">Robust Z</option>
          </select>
        </div>
      </div>

      {zonesQ.isError && <ErrorState error={zonesQ.error} onRetry={zonesQ.refetch} />}

      {summary && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-7 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <KpiCard label="Total" value={summary.total_detections} accent="sky" />
            <KpiCard label="High Severity" value={summary.by_severity.high ?? 0} accent="red" />
            <KpiCard label="Persistent" value={summary.persistent} accent="amber" />
            <KpiCard
              label="Quality Excluded"
              value={summary.data_quality.excluded_from_evidence}
              accent="slate"
            />
          </div>
          <div className="lg:col-span-5 rounded-lg border border-slate-200 bg-white p-3">
            <p className="mb-1 text-xs font-semibold text-slate-700">Severity Distribution</p>
            <div className="h-28 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={sevData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="severity" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#0369a1" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <EmptyState title="No detections match the active filters" />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-2.5 font-medium">Detection ID</th>
                <th className="px-4 py-2.5 font-medium">Sensor / Asset</th>
                <th className="px-4 py-2.5 font-medium">Zone</th>
                <th className="px-4 py-2.5 font-medium">Type</th>
                <th className="px-4 py-2.5 font-medium">Severity</th>
                <th className="px-4 py-2.5 font-medium">Method</th>
                <th className="px-4 py-2.5 font-medium">Observed</th>
                <th className="px-4 py-2.5 font-medium">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((d) => (
                <tr
                  key={d.detection_id}
                  tabIndex={0}
                  onClick={() => setSelectedId(d.detection_id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedId(d.detection_id);
                    }
                  }}
                  className="cursor-pointer hover:bg-slate-50 focus:bg-sky-50 focus:outline-none"
                >
                  <td className="px-4 py-2.5 font-mono font-semibold text-sky-800">
                    {d.detection_id}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-700">
                    {d.sensor_id} · {d.asset_id}
                  </td>
                  <td className="px-4 py-2.5 font-mono">{d.zone_id}</td>
                  <td className="px-4 py-2.5 font-mono">{d.anomaly_type}</td>
                  <td className="px-4 py-2.5">
                    <SeverityBadge severity={d.severity} />
                  </td>
                  <td className="px-4 py-2.5">{d.method}</td>
                  <td className="px-4 py-2.5 tabular-nums">
                    {d.observed_value} {d.unit}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-500">{formatUtc(d.timestamp)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {listQ.data && (
            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
              <span>
                Showing {offset + 1}–{offset + items.length} of {listQ.data.total}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={offset === 0}
                  onClick={() => setOffset((o) => Math.max(0, o - limit))}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={offset + items.length >= listQ.data.total}
                  onClick={() => setOffset((o) => o + limit)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <DetailDrawer
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        title={selectedId ?? ""}
        subtitle="Sensor-level detection observation (not a confirmed leak)"
      >
        {detailQ.isLoading && <LoadingState label="Loading detection details..." />}
        {detailQ.isError && <ErrorState error={detailQ.error} />}
        {detailQ.data && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <SeverityBadge severity={detailQ.data.severity} />
              <QualityBadge quality={detailQ.data.data_quality} />
              {detailQ.data.persistent && (
                <span className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                  Persistent (run of {detailQ.data.run_length})
                </span>
              )}
              {detailQ.data.needs_inspection && (
                <span className="rounded border border-red-200 bg-red-50 px-2 py-0.5 font-medium text-red-800">
                  Needs Inspection
                </span>
              )}
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
              <p className="font-semibold text-slate-800">Explanation</p>
              <p className="mt-1 text-slate-700 leading-relaxed">{detailQ.data.explanation}</p>
            </div>

            <dl className="grid grid-cols-2 gap-3 rounded-md border border-slate-200 p-3">
              <div>
                <dt className="text-slate-500">Asset / Sensor</dt>
                <dd className="font-mono font-medium">
                  {detailQ.data.asset_id} / {detailQ.data.sensor_id}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Observed Value</dt>
                <dd className="font-semibold">
                  {detailQ.data.observed_value} {detailQ.data.unit}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Method / Score</dt>
                <dd className="font-mono">
                  {detailQ.data.method} ({detailQ.data.score})
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Baseline ({detailQ.data.baseline.type})</dt>
                <dd className="font-mono">
                  val={detailQ.data.baseline.value ?? "—"} · scale={detailQ.data.baseline.scale ?? "—"} · n={detailQ.data.baseline.neighbours}
                </dd>
              </div>
            </dl>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}
