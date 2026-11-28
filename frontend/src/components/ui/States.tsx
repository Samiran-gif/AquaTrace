import { useEffect, useId, type ReactNode } from "react";
import { AlertCircle, AlertTriangle, Inbox, Loader2, X } from "lucide-react";
import { ApiError } from "../../api/client";
import type {
  AssetStatus,
  InspectionStatus,
  PriorityCategory,
  ReadingQuality,
  Severity,
} from "../../types/api";

export function formatUtc(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

export function LoadingState({ label = "Loading operational data..." }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-white py-12 px-4 text-slate-600"
    >
      <Loader2 className="h-6 w-6 animate-spin text-sky-600" />
      <p className="mt-3 text-sm font-medium">{label}</p>
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry?: () => void;
}) {
  const isApi = error instanceof ApiError;
  const code = isApi ? error.code : "request_error";
  const message =
    error instanceof Error ? error.message : "An unexpected error occurred while loading data.";

  return (
    <div
      role="alert"
      className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-900"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold">Failed to load data</h3>
            <span className="rounded bg-red-100 px-1.5 py-0.5 font-mono text-xs text-red-800">
              {code}
            </span>
          </div>
          <p className="mt-1 text-sm text-red-800">{message}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 rounded border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-800 hover:bg-red-100"
            >
              Retry
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  title = "No records found",
  description = "Adjust active filters or check back after data updates.",
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white py-12 px-4 text-center">
      <Inbox className="h-7 w-7 text-slate-400" />
      <h3 className="mt-2.5 text-sm font-semibold text-slate-800">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-slate-500">{description}</p>
    </div>
  );
}

export function DisclaimerBanner({ text }: { text?: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-900">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
      <span>
        <strong className="font-semibold">Simulated Dataset:</strong>{" "}
        {text ??
          "All network geometry, sensor readings, detections, and priority scores are generated for a fictional municipal water network and do not represent real infrastructure or confirmed leaks."}
      </span>
    </div>
  );
}

export function KpiCard({
  label,
  value,
  subtext,
  accent = "slate",
}: {
  label: string;
  value: string | number;
  subtext?: string;
  accent?: "slate" | "sky" | "amber" | "red" | "emerald";
}) {
  const borderAccent: Record<string, string> = {
    slate: "border-t-slate-400",
    sky: "border-t-sky-600",
    amber: "border-t-amber-500",
    red: "border-t-red-600",
    emerald: "border-t-emerald-600",
  };
  return (
    <div
      className={`rounded-lg border border-slate-200 border-t-2 ${borderAccent[accent]} bg-white p-4 shadow-2xs`}
    >
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1.5 text-2xl font-semibold tabular-nums text-slate-900">{value}</p>
      {subtext && <p className="mt-1 text-xs text-slate-500">{subtext}</p>}
    </div>
  );
}

const ASSET_STATUS_STYLES: Record<AssetStatus, string> = {
  operational: "bg-emerald-50 text-emerald-800 border-emerald-200",
  maintenance: "bg-amber-50 text-amber-800 border-amber-200",
  degraded: "bg-orange-50 text-orange-800 border-orange-200",
  offline: "bg-red-50 text-red-800 border-red-200",
};

export function StatusBadge({ status }: { status: AssetStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium capitalize ${
        ASSET_STATUS_STYLES[status] ?? "bg-slate-100 text-slate-700 border-slate-200"
      }`}
    >
      {status}
    </span>
  );
}

const SEVERITY_STYLES: Record<Severity, string> = {
  high: "bg-red-50 text-red-800 border-red-200",
  medium: "bg-amber-50 text-amber-800 border-amber-200",
  low: "bg-sky-50 text-sky-800 border-sky-200",
};

export function SeverityBadge({ severity }: { severity: Severity }) {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium capitalize ${SEVERITY_STYLES[severity]}`}
    >
      {severity}
    </span>
  );
}

const PRIORITY_STYLES: Record<PriorityCategory, string> = {
  critical: "bg-red-50 text-red-800 border-red-200",
  high: "bg-orange-50 text-orange-800 border-orange-200",
  moderate: "bg-amber-50 text-amber-800 border-amber-200",
  low: "bg-emerald-50 text-emerald-800 border-emerald-200",
  insufficient_evidence: "bg-slate-100 text-slate-700 border-slate-300",
};

export function PriorityBadge({ category }: { category: PriorityCategory }) {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium capitalize ${PRIORITY_STYLES[category]}`}
    >
      {category.replace("_", " ")}
    </span>
  );
}

const QUALITY_STYLES: Record<ReadingQuality, string> = {
  good: "bg-emerald-50 text-emerald-800 border-emerald-200",
  suspect: "bg-amber-50 text-amber-800 border-amber-200",
  bad: "bg-red-50 text-red-800 border-red-200",
  missing: "bg-slate-100 text-slate-700 border-slate-300",
};

export function QualityBadge({ quality }: { quality: ReadingQuality }) {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium capitalize ${QUALITY_STYLES[quality]}`}
    >
      {quality}
    </span>
  );
}

const INSPECTION_STYLES: Record<InspectionStatus, string> = {
  open: "bg-sky-50 text-sky-800 border-sky-200",
  assigned: "bg-indigo-50 text-indigo-800 border-indigo-200",
  in_progress: "bg-amber-50 text-amber-800 border-amber-200",
  completed: "bg-emerald-50 text-emerald-800 border-emerald-200",
  cancelled: "bg-slate-100 text-slate-600 border-slate-300",
};

export function InspectionStatusBadge({ status }: { status: InspectionStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium capitalize ${INSPECTION_STYLES[status]}`}
    >
      {status.replace("_", " ")}
    </span>
  );
}

export function DetailDrawer({
  open,
  title,
  subtitle,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/30"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-xl"
      >
        <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id={titleId} className="text-base font-semibold text-slate-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close detail panel"
            className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}
