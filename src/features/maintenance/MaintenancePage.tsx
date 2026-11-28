import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, X } from 'lucide-react'
import { Badge, Button, Card, EmptyState, ErrorState, IncidentStatusBadge, LoadingState, MaintenanceStatusBadge, MockBanner, PageHeader, errorMessage } from '../../components/ui'
import { useAssets, useCreateMaintenance, useIncidents, useMaintenance, useUpdateMaintenance } from '../../hooks/useAquaData'
import { isMockMode } from '../../services'
import type { MaintenancePriority, MaintenanceStatus, MaintenanceTask } from '../../types'
import type { MaintenanceUpdate } from '../../services/dataProvider'

const PRIORITY_LABEL: Record<MaintenancePriority, string> = { low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent' }

const NEXT_STATUS: Record<MaintenanceStatus, MaintenanceStatus | null> = {
  pending: 'scheduled',
  scheduled: 'in_progress',
  in_progress: 'completed',
  completed: 'verified',
  verified: null,
}

const createSchema = z.object({
  incidentId: z.string().min(1, 'Select an incident'),
  assignedStaff: z.string().trim().min(3, 'Enter the assigned staff').max(80),
  priority: z.enum(['low', 'medium', 'high', 'urgent']),
  scheduledDate: z.string().min(1, 'Select a date'),
})

type CreateForm = z.infer<typeof createSchema>

export default function MaintenancePage() {
  const tasks = useMaintenance()
  const incidents = useIncidents()
  const assets = useAssets()
  const createTask = useCreateMaintenance()
  const updateTask = useUpdateMaintenance()

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  useEffect(() => {
    const target = searchParams.get('task')
    if (target) {
      setSelectedId(target)
      setSearchParams({}, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  const [creating, setCreating] = useState(false)
  const [tab, setTab] = useState<'active' | 'completed'>('active')

  const list = tasks.data ?? []
  const active = list.filter((t) => t.status !== 'completed' && t.status !== 'verified')
  const done = list.filter((t) => t.status === 'completed' || t.status === 'verified')
  const visible = tab === 'active' ? active : done

  const selected = list.find((t) => t.id === selectedId) ?? null
  const selectedIncident = incidents.data?.find((i) => i.id === selected?.incidentId)
  const assetLabel = (task: MaintenanceTask) => task.assetId ?? 'None'

  const stats = useMemo(
    () => ({
      pending: list.filter((t) => t.status === 'pending' || t.status === 'scheduled').length,
      inProgress: list.filter((t) => t.status === 'in_progress').length,
      completed: done.length,
    }),
    [list, done.length],
  )

  if (tasks.isPending) return <LoadingState label="Loading maintenance tasks" />
  if (tasks.isError && !tasks.data) return <ErrorState message={errorMessage(tasks.error)} onRetry={() => tasks.refetch()} />

  return (
    <div>
      <PageHeader
        title="Maintenance"
        description="Inspections, assignments and repair progress."
        actions={
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus className="size-4" /> New task
          </Button>
        }
      />
      {isMockMode && <MockBanner />}

      <div className="grid grid-cols-3 gap-3">
        <Stat label="Pending or scheduled" value={stats.pending} />
        <Stat label="In progress" value={stats.inProgress} />
        <Stat label="Completed or verified" value={stats.completed} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card
          title="Tasks"
          className="xl:col-span-2"
          action={
            <div className="flex rounded border border-line text-[12px]">
              {(['active', 'completed'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  className={`px-2.5 py-1 capitalize ${tab === key ? 'bg-accent/10 font-medium text-deep' : 'text-muted'}`}
                >
                  {key}
                </button>
              ))}
            </div>
          }
        >
          {visible.length === 0 ? (
            <EmptyState title={tab === 'active' ? 'No active tasks' : 'No completed tasks'} />
          ) : (
            <div className="-mx-4 overflow-x-auto">
              <table className="w-full min-w-[680px] text-left">
                <thead className="border-y border-line text-[11px] text-muted uppercase">
                  <tr>
                    <th className="px-4 py-2 font-medium">Task</th>
                    <th className="px-4 py-2 font-medium">Incident</th>
                    <th className="px-4 py-2 font-medium">Asset</th>
                    <th className="px-4 py-2 font-medium">Assigned</th>
                    <th className="px-4 py-2 font-medium">Priority</th>
                    <th className="px-4 py-2 font-medium">Scheduled</th>
                    <th className="px-4 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((task) => (
                    <tr
                      key={task.id}
                      onClick={() => setSelectedId(task.id)}
                      className={`cursor-pointer border-b border-line last:border-0 hover:bg-bg/60 ${selectedId === task.id ? 'bg-accent/5' : ''}`}
                    >
                      <td className="px-4 py-2 font-medium text-deep">{task.id}</td>
                      <td className="px-4 py-2">{task.incidentId}</td>
                      <td className="px-4 py-2 text-muted">{assetLabel(task)}</td>
                      <td className="px-4 py-2">{task.assignedStaff}</td>
                      <td className="px-4 py-2">{PRIORITY_LABEL[task.priority]}</td>
                      <td className="px-4 py-2 whitespace-nowrap">{task.scheduledDate}</td>
                      <td className="px-4 py-2"><MaintenanceStatusBadge status={task.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Task workflow">
          {!selected ? (
            <EmptyState title="No task selected" description="Choose a task to record inspection notes and progress." />
          ) : (
            <TaskWorkflow
              key={selected.id}
              task={selected}
              incidentStatus={selectedIncident?.status}
              assets={assets.data?.map((a) => a.id) ?? []}
              pending={updateTask.isPending}
              error={updateTask.isError ? errorMessage(updateTask.error) : null}
              onAdvance={(status) => updateTask.mutate({ id: selected.id, patch: { status } })}
              onSave={(patch: MaintenanceUpdate) => updateTask.mutate({ id: selected.id, patch })}
            />
          )}
        </Card>
      </div>

      {creating && (
        <CreateTaskDialog
          incidents={incidents.data ?? []}
          submitting={createTask.isPending}
          submitError={createTask.isError ? errorMessage(createTask.error) : null}
          onClose={() => {
            setCreating(false)
            createTask.reset()
          }}
          onSubmit={(values) =>
            createTask.mutate(
              {
                incidentId: values.incidentId,
                assignedStaff: values.assignedStaff,
                priority: values.priority,
                scheduledDate: values.scheduledDate,
                assetId: incidents.data?.find((i) => i.id === values.incidentId)?.assetId ?? null,
              },
              {
                onSuccess: (task) => {
                  setCreating(false)
                  setSelectedId(task.id)
                },
              },
            )
          }
        />
      )}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-line bg-surface p-3">
      <p className="text-[12px] text-muted">{label}</p>
      <p className="mt-1 text-[20px] font-semibold text-deep">{value}</p>
    </div>
  )
}

function TaskWorkflow({
  task,
  incidentStatus,
  pending,
  error,
  onAdvance,
  onSave,
}: {
  task: MaintenanceTask
  incidentStatus: Parameters<typeof IncidentStatusBadge>[0]['status'] | undefined
  assets: string[]
  pending: boolean
  error: string | null
  onAdvance: (status: MaintenanceStatus) => void
  onSave: (patch: MaintenanceUpdate) => void
}) {
  const [notes, setNotes] = useState(task.inspectionNotes)
  const [outcome, setOutcome] = useState(task.repairOutcome)
  const next = NEXT_STATUS[task.status]
  const canRecordOutcome = task.status === 'in_progress' || task.status === 'completed'

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-[11px] text-muted">{task.id} · {task.assetId ?? 'No asset'}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <MaintenanceStatusBadge status={task.status} />
          <Badge>{PRIORITY_LABEL[task.priority]} priority</Badge>
          {incidentStatus && <IncidentStatusBadge status={incidentStatus} />}
        </div>
        <p className="mt-2 text-[13px]">Assigned to <span className="font-medium">{task.assignedStaff}</span> · scheduled {task.scheduledDate}</p>
        <p className="text-[12px] text-muted">Linked incident {task.incidentId}</p>
      </div>

      <div>
        <label className="flex flex-col gap-1">
          <span className="text-[12px] text-muted">Inspection notes</span>
          <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className="rounded border border-line bg-surface px-2.5 py-1.5 focus:border-accent focus:outline-none" />
        </label>
        <label className="mt-2 flex flex-col gap-1">
          <span className="text-[12px] text-muted">Repair outcome</span>
          <textarea
            rows={2}
            value={outcome}
            disabled={!canRecordOutcome}
            onChange={(e) => setOutcome(e.target.value)}
            placeholder={canRecordOutcome ? 'Describe the repair result' : 'Available once repair is in progress'}
            className="rounded border border-line bg-surface px-2.5 py-1.5 focus:border-accent focus:outline-none disabled:bg-bg disabled:text-muted"
          />
        </label>
        <Button className="mt-2" onClick={() => onSave({ inspectionNotes: notes, repairOutcome: canRecordOutcome ? outcome : undefined })} disabled={pending}>
          Save notes
        </Button>
      </div>

      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
        {next ? (
          <Button variant="primary" disabled={pending} onClick={() => onAdvance(next)}>
            Mark as {next.replace('_', ' ')}
          </Button>
        ) : (
          <p className="text-muted">Task verified. Workflow complete.</p>
        )}
      </div>
      {error && <p className="text-critical">{error}</p>}
      {isMockMode && <p className="text-[11px] text-muted">Prototype mode: updates are kept in memory only.</p>}
    </div>
  )
}

function CreateTaskDialog({
  incidents,
  submitting,
  submitError,
  onClose,
  onSubmit,
}: {
  incidents: { id: string; title: string }[]
  submitting: boolean
  submitError: string | null
  onClose: () => void
  onSubmit: (values: CreateForm) => void
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CreateForm>({
    resolver: zodResolver(createSchema),
    defaultValues: { incidentId: incidents[0]?.id ?? '', assignedStaff: '', priority: 'medium', scheduledDate: new Date().toISOString().slice(0, 10) },
  })
  const field = 'w-full rounded border border-line bg-surface px-2.5 py-1.5 focus:border-accent focus:outline-none'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" role="dialog" aria-modal="true" aria-label="Create maintenance task">
      <form onSubmit={handleSubmit(onSubmit)} className="flex w-full max-w-md flex-col overflow-hidden rounded-md bg-surface shadow-xl">
        <header className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-[16px]">New maintenance task</h2>
          <button type="button" onClick={onClose} className="rounded p-1 text-muted hover:bg-bg" aria-label="Close">
            <X className="size-5" />
          </button>
        </header>
        <div className="flex flex-col gap-3 p-4">
          <label className="flex flex-col gap-1">
            <span className="text-[12px] text-muted">Linked incident</span>
            <select className={field} {...register('incidentId')}>
              {incidents.map((incident) => (
                <option key={incident.id} value={incident.id}>{incident.id} · {incident.title}</option>
              ))}
            </select>
            {errors.incidentId && <span className="text-[12px] text-critical">{errors.incidentId.message}</span>}
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] text-muted">Assign staff</span>
            <input className={field} {...register('assignedStaff')} />
            {errors.assignedStaff && <span className="text-[12px] text-critical">{errors.assignedStaff.message}</span>}
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] text-muted">Priority</span>
              <select className={field} {...register('priority')}>
                {(Object.keys(PRIORITY_LABEL) as MaintenancePriority[]).map((p) => (
                  <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] text-muted">Scheduled date</span>
              <input type="date" className={field} {...register('scheduledDate')} />
              {errors.scheduledDate && <span className="text-[12px] text-critical">{errors.scheduledDate.message}</span>}
            </label>
          </div>
          {submitError && <p className="text-critical">{submitError}</p>}
          {isMockMode && <p className="text-[11px] text-muted">Prototype mode: the task is kept in memory only.</p>}
        </div>
        <footer className="flex justify-end gap-2 border-t border-line px-4 py-3">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? 'Creating…' : 'Create task'}
          </Button>
        </footer>
      </form>
    </div>
  )
}
