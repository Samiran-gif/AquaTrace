import { Construction } from 'lucide-react'
import { PageHeader, Card } from '../../components/ui'

interface PendingModulePageProps {
  title: string
  phase: string
}

/** Placeholder for modules scheduled in later phases. Explicitly states that it is not implemented. */
export default function PendingModulePage({ title, phase }: PendingModulePageProps) {
  return (
    <div>
      <PageHeader title={title} />
      <Card>
        <div className="flex flex-col items-center gap-2 py-10 text-center">
          <Construction className="size-6 text-muted" aria-hidden />
          <p className="font-medium text-deep">Not yet implemented</p>
          <p className="max-w-md text-muted">
            {phase ? `This module is scheduled for ${phase} in DEVELOPMENT_PROGRESS.md.` : 'The requested page does not exist.'}
          </p>
        </div>
      </Card>
    </div>
  )
}
