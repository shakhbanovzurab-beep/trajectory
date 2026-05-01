import { useState } from 'react'
import { CheckCircle, XCircle } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { toast } from 'sonner'
import { sideJobApi } from '@/src/lib/sideJobApi'

interface Props {
  jobId: string
  onAccepted: () => void
  onDeclined: () => void
}

export default function InvitationBanner({ jobId, onAccepted, onDeclined }: Props) {
  const [busy, setBusy] = useState(false)

  const respond = async (accept: boolean) => {
    setBusy(true)
    try {
      await sideJobApi.respondInvitation(jobId, accept)
      if (accept) {
        toast.success('Приглашение принято')
        onAccepted()
      } else {
        toast.success('Приглашение отклонено')
        onDeclined()
      }
    } catch {
      toast.error('Не удалось ответить на приглашение')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-lg border-2 border-blue-500 bg-blue-50 dark:bg-blue-950/30 p-5 space-y-3">
      <p className="font-semibold text-sm">Вам предложена подработка</p>
      <p className="text-sm text-muted-foreground">
        Работодатель пригласил вас принять участие в этом задании.
        Примите или отклоните приглашение, чтобы продолжить.
      </p>
      <div className="flex gap-3">
        <Button
          size="sm"
          disabled={busy}
          onClick={() => respond(true)}
          className="gap-1.5"
        >
          <CheckCircle className="w-4 h-4" />Принять
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => respond(false)}
          className="gap-1.5"
        >
          <XCircle className="w-4 h-4" />Отклонить
        </Button>
      </div>
    </div>
  )
}
