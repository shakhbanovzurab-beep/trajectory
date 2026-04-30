import { useState } from 'react'
import { Button } from '@/src/components/ui/button'
import { ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { sideJobApi, SideJobHandshake } from '@/src/lib/sideJobApi'

interface Props {
  jobId: string
  party: 'employer' | 'student'
  handshakes: SideJobHandshake[]
  onSigned: (hs: SideJobHandshake) => void
}

export default function HandshakeBanner({ jobId, party, handshakes, onSigned }: Props) {
  const [loading, setLoading] = useState(false)

  const myHandshake = handshakes.find(h => h.party === party)
  const otherParty = party === 'employer' ? 'student' : 'employer'
  const otherSigned = handshakes.some(h => h.party === otherParty)

  if (myHandshake) {
    return (
      <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800 flex items-center gap-2">
        <ShieldCheck className="w-4 h-4" />
        <span>Вы подписали соглашение {new Date(myHandshake.accepted_at).toLocaleDateString('ru')}</span>
        {!otherSigned && <span className="ml-2 text-muted-foreground">· Ожидаем подпись второй стороны</span>}
      </div>
    )
  }

  const sign = async () => {
    setLoading(true)
    try {
      const hs = await sideJobApi.handshake(jobId)
      toast.success('Соглашение подписано')
      onSigned(hs)
    } catch {
      toast.error('Не удалось подписать')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-3">
      <p className="text-sm font-medium text-amber-900">Необходимо цифровое рукопожатие</p>
      <p className="text-xs text-amber-700">
        Стороны договорились о выполнении подработки на указанных условиях.
        Нажимая «Подписать», вы фиксируете своё согласие с привязкой к IP-адресу.
      </p>
      <Button size="sm" onClick={sign} disabled={loading}>
        <ShieldCheck className="w-4 h-4 mr-1" />
        Подписать соглашение
      </Button>
    </div>
  )
}
