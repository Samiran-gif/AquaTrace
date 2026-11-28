import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  Clock,
  Filter,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import type { AlertRead, AlertStatus, AlertUpdatePayload } from "../types/api";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../components/ui/States";

// ── Helpers ──────────────────────────────────────────────────────────────────

const SEVERITY_COLORS: Record<string, string> = {
  high: "bg-red-100 text-red-800 border-red-200",
  medium: "bg-amber-100 text-amber-800 border-amber-200",
  low: "bg-sky-100 text-sky-800 border-sky-200",
};

const STATUS_COLORS: Record<string, string> = {
  open: "bg-red-50 text-red-700 border-red-200",
  acknowledged: "bg-amber-50 text-amber-700 border-amber-200",
  escalated: "bg-orange-50 text-orange-700 border-orange-200",
  resolved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  dismissed: "bg-slate-100 text-slate-500 border-slate-200",
};

const STATUS_LABELS: Record<string, string> = {
  open: "Open",
  acknowledged: "Acknowledged",
  escalated: "Escalated",
  resolved: "Resolved",
  dismissed: "Dismissed",
};

function StatusBadge({ status }: { status: AlertStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[status] ?? ""}`}
    >
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

function SeverityBadge({ severity }: { severity: string }) {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-semibold uppercase tracking-wide ${SEVERITY_COLORS[severity] ?? ""}`}
    >
      {severity}
    </span>
  );
}

function fmt(dt: string | null | undefined) {
  if (!dt) return "—";
  return new Date(dt).toLocaleString();
}

// ── Alert Row ─────────────────────────────────────────────────────────────────

function AlertRow({
  alert,
  canMutate,
  onUpdate,
}: {
  alert: AlertRead;
  canMutate: boolean;
  onUpdate: (id: string, payload: AlertUpdatePayload) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [pendingStatus, setPendingStatus] = useState<AlertStatus | "">("" );

  const nextStatuses: AlertStatus[] = (() => {
    switch (alert.status) {
      case "open": return ["acknowledged", "escalated", "dismissed"];
      case "acknowledged": return ["escalated", "resolved", "dismissed"];
      case "escalated": return ["resolved", "dismissed"];
      default: return [];
    }
  })();

  function handleSubmit() {
    const payload: AlertUpdatePayload = {};
    if (pendingStatus) payload.status = pendingStatus;
    if (noteText.trim()) payload.notes = noteText.trim();
    if (!payload.status && !payload.notes) return;
    onUpdate(alert.alert_id, payload);
    setNoteText("");
    setPendingStatus("");
  }

  const isTerminal = alert.status === "resolved" || alert.status === "dismissed";

  return (
    <div
      className={`rounded-lg border bg-white ${alert.severity === "high" ? "border-red-200" : alert.severity === "medium" ? "border-amber-200" : "border-slate-200"} shadow-sm`}
    >
      {/* Header row */}
      <div
        className="flex items-start gap-3 p-4 cursor-pointer"
        onClick={() => setExpanded((v) => !v)}
        role="button"
        aria-expanded={expanded}
        tabIndex={0}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setExpanded((v) => !v); }}
      >
        <ShieldAlert
          className={`mt-0.5 h-5 w-5 shrink-0 ${
            alert.severity === "high"
              ? "text-red-600"
              : alert.severity === "medium"
              ? "text-amber-500"
              : "text-sky-500"
          }`}
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900 leading-tight">{alert.title}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>{alert.asset_id}</span>
            <span>·</span>
            <span>{alert.zone_id}</span>
            <span>·</span>
            <span>{fmt(alert.detected_at)}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <SeverityBadge severity={alert.severity} />
          <StatusBadge status={alert.status} />
          {expanded ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </div>
      </div>

      {/* Expanded detail */}
      {expanded && (
        <div className="border-t border-slate-100 px-4 pb-4 pt-3 space-y-4">
          <p className="text-sm text-slate-700">{alert.summary}</p>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
            <div>
              <dt className="font-medium text-slate-500">Sensor</dt>
              <dd className="text-slate-800 font-mono">{alert.sensor_id}</dd>
            </div>
            <div>
              <dt className="font-medium text-slate-500">Anomaly</dt>
              <dd className="text-slate-800">{alert.anomaly_type.replace(/_/g, " ")}</dd>
            </div>
            <div>
              <dt className="font-medium text-slate-500">Observed</dt>
              <dd className="text-slate-800">
                {alert.observed_value.toFixed(2)} {alert.unit}
              </dd>
            </div>
            {alert.acknowledged_by && (
              <div>
                <dt className="font-medium text-slate-500">Acknowledged by</dt>
                <dd className="text-slate-800">{alert.acknowledged_by} · {fmt(alert.acknowledged_at)}</dd>
              </div>
            )}
            {alert.resolved_by && (
              <div>
                <dt className="font-medium text-slate-500">Resolved by</dt>
                <dd className="text-slate-800">{alert.resolved_by} · {fmt(alert.resolved_at)}</dd>
              </div>
            )}
          </dl>

          {alert.notes && (
            <div>
              <p className="text-xs font-medium text-slate-500 mb-1">Notes</p>
              <pre className="whitespace-pre-wrap text-xs text-slate-700 bg-slate-50 rounded p-2 border border-slate-200 font-sans">
                {alert.notes}
              </pre>
            </div>
          )}

          {/* Operator actions */}
          {canMutate && !isTerminal && (
            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-semibold text-slate-700">Update Alert</p>
              <div className="flex flex-wrap gap-2">
                {nextStatuses.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setPendingStatus(pendingStatus === s ? "" : s)}
                    className={`rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
                      pendingStatus === s
                        ? "border-sky-600 bg-sky-600 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {STATUS_LABELS[s]}
                  </button>
                ))}
              </div>
              <textarea
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-sky-500"
                rows={2}
                placeholder="Add a note (optional)…"
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
              />
              <button
                type="button"
                onClick={handleSubmit}
                disabled={!pendingStatus && !noteText.trim()}
                className="rounded bg-sky-700 px-3 py-1 text-xs font-medium text-white hover:bg-sky-800 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Submit
              </button>
            </div>
          )}

          {isTerminal && (
            <p className="text-xs text-slate-400 italic">
              This alert is {alert.status} and requires no further action.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ── Summary Cards ─────────────────────────────────────────────────────────────

function SummaryCards({
  total,
  open_count,
  acknowledged_count,
  escalated_count,
  resolved_count,
  high_severity_open,
}: {
  total: number;
  open_count: number;
  acknowledged_count: number;
  escalated_count: number;
  resolved_count: number;
  high_severity_open: number;
}) {
  const cards = [
    { label: "Total Alerts", value: total, icon: Filter, color: "text-slate-600" },
    { label: "Open", value: open_count, icon: AlertTriangle, color: "text-red-600" },
    { label: "Acknowledged", value: acknowledged_count, icon: Clock, color: "text-amber-600" },
    { label: "Escalated", value: escalated_count, icon: ShieldAlert, color: "text-orange-600" },
    { label: "Resolved", value: resolved_count, icon: CheckCircle, color: "text-emerald-600" },
    { label: "High · Open", value: high_severity_open, icon: XCircle, color: "text-red-700" },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {cards.map(({ label, value, icon: Icon, color }) => (
        <div key={label} className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
          <div className="flex items-center gap-2">
            <Icon className={`h-4 w-4 ${color}`} />
            <span className="text-xs text-slate-500">{label}</span>
          </div>
          <p className={`mt-1 text-2xl font-bold ${color}`}>{value}</p>
        </div>
      ))}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export function AlertsPage() {
  const { user } = useAuth();
  const canMutate = user?.role === "operator" || user?.role === "admin";
  const qc = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<string>("");
  const [severityFilter, setSeverityFilter] = useState<string>("");

  const summaryQ = useQuery({
    queryKey: ["alerts", "summary"],
    queryFn: api.getAlertSummary,
    staleTime: 15_000,
  });

  const listQ = useQuery({
    queryKey: ["alerts", "list", statusFilter, severityFilter],
    queryFn: () =>
      api.listAlerts({
        status: statusFilter || undefined,
        severity: severityFilter || undefined,
        limit: 100,
      }),
    staleTime: 15_000,
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: AlertUpdatePayload }) =>
      api.updateAlert(id, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["alerts"] });
    },
  });

  function handleUpdate(id: string, payload: AlertUpdatePayload) {
    updateMutation.mutate({ id, payload });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Alert Monitoring</h2>
          <p className="text-sm text-slate-500">
            Operational alerts derived from high/medium severity anomaly detections.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void qc.invalidateQueries({ queryKey: ["alerts"] })}
          className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {/* Summary */}
      {summaryQ.isSuccess && (
        <SummaryCards
          total={summaryQ.data.total}
          open_count={summaryQ.data.open_count}
          acknowledged_count={summaryQ.data.acknowledged_count}
          escalated_count={summaryQ.data.escalated_count}
          resolved_count={summaryQ.data.resolved_count}
          high_severity_open={summaryQ.data.high_severity_open}
        />
      )}
      {summaryQ.isLoading && <LoadingState label="Loading summary…" />}

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
          <select
            className="rounded border border-slate-300 bg-white px-2.5 py-1 text-sm text-slate-800 focus:outline-none focus:ring-1 focus:ring-sky-500"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="open">Open</option>
            <option value="acknowledged">Acknowledged</option>
            <option value="escalated">Escalated</option>
            <option value="resolved">Resolved</option>
            <option value="dismissed">Dismissed</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Severity</label>
          <select
            className="rounded border border-slate-300 bg-white px-2.5 py-1 text-sm text-slate-800 focus:outline-none focus:ring-1 focus:ring-sky-500"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
          >
            <option value="">All severities</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>
      </div>

      {/* Alert list */}
      {listQ.isLoading && <LoadingState label="Loading alerts…" />}
      {listQ.isError && <ErrorState error={listQ.error} />}
      {listQ.isSuccess && listQ.data.items.length === 0 && (
        <EmptyState
          title="No alerts"
          description={
            statusFilter || severityFilter
              ? "No alerts match the current filters."
              : "No alerts generated yet. Alerts are auto-created from high/medium severity detections."
          }
        />
      )}
      {listQ.isSuccess && listQ.data.items.length > 0 && (
        <div className="space-y-3">
          <p className="text-xs text-slate-500">
            Showing {listQ.data.count} of {listQ.data.total} alerts
            {!canMutate && (
              <span className="ml-2 text-slate-400">(Viewer — read-only)</span>
            )}
          </p>
          {listQ.data.items.map((alert) => (
            <AlertRow
              key={alert.alert_id}
              alert={alert}
              canMutate={canMutate}
              onUpdate={handleUpdate}
            />
          ))}
        </div>
      )}

      {updateMutation.isError && (
        <p className="text-sm text-red-600 mt-2">
          Failed to update alert. Please try again.
        </p>
      )}
    </div>
  );
}
