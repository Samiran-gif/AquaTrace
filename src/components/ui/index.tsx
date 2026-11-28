import type { ReactNode } from 'react'
import { Loader2, AlertTriangle, Inbox } from 'lucide-react'
import type { OperationalStatus, Severity, IncidentStatus, MaintenanceStatus } from '../../types'

type Tone = 'success' | 'warning' | 'critical' | 'info' | 'neutral'

const TONE_CLASSES: Record<Tone, string> = {
  success: 'bg-success/10 text-success ring-success/25',
  warning: 'bg-warning/12 text-[#9a6a1c] ring-warning/35',
  critical: 'bg-critical/10 text-critical ring-critical/25',
  info: 'bg-info/10 text-info ring-info/25',
  neutral: 'bg-bg text-muted ring-line',
}

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset ${TONE_CLASSES[tone]}`}>
      {children}
    </span>
  )
}

const STATUS_LABEL: Record<OperationalStatus, string> = { normal: 'Normal', warning: 'Warning', critical: 'Critical' }
const STATUS_TONE: Record<OperationalStatus, Tone> = { normal: 'success', warning: 'warning', critical: 'critical' }

export function StatusBadge({ status }: { status: OperationalStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>
}

const SEVERITY_TONE: Record<Severity, Tone> = { low: 'info', medium: 'warning', high: 'critical', critical: 'critical' }

export function SeverityBadge({ severity }: { severity: Severity }) {
  return <Badge tone={SEVERITY_TONE[severity]}>{severity.charAt(0).toUpperCase() + severity.slice(1)}</Badge>
}

const INCIDENT_LABEL: Record<IncidentStatus, string> = {
  open: 'Open',
  acknowledged: 'Acknowledged',
  assigned: 'Assigned',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  verified: 'Verified',
}

export function IncidentStatusBadge({ status }: { status: IncidentStatus }) {
  const tone: Tone = status === 'open' ? 'critical' : status === 'resolved' || status === 'verified' ? 'success' : 'info'
  return <Badge tone={tone}>{INCIDENT_LABEL[status]}</Badge>
}

const MAINT_LABEL: Record<MaintenanceStatus, string> = {
  pending: 'Pending',
  scheduled: 'Scheduled',
  in_progress: 'In Progress',
  completed: 'Completed',
  verified: 'Verified',
}

export function MaintenanceStatusBadge({ status }: { status: MaintenanceStatus }) {
  const tone: Tone = status === 'completed' || status === 'verified' ? 'success' : status === 'pending' ? 'warning' : 'info'
  return <Badge tone={tone}>{MAINT_LABEL[status]}</Badge>
}

export function Card({ title, action, children, className = '' }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-md border border-line bg-surface shadow-sm ${className}`}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
          {title && <h3>{title}</h3>}
          {action}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  )
}

export function StatTile({ label, value, hint, tone = 'neutral' }: { label: string; value: number | string; hint?: string; tone?: Tone }) {
  const accent: Record<Tone, string> = {
    success: 'bg-success',
    warning: 'bg-warning',
    critical: 'bg-critical',
    info: 'bg-info',
    neutral: 'bg-accent',
  }
  return (
    <div className="relative overflow-hidden rounded-md border border-line bg-surface p-4">
      <span className={`absolute inset-y-0 left-0 w-1 ${accent[tone]}`} />
      <p className="text-[12px] text-muted">{label}</p>
      <p className="mt-1 text-[22px] font-semibold leading-none text-deep">{value}</p>
      {hint && <p className="mt-1.5 text-[11px] text-muted">{hint}</p>}
    </div>
  )
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1>{title}</h1>
        {description && <p className="mt-1 text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function Button({
  variant = 'secondary',
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' }) {
  const styles = {
    primary: 'bg-accent text-white hover:bg-[#1f767c] border-accent',
    secondary: 'bg-surface text-ink hover:bg-bg border-line',
    ghost: 'bg-transparent text-ink hover:bg-bg border-transparent',
  }
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-1.5 rounded border px-3 py-1.5 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${styles[variant]} ${className}`}
      {...props}
    />
  )
}

export function LoadingState({ label = 'Loading data' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-muted">
      <Loader2 className="size-4 animate-spin" aria-hidden />
      <span>{label}…</span>
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded border border-critical/30 bg-critical/5 px-4 py-8 text-center">
      <AlertTriangle className="size-5 text-critical" aria-hidden />
      <p className="font-medium text-deep">Could not load data</p>
      <p className="max-w-md text-muted">{message}</p>
      {onRetry && <Button onClick={onRetry}>Retry</Button>}
    </div>
  )
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="flex flex-col items-center gap-1.5 py-10 text-center">
      <Inbox className="size-5 text-muted" aria-hidden />
      <p className="font-medium text-deep">{title}</p>
      {description && <p className="text-muted">{description}</p>}
    </div>
  )
}

export function MockBanner() {
  return (
    <div className="mb-4 rounded border border-warning/40 bg-warning/10 px-3 py-2 text-[12px] text-[#7a5418]">
      <strong className="font-semibold">Prototype data mode.</strong> All zones, assets, readings, incidents and predictions shown are fictional sample data, not municipal records. Changes are kept in memory only and are not saved to a backend.
    </div>
  )
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'An unknown error occurred.'
}
