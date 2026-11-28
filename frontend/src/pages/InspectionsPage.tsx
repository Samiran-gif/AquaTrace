import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import {
  DetailDrawer,
  EmptyState,
  ErrorState,
  InspectionStatusBadge,
  KpiCard,
  LoadingState,
  PriorityBadge,
  formatUtc,
} from "../components/ui/States";
import type { InspectionStatus, InspectionUpdatePayload } from "../types/api";

const TRANSITIONS: Record<InspectionStatus, InspectionStatus[]> = {
  open: ["assigned", "in_progress", "cancelled"],
  assigned: ["open", "in_progress", "completed", "cancelled"],
  in_progress: ["assigned", "completed", "cancelled"],
  completed: ["open"],
  cancelled: [],
};

export function InspectionsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get("selected");
  const [zoneFilter, setZoneFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);

  // Create form state
  const [newAssetId, setNewAssetId] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newAssignee, setNewAssignee] = useState("");

  // Update form state
  const [noteText, setNoteText] = useState("");
  const [assigneeInput, setAssigneeInput] = useState("");

  const { canMutate } = useAuth();
  const queryClient = useQueryClient();

  const zonesQ = useQuery({ queryKey: ["zones"], queryFn: () => api.listZones() });
  const assetsQ = useQuery({
    queryKey: ["priorities", "assets-select"],
    queryFn: () => api.listPriorities({ limit: 500 }),
  });

  useEffect(() => {
    const items = assetsQ.data?.items ?? [];
    if (items.length > 0 && !items.some((a) => a.asset_id === newAssetId)) {
      setNewAssetId(items[0].asset_id);
    }
  }, [assetsQ.data, newAssetId]);

  useEffect(() => {
    setNoteText("");
    setAssigneeInput("");
  }, [selectedId]);

  const setSelectedParam = (id: string | null) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (id) {
        next.set("selected", id);
      } else {
        next.delete("selected");
      }
      return next;
    });
  };
  const summaryQ = useQuery({ queryKey: ["inspections", "summary"], queryFn: api.getInspectionSummary });
  const listQ = useQuery({
    queryKey: ["inspections", "list", zoneFilter, statusFilter],
    queryFn: () =>
      api.listInspections({
        zone_id: zoneFilter || undefined,
        status: statusFilter || undefined,
        limit: 200,
      }),
  });
  const detailQ = useQuery({
    queryKey: ["inspection", selectedId],
    queryFn: () => api.getInspection(selectedId!),
    enabled: Boolean(selectedId),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["inspections"] });
    queryClient.invalidateQueries({ queryKey: ["inspection"] });
    queryClient.invalidateQueries({ queryKey: ["analytics"] });
  };

  const createMut = useMutation({
    mutationFn: api.createInspection,
    onSuccess: (created) => {
      invalidateAll();
      setShowCreate(false);
      setNewTitle("");
      setNewDescription("");
      setNewAssignee("");
      setSelectedParam(created.inspection_id);
    },
  });

  const updateMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: InspectionUpdatePayload }) =>
      api.updateInspection(id, payload),
    onSuccess: () => {
      invalidateAll();
      setNoteText("");
      setAssigneeInput("");
    },
  });

  if (summaryQ.isLoading || listQ.isLoading || zonesQ.isLoading) {
    return <LoadingState label="Loading inspection workflow..." />;
  }
  if (summaryQ.isError) return <ErrorState error={summaryQ.error} onRetry={summaryQ.refetch} />;
  if (listQ.isError) return <ErrorState error={listQ.error} onRetry={listQ.refetch} />;

  const summary = summaryQ.data;
  const items = listQ.data?.items ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Inspection Workflow</h2>
          <p className="text-xs text-slate-500">
            {summary?.scope_note ?? "Planned operational tasks on simulated data."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="Filter inspections by zone"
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
            aria-label="Filter inspections by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
          >
            <option value="">All statuses</option>
            <option value="open">Open</option>
            <option value="assigned">Assigned</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>

          {canMutate ? (
            <button
              type="button"
              onClick={() => {
                createMut.reset();
                setShowCreate((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-700 px-3 py-1.5 font-medium text-white hover:bg-sky-800"
            >
              <Plus className="h-3.5 w-3.5" />
              New Inspection
            </button>
          ) : (
            <span className="rounded border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-slate-600">
              Read-only (viewer)
            </span>
          )}
        </div>
      </div>

      {zonesQ.isError && <ErrorState error={zonesQ.error} onRetry={zonesQ.refetch} />}

      {summary && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <KpiCard label="Total Tasks" value={summary.total_tasks} accent="sky" />
          <KpiCard label="Active" value={summary.active_count} accent="amber" />
          <KpiCard label="Completed" value={summary.completed_count} accent="emerald" />
          <KpiCard label="Cancelled" value={summary.cancelled_count} accent="slate" />
        </div>
      )}

      {/* Create form */}
      {canMutate && showCreate && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate({
              asset_id: newAssetId,
              title: newTitle.trim() || undefined,
              description: newDescription.trim() || undefined,
              assigned_to: newAssignee.trim() || undefined,
            });
          }}
          className="rounded-lg border border-slate-200 bg-white p-4 space-y-3 text-xs"
        >
          <h3 className="text-sm font-semibold text-slate-800">Create Planned Inspection Task</h3>
          {createMut.isError && <ErrorState error={createMut.error} />}
          {assetsQ.isError && <ErrorState error={assetsQ.error} onRetry={assetsQ.refetch} />}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="space-y-1">
              <span className="font-medium text-slate-600">Asset</span>
              <select
                value={newAssetId}
                onChange={(e) => setNewAssetId(e.target.value)}
                disabled={assetsQ.isLoading || (assetsQ.data?.items ?? []).length === 0}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 disabled:bg-slate-100"
              >
                {assetsQ.isLoading && <option value="">Loading assets...</option>}
                {!assetsQ.isLoading && (assetsQ.data?.items ?? []).length === 0 && (
                  <option value="">No assets available</option>
                )}
                {(assetsQ.data?.items ?? []).map((a) => (
                  <option key={a.asset_id} value={a.asset_id}>
                    {a.asset_id} ({a.zone_id} · {a.priority_category})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-600">Title (optional)</span>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Field check on valve"
                className="w-full rounded border border-slate-300 px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-600">Assign To (optional)</span>
              <input
                type="text"
                value={newAssignee}
                onChange={(e) => setNewAssignee(e.target.value)}
                placeholder="e.g. crew-north"
                className="w-full rounded border border-slate-300 px-2.5 py-1.5"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="font-medium text-slate-600">Description (optional)</span>
            <textarea
              rows={2}
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMut.isPending || !newAssetId}
              className="rounded bg-sky-700 px-3 py-1.5 font-medium text-white hover:bg-sky-800 disabled:opacity-50"
            >
              {createMut.isPending ? "Creating..." : "Create Task"}
            </button>
          </div>
        </form>
      )}

      {items.length === 0 ? (
        <EmptyState
          title="No inspection tasks yet"
          description="Create an inspection task manually or from a prioritized asset."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-2.5 font-medium">ID</th>
                <th className="px-4 py-2.5 font-medium">Title</th>
                <th className="px-4 py-2.5 font-medium">Asset</th>
                <th className="px-4 py-2.5 font-medium">Priority Snapshot</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Assignee</th>
                <th className="px-4 py-2.5 font-medium">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((t) => (
                <tr
                  key={t.inspection_id}
                  tabIndex={0}
                  onClick={() => {
                    updateMut.reset();
                    setSelectedParam(t.inspection_id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      updateMut.reset();
                      setSelectedParam(t.inspection_id);
                    }
                  }}
                  className="cursor-pointer hover:bg-slate-50 focus:bg-sky-50 focus:outline-none"
                >
                  <td className="px-4 py-2.5 font-mono font-semibold text-sky-800">
                    {t.inspection_id}
                  </td>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{t.title}</td>
                  <td className="px-4 py-2.5 font-mono">
                    {t.asset_id} ({t.zone_id})
                  </td>
                  <td className="px-4 py-2.5">
                    {t.priority_category ? (
                      <PriorityBadge category={t.priority_category} />
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <InspectionStatusBadge status={t.status} />
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-600">
                    {t.assigned_to ?? "Unassigned"}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-500">
                    {formatUtc(t.updated_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <DetailDrawer
        open={Boolean(selectedId)}
        onClose={() => setSelectedParam(null)}
        title={selectedId ? `Inspection ${selectedId}` : ""}
        subtitle="Planned work task (no inspection findings recorded)"
      >
        {detailQ.isLoading && <LoadingState label="Loading inspection task..." />}
        {detailQ.isError && <ErrorState error={detailQ.error} />}
        {detailQ.data && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <InspectionStatusBadge status={detailQ.data.status} />
              {detailQ.data.priority_category && (
                <PriorityBadge category={detailQ.data.priority_category} />
              )}
              <span className="font-mono text-slate-500">
                Origin: {detailQ.data.origin}
              </span>
            </div>

            <div className="rounded border border-slate-200 bg-slate-50 p-3 space-y-1">
              <p className="font-semibold text-slate-900">{detailQ.data.title}</p>
              {detailQ.data.description && (
                <p className="text-slate-600">{detailQ.data.description}</p>
              )}
              <p className="pt-1 text-slate-700">{detailQ.data.recommended_action}</p>
            </div>

            {updateMut.isError && <ErrorState error={updateMut.error} />}

            {/* Status transitions */}
            {canMutate && TRANSITIONS[detailQ.data.status].length > 0 && (
              <div className="space-y-1.5">
                <p className="font-semibold text-slate-700">Transition Status</p>
                <div className="flex flex-wrap gap-2">
                  {TRANSITIONS[detailQ.data.status].map((nextStatus) => (
                    <button
                      key={nextStatus}
                      type="button"
                      disabled={updateMut.isPending}
                      onClick={() =>
                        updateMut.mutate({
                          id: detailQ.data!.inspection_id,
                          payload: { status: nextStatus },
                        })
                      }
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium capitalize text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                    >
                      Mark {nextStatus.replace("_", " ")}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Assignment */}
            {canMutate && detailQ.data.status !== "cancelled" && detailQ.data.status !== "completed" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!assigneeInput.trim()) return;
                  updateMut.mutate({
                    id: detailQ.data!.inspection_id,
                    payload: { assigned_to: assigneeInput.trim() },
                  });
                }}
                className="space-y-1.5"
              >
                <p className="font-semibold text-slate-700">
                  Assignee: <span className="font-mono">{detailQ.data.assigned_to ?? "None"}</span>
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={assigneeInput}
                    onChange={(e) => setAssigneeInput(e.target.value)}
                    placeholder="New assignee..."
                    className="flex-1 rounded border border-slate-300 px-2.5 py-1"
                  />
                  <button
                    type="submit"
                    disabled={updateMut.isPending || !assigneeInput.trim()}
                    className="rounded bg-sky-700 px-3 py-1 font-medium text-white hover:bg-sky-800 disabled:opacity-50"
                  >
                    Assign
                  </button>
                  {detailQ.data.assigned_to && (
                    <button
                      type="button"
                      disabled={updateMut.isPending}
                      onClick={() =>
                        updateMut.mutate({
                          id: detailQ.data!.inspection_id,
                          payload: { unassign: true },
                        })
                      }
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 text-slate-700 hover:bg-slate-100"
                    >
                      Unassign
                    </button>
                  )}
                </div>
              </form>
            )}

            {/* Notes */}
            {canMutate && detailQ.data.status !== "cancelled" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!noteText.trim()) return;
                  updateMut.mutate({
                    id: detailQ.data!.inspection_id,
                    payload: { notes: noteText.trim() },
                  });
                }}
                className="space-y-1.5"
              >
                <p className="font-semibold text-slate-700">Add Note</p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Operational note..."
                    className="flex-1 rounded border border-slate-300 px-2.5 py-1"
                  />
                  <button
                    type="submit"
                    disabled={updateMut.isPending || !noteText.trim()}
                    className="rounded bg-slate-800 px-3 py-1 font-medium text-white hover:bg-slate-900 disabled:opacity-50"
                  >
                    Save Note
                  </button>
                </div>
              </form>
            )}

            <div>
              <h4 className="mb-1.5 font-semibold text-slate-700">
                Notes ({detailQ.data.notes.length})
              </h4>
              {detailQ.data.notes.length === 0 ? (
                <p className="text-slate-500">No notes recorded yet.</p>
              ) : (
                <ul className="space-y-1.5">
                  {detailQ.data.notes.map((n, idx) => (
                    <li key={idx} className="rounded border border-slate-200 p-2">
                      <p className="font-mono text-[11px] text-slate-400">
                        {formatUtc(n.timestamp)}
                      </p>
                      <p className="mt-0.5 text-slate-800">{n.text}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}
