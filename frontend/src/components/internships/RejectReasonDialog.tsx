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
import { useTr } from '@/src/lib/internshipsT'

interface Props {
  open: boolean
  onClose: () => void
  onSubmit: (reason: string) => Promise<void>
}

export default function RejectReasonDialog({ open, onClose, onSubmit }: Props) {
  const t = useTr()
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
          <DialogTitle>{t('dlg_reject_title')}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">{t('dlg_reject_placeholder')}</p>
        <Textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={t('dlg_reject_placeholder')}
          rows={4}
        />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {t('btn_cancel')}
          </Button>
          <Button onClick={submit} disabled={busy || reason.trim().length < 3}>
            {busy ? '…' : t('btn_reject')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
