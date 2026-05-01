import { useReducer } from 'react'
import { ShieldCheck, FileText, Mail } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { toast } from 'sonner'
import { sideJobApi, SideJob, SideJobHandshake } from '@/src/lib/sideJobApi'

interface Props {
  jobId: string
  party: 'employer' | 'student'
  handshakes: SideJobHandshake[]
  onSigned: (hs: SideJobHandshake) => void
  job: SideJob
  userEmail: string
}

type Step = 'preview' | 'otp'
type State = { step: Step; otp: string; loading: boolean; error: string }
type Action =
  | { type: 'next'; step: Step }
  | { type: 'otp'; v: string }
  | { type: 'loading'; v: boolean }
  | { type: 'error'; msg: string }

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'next': return { ...s, step: a.step, error: '', loading: false }
    case 'otp': return { ...s, otp: a.v, error: '' }
    case 'loading': return { ...s, loading: a.v }
    case 'error': return { ...s, error: a.msg, loading: false }
    default: return s
  }
}

interface SignedBadgeProps { hs: SideJobHandshake; otherSigned: boolean }

function SignedBadge({ hs, otherSigned }: SignedBadgeProps) {
  return (
    <div className="rounded-lg border border-green-200 bg-green-50 p-4 space-y-1">
      <div className="flex items-center gap-2 text-green-800">
        <ShieldCheck className="w-4 h-4" />
        <span className="text-sm font-medium">
          НЭП подписана · {new Date(hs.accepted_at).toLocaleDateString('ru')}
        </span>
        {!otherSigned && (
          <span className="ml-auto text-xs text-muted-foreground">Ожидаем вторую сторону</span>
        )}
      </div>
      {hs.document_hash && (
        <p className="font-mono text-xs text-muted-foreground break-all">
          SHA-256: {hs.document_hash}
        </p>
      )}
      {hs.signer_name && (
        <p className="text-xs text-muted-foreground">Подписал(а): {hs.signer_name}</p>
      )}
    </div>
  )
}

export default function HandshakeBanner({ jobId, party, handshakes, onSigned, job, userEmail }: Props) {
  const [state, dispatch] = useReducer(reducer, { step: 'preview', otp: '', loading: false, error: '' })

  const myHandshake = handshakes.find(h => h.party === party)
  const otherSigned = handshakes.some(h => h.party !== party)

  if (myHandshake) return <SignedBadge hs={myHandshake} otherSigned={otherSigned} />

  async function sendOtp() {
    dispatch({ type: 'loading', v: true })
    try {
      await sideJobApi.requestOtp(jobId)
      dispatch({ type: 'next', step: 'otp' })
      toast.success(`Код отправлен на ${userEmail}`)
    } catch (e) {
      dispatch({ type: 'error', msg: e instanceof Error ? e.message : 'Ошибка отправки кода' })
    }
  }

  async function submitOtp(e: React.FormEvent) {
    e.preventDefault()
    dispatch({ type: 'loading', v: true })
    try {
      const hs = await sideJobApi.handshake(jobId, state.otp)
      toast.success('Соглашение подписано (НЭП)')
      onSigned(hs)
    } catch (e) {
      dispatch({ type: 'error', msg: e instanceof Error ? e.message : 'Ошибка подписания' })
    }
  }

  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-3">
      <div className="flex items-center gap-2 text-amber-900">
        <FileText className="w-4 h-4" />
        <p className="text-sm font-medium">Цифровое рукопожатие — НЭП (ФЗ-63 ст. 5 ч. 3)</p>
      </div>

      {state.step === 'preview' && (
        <>
          <div className="rounded border bg-white p-3 text-xs text-muted-foreground space-y-1 leading-relaxed">
            <p><span className="font-medium text-foreground">Подработка:</span> {job.title}</p>
            {job.deadline && (
              <p>
                <span className="font-medium text-foreground">Дедлайн:</span>{' '}
                {new Date(job.deadline).toLocaleDateString('ru')}
              </p>
            )}
            <p className="pt-1 border-t">
              Подписывая документ, вы подтверждаете согласие с условиями задания.
              Подпись является НЭП по ФЗ-63 и равнозначна собственноручной согласно
              Пользовательскому соглашению платформы.
            </p>
          </div>
          <Button size="sm" onClick={sendOtp} disabled={state.loading}>
            <Mail className="w-4 h-4 mr-1" />
            {state.loading ? 'Отправка…' : 'Получить код на почту'}
          </Button>
        </>
      )}

      {state.step === 'otp' && (
        <form onSubmit={submitOtp} className="space-y-2">
          <p className="text-xs text-amber-700">
            Код отправлен на <strong>{userEmail}</strong> · действует 10 минут
          </p>
          <div className="flex gap-2 items-center">
            <Input
              value={state.otp}
              onChange={e => dispatch({ type: 'otp', v: e.target.value.replace(/\D/g, '').slice(0, 6) })}
              placeholder="000000"
              className="w-32 font-mono text-center text-lg tracking-widest"
              maxLength={6}
              inputMode="numeric"
              autoFocus
            />
            <Button type="submit" size="sm" disabled={state.otp.length < 6 || state.loading}>
              <ShieldCheck className="w-4 h-4 mr-1" />
              {state.loading ? 'Подписание…' : 'Подписать'}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={sendOtp} disabled={state.loading}>
              Повторить
            </Button>
          </div>
        </form>
      )}

      {state.error && <p className="text-xs text-destructive">{state.error}</p>}
    </div>
  )
}
