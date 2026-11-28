import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import {
  DetailDrawer,
  EmptyState,
  ErrorState,
  KpiCard,
  LoadingState,
  PriorityBadge,
  SeverityBadge,
  StatusBadge,
  formatUtc,
} from "../components/ui/States";

export function PrioritiesPage() {
  const [zoneFilter, setZoneFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [evidenceFilter, setEvidenceFilter] = useState("");
  const [inspectionOnly, setInspectionOnly] = useState(false);
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const { canMutate } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const zonesQ = useQuery({ queryKey: ["zones"], queryFn: () => api.listZones() });
  const summaryQ = useQuery({
    queryKey: ["priorities", "summary", zoneFilter],
    queryFn: () => api.getPrioritySummary({ zone_id: zoneFilter || undefined }),
  });
  const listQ = useQuery({
    queryKey: ["priorities", "list", zoneFilter, categoryFilter, evidenceFilter, inspectionOnly],
    queryFn: () =>
      api.listPriorities({
        zone_id: zoneFilter || undefined,
        category: categoryFilter || undefined,
        evidence_strength: evidenceFilter || undefined,
        inspection_only: inspectionOnly || undefined,
        sort: "priority_score",
        order: "desc",
        limit: 200,
      }),
  });
  const detailQ = useQuery({
    queryKey: ["priority", selectedAssetId],
    queryFn: () => api.getPriority(selectedAssetId!),
    enabled: Boolean(selectedAssetId),
  });

  const createMutation = useMutation({
    mutationFn: (assetId: string) => api.createInspection({ asset_id: assetId }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["inspections"] });
      queryClient.invalidateQueries({ queryKey: ["analytics"] });
      navigate(`/inspections?selected=${created.inspection_id}`);
    },
  });

  if (summaryQ.isLoading || listQ.isLoading || zonesQ.isLoading) {
    return <LoadingState label="Loading asset priority rankings..." />;
  }
  if (summaryQ.isError) return <ErrorState error={summaryQ.error} onRetry={summaryQ.refetch} />;
  if (listQ.isError) return <ErrorState error={listQ.error} onRetry={listQ.refetch} />;

  const summary = summaryQ.data;
  const items = listQ.data?.items ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Asset Priority Triage</h2>
          <p className="text-xs text-slate-500">
            {summary?.scope_note ?? "Relative triage ordering on simulated data."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="Filter priorities by zone"
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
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
            aria-label="Filter priorities by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
          >
            <option value="">All categories</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="moderate">Moderate</option>
            <option value="low">Low</option>
            <option value="insufficient_evidence">Insufficient evidence</option>
          </select>

          <select
            aria-label="Filter priorities by evidence strength"
            value={evidenceFilter}
            onChange={(e) => setEvidenceFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
          >
            <option value="">All evidence levels</option>
            <option value="full">Full</option>
            <option value="moderate">Moderate</option>
            <option value="low">Low</option>
            <option value="insufficient">Insufficient</option>
          </select>

          <label className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5">
            <input
              type="checkbox"
              checked={inspectionOnly}
              onChange={(e) => setInspectionOnly(e.target.checked)}
            />
            <span>Candidates only</span>
          </label>
        </div>
      </div>

      {zonesQ.isError && <ErrorState error={zonesQ.error} onRetry={zonesQ.refetch} />}

      {summary && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <KpiCard label="Prioritized Assets" value={summary.total_prioritized_assets} accent="sky" />
          <KpiCard
            label="Inspection Candidates"
            value={summary.inspection_candidates.count}
            subtext="critical + high"
            accent="red"
          />
          <KpiCard
            label="Moderate"
            value={summary.category_distribution.moderate ?? 0}
            accent="amber"
          />
          <KpiCard
            label="Insufficient Evidence"
            value={summary.insufficient_evidence.count}
            accent="slate"
          />
        </div>
      )}

      {items.length === 0 ? (
        <EmptyState title="No prioritized assets match the active filters" />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-2.5 font-medium">Asset</th>
                <th className="px-4 py-2.5 font-medium">Zone</th>
                <th className="px-4 py-2.5 font-medium">Score</th>
                <th className="px-4 py-2.5 font-medium">Category</th>
                <th className="px-4 py-2.5 font-medium">Evidence</th>
                <th className="px-4 py-2.5 font-medium">Detections</th>
                <th className="px-4 py-2.5 font-medium">Asset Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => (
                <tr
                  key={item.asset_id}
                  tabIndex={0}
                  onClick={() => {
                    createMutation.reset();
                    setSelectedAssetId(item.asset_id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      createMutation.reset();
                      setSelectedAssetId(item.asset_id);
                    }
                  }}
                  className="cursor-pointer hover:bg-slate-50 focus:bg-sky-50 focus:outline-none"
                >
                  <td className="px-4 py-2.5 font-mono font-semibold text-sky-800">
                    {item.asset_id}{" "}
                    <span className="font-sans font-normal text-slate-500">({item.asset_type})</span>
                  </td>
                  <td className="px-4 py-2.5 font-mono">{item.zone_id}</td>
                  <td className="px-4 py-2.5 font-mono font-semibold tabular-nums">
                    {item.priority_score !== null ? item.priority_score : "—"}
                  </td>
                  <td className="px-4 py-2.5">
                    <PriorityBadge category={item.priority_category} />
                  </td>
                  <td className="px-4 py-2.5 capitalize">{item.evidence_strength}</td>
                  <td className="px-4 py-2.5 tabular-nums">{item.contributing_detection_count}</td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={item.asset_status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <DetailDrawer
        open={Boolean(selectedAssetId)}
        onClose={() => setSelectedAssetId(null)}
        title={selectedAssetId ? `Priority Detail — ${selectedAssetId}` : ""}
        subtitle="Deterministic triage breakdown (simulated data)"
      >
        {detailQ.isLoading && <LoadingState label="Loading priority breakdown..." />}
        {detailQ.isError && <ErrorState error={detailQ.error} />}
        {detailQ.data && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PriorityBadge category={detailQ.data.priority_category} />
                <StatusBadge status={detailQ.data.asset_status} />
              </div>
              <span className="font-mono text-base font-semibold text-slate-900">
                Score: {detailQ.data.priority_score ?? "N/A"}
              </span>
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-1">
              <p className="font-semibold text-slate-800">Calculation</p>
              <p className="font-mono text-slate-700">{detailQ.data.score_calculation}</p>
              <p className="pt-1 text-slate-600">{detailQ.data.recommended_action}</p>
            </div>

            {detailQ.data.scoring_factors.length > 0 && (
              <div>
                <h4 className="mb-2 font-semibold text-slate-800">Scoring Factors</h4>
                <ul className="divide-y divide-slate-100 rounded border border-slate-200">
                  {detailQ.data.scoring_factors.map((f) => (
                    <li key={f.name} className="flex items-start justify-between gap-3 p-2.5">
                      <div>
                        <p className="font-mono font-medium text-slate-800">{f.name}</p>
                        <p className="text-slate-500">{f.detail}</p>
                      </div>
                      <span className="font-mono font-semibold text-slate-900">+{f.points}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {detailQ.data.evidence_references.length > 0 && (
              <div>
                <h4 className="mb-2 font-semibold text-slate-800">
                  Evidence References ({detailQ.data.evidence_references.length})
                </h4>
                <ul className="space-y-1.5">
                  {detailQ.data.evidence_references.map((ref) => (
                    <li
                      key={ref.detection_id}
                      className="flex items-center justify-between rounded border border-slate-200 px-2.5 py-1.5"
                    >
                      <div>
                        <span className="font-mono font-medium">{ref.detection_id}</span>
                        <span className="ml-2 text-slate-500">{ref.anomaly_type}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <SeverityBadge severity={ref.severity} />
                        <span className="font-mono text-[11px] text-slate-500">
                          {formatUtc(ref.timestamp)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {detailQ.data.neighbour_context.length > 0 && (
              <div>
                <h4 className="mb-1.5 font-semibold text-slate-800">
                  Neighbour Context (Not Added to Score)
                </h4>
                <div className="flex flex-wrap gap-2">
                  {detailQ.data.neighbour_context.map((n) => (
                    <span
                      key={n.related_id}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono"
                    >
                      {n.related_id}: {n.detection_count} det(s)
                    </span>
                  ))}
                </div>
              </div>
            )}

            {createMutation.isError && <ErrorState error={createMutation.error} />}

            <div className="pt-2 border-t border-slate-200">
              {canMutate ? (
                <button
                  type="button"
                  disabled={createMutation.isPending}
                  onClick={() => createMutation.mutate(detailQ.data!.asset_id)}
                  className="w-full rounded-md bg-sky-700 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
                >
                  {createMutation.isPending ? "Creating Inspection..." : "Create Inspection Task"}
                </button>
              ) : (
                <p className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-center text-slate-600">
                  Viewer role: read-only access (operator or admin required to create tasks).
                </p>
              )}
            </div>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}
