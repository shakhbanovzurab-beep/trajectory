import { useState } from 'react'
import { Button } from '@/src/components/ui/button'
import { Textarea } from '@/src/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog'

interface Props {
  open: boolean
  onClose: () => void
  onSubmit: (reason: string) => Promise<void>
}

export default function RejectReasonDialog({ open, onClose, onSubmit }: Props) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    if (reason.trim().length < 3) return
    setBusy(true)
    try {
      await onSubmit(reason.trim())
      setReason('')
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Отклонить заявку</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Причина отказа обязательна. Студент увидит её в уведомлении.
        </p>
        <Textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Например, требуется опыт работы с Revit"
          rows={4}
        />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Отмена
          </Button>
          <Button onClick={submit} disabled={busy || reason.trim().length < 3}>
            {busy ? 'Отправка…' : 'Отклонить'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
