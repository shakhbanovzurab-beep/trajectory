import { useReducer, useState } from 'react'
import { ShieldCheck, FileText, Mail, ChevronDown } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import {
  internshipsApi,
  InternshipAgreement,
  InternshipHandshake,
} from '@/src/lib/internshipsApi'

interface Props {
  agreement: InternshipAgreement
  party: 'student' | 'company'
  handshakes: InternshipHandshake[]
  userEmail: string
  onSigned: (hs: InternshipHandshake) => void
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
    case 'next':
      return { ...s, step: a.step, error: '', loading: false }
    case 'otp':
      return { ...s, otp: a.v, error: '' }
    case 'loading':
      return { ...s, loading: a.v }
    case 'error':
      return { ...s, error: a.msg, loading: false }
    default:
      return s
  }
}

interface SignedBadgeProps {
  hs: InternshipHandshake
  otherSigned: boolean
}

function SignedBadge({ hs, otherSigned }: SignedBadgeProps) {
  const [open, setOpen] = useState(false)
  const date = new Date(hs.accepted_at).toLocaleDateString('ru')
  return (
    <div className="rounded-md border border-emerald-500/30 bg-emerald-500/5">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-2 px-3 py-2 text-left"
      >
        <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
        <span className="text-sm font-medium text-emerald-500">
          НЭП подписана · {date}
        </span>
        {!otherSigned && (
          <span className="text-[11px] text-muted-foreground">
            Ждём вторую сторону
          </span>
        )}
        <ChevronDown
          className={`w-3.5 h-3.5 ml-auto text-muted-foreground transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>
      {open && (
        <div className="px-3 pb-2.5 space-y-0.5 border-t border-emerald-500/20">
          {hs.signer_name && (
            <p className="text-[11px] text-muted-foreground pt-2">
              Подписал(а): {hs.signer_name}
            </p>
          )}
          {hs.document_hash && (
            <p className="font-mono text-[10px] text-muted-foreground break-all">
              SHA-256: {hs.document_hash}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export default function InternshipHandshakeBanner({
  agreement,
  party,
  handshakes,
  userEmail,
  onSigned,
}: Props) {
  const [state, dispatch] = useReducer(reducer, {
    step: 'preview',
    otp: '',
    loading: false,
    error: '',
  })
  const myHandshake = handshakes.find((h) => h.party === party)
  const otherSigned = handshakes.some((h) => h.party !== party)

  if (myHandshake) {
    return <SignedBadge hs={myHandshake} otherSigned={otherSigned} />
  }

  async function sendOtp() {
    dispatch({ type: 'loading', v: true })
    try {
      await internshipsApi.requestHandshakeOtp(agreement.id)
      dispatch({ type: 'next', step: 'otp' })
      toast.success(`Код отправлен на ${userEmail}`)
    } catch (e) {
      dispatch({
        type: 'error',
        msg: e instanceof Error ? e.message : 'Ошибка отправки кода',
      })
    }
  }

  async function submitOtp(e: React.FormEvent) {
    e.preventDefault()
    dispatch({ type: 'loading', v: true })
    try {
      const hs = await internshipsApi.signHandshake(agreement.id, state.otp)
      toast.success('Соглашение подписано (НЭП)')
      onSigned(hs)
    } catch (e) {
      dispatch({
        type: 'error',
        msg: e instanceof Error ? e.message : 'Ошибка подписания',
      })
    }
  }

  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10 p-4 space-y-3">
      <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
        <FileText className="w-4 h-4" />
        <p className="text-sm font-medium">
          Цифровое рукопожатие — НЭП (ФЗ-63 ст. 5 ч. 3)
        </p>
      </div>

      {state.step === 'preview' && (
        <>
          <div className="rounded border bg-white dark:bg-card p-3 text-xs text-muted-foreground space-y-1 leading-relaxed">
            <p>
              <span className="font-medium text-foreground">Стажировка:</span>{' '}
              {new Date(agreement.starts_at).toLocaleDateString('ru')} —{' '}
              {new Date(agreement.ends_at).toLocaleDateString('ru')}
            </p>
            <p>
              <span className="font-medium text-foreground">Условия:</span>{' '}
              {agreement.payment_kind === 'paid'
                ? `оплачиваемая (${agreement.payment_amount ?? '—'} ${agreement.currency})`
                : 'неоплачиваемая'}
            </p>
            <p className="pt-1 border-t">
              Подписывая документ, вы подтверждаете согласие с условиями
              стажировки. Подпись является НЭП по ФЗ-63 и равнозначна
              собственноручной.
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
          <p className="text-xs text-amber-700 dark:text-amber-400">
            Код отправлен на <strong>{userEmail}</strong> · действует 10 минут
          </p>
          <div className="flex gap-2 items-center">
            <Input
              value={state.otp}
              onChange={(e) =>
                dispatch({
                  type: 'otp',
                  v: e.target.value.replace(/\D/g, '').slice(0, 6),
                })
              }
              placeholder="000000"
              className="w-32 font-mono text-center text-lg tracking-widest"
              maxLength={6}
              inputMode="numeric"
              autoFocus
            />
            <Button
              type="submit"
              size="sm"
              disabled={state.otp.length < 6 || state.loading}
            >
              <ShieldCheck className="w-4 h-4 mr-1" />
              {state.loading ? 'Подписание…' : 'Подписать'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={sendOtp}
              disabled={state.loading}
            >
              Повторить
            </Button>
          </div>
        </form>
      )}

      {state.error && <p className="text-xs text-destructive">{state.error}</p>}
    </div>
  )
}
