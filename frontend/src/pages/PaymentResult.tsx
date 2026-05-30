import { useSearchParams, useNavigate } from 'react-router-dom'
import { CheckCircle2, XCircle, Loader2 } from 'lucide-react'
import { useEffect, useReducer } from 'react'
import { useAppStore } from '@/src/lib/store'
import { api } from '@/src/lib/api'
import { Button } from '@/src/components/ui/button'
import type { UserProfile } from '@/src/lib/api'

type Status = 'loading' | 'activated' | 'pending' | 'failed'

type Action =
  | { type: 'ACTIVATED'; profile: UserProfile }
  | { type: 'PENDING' }
  | { type: 'FAILED' }

interface State { status: Status; profile: UserProfile | null }

function reducer(s: State, a: Action): State {
  if (a.type === 'ACTIVATED') return { status: 'activated', profile: a.profile }
  if (a.type === 'PENDING') return { status: 'pending', profile: null }
  return { status: 'failed', profile: null }
}

const POLL_INTERVAL_MS = 2000
const POLL_MAX_ATTEMPTS = 8

export default function PaymentResult() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { setUser } = useAppStore()
  const [state, dispatch] = useReducer(reducer, { status: 'loading', profile: null })

  const result = searchParams.get('result')

  useEffect(() => {
    if (result === 'fail') { dispatch({ type: 'FAILED' }); return }

    let attempts = 0
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | null = null

    const poll = () => {
      api.getMe().then((profile) => {
        if (cancelled) return
        if (profile.subscription_plan === 'pro') {
          setUser(profile)
          dispatch({ type: 'ACTIVATED', profile })
        } else if (attempts < POLL_MAX_ATTEMPTS) {
          attempts += 1
          timer = setTimeout(poll, POLL_INTERVAL_MS)
        } else {
          dispatch({ type: 'PENDING' })
        }
      }).catch(() => { if (!cancelled) dispatch({ type: 'PENDING' }) })
    }

    poll()
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [result, setUser])

  if (state.status === 'loading') {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Loader2 className="size-10 animate-spin text-primary" />
        <p className="text-muted-foreground">Активируем подписку…</p>
      </div>
    )
  }

  if (state.status === 'activated' || state.status === 'pending') {
    return (
      <div className="max-w-md mx-auto py-24 text-center space-y-4">
        <CheckCircle2 className="size-14 text-emerald-500 mx-auto" />
        <h1 className="text-2xl font-bold">Оплата прошла успешно!</h1>
        <p className="text-muted-foreground">
          {state.status === 'activated'
            ? 'Подписка Pro активна. Все функции платформы открыты.'
            : 'Платёж получен. Подписка активируется в течение нескольких минут.'}
        </p>
        <Button onClick={() => navigate('/dashboard')}>На главную</Button>
      </div>
    )
  }

  return (
    <div className="max-w-md mx-auto py-24 text-center space-y-4">
      <XCircle className="size-14 text-red-500 mx-auto" />
      <h1 className="text-2xl font-bold">Оплата не завершена</h1>
      <p className="text-muted-foreground">Платёж был отменён или произошла ошибка. Попробуйте ещё раз.</p>
      <div className="flex gap-3 justify-center">
        <Button variant="outline" onClick={() => navigate('/dashboard')}>На главную</Button>
        <Button onClick={() => navigate('/upgrade')}>Попробовать снова</Button>
      </div>
    </div>
  )
}
