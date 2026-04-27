import { useEffect, useReducer } from 'react'
import {
  Copy, GitBranch, Loader2, CheckCircle2, XCircle, RefreshCw, ExternalLink,
  Github,
} from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { learnExtApi, type GitRepoInfo, type GitVerifyResult } from '@/src/lib/learnApiExt'
import { toast } from 'sonner'

interface State {
  githubConnected: boolean | null
  githubLogin: string | null
  repo: GitRepoInfo & { html_url?: string } | null
  loading: boolean
  verifying: boolean
  result: GitVerifyResult | null
}

type Action =
  | { type: 'connection'; connected: boolean; login: string | null }
  | { type: 'loading' }
  | { type: 'init'; repo: GitRepoInfo & { html_url?: string } }
  | { type: 'verifying' }
  | { type: 'verified'; result: GitVerifyResult }
  | { type: 'idle' }

const _initial: State = {
  githubConnected: null, githubLogin: null, repo: null,
  loading: false, verifying: false, result: null,
}

function _reduce(state: State, action: Action): State {
  switch (action.type) {
    case 'connection':
      return { ...state, githubConnected: action.connected, githubLogin: action.login }
    case 'loading': return { ...state, loading: true }
    case 'init': return { ...state, repo: action.repo, loading: false }
    case 'verifying': return { ...state, verifying: true }
    case 'verified': return { ...state, result: action.result, verifying: false }
    case 'idle': return { ...state, loading: false, verifying: false }
  }
}

async function _fetchGithubStatus(): Promise<{ connected: boolean; github_login?: string }> {
  const token = localStorage.getItem('auth_token') ?? ''
  const res = await fetch('/api/learn/github/status', {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new Error('status')
  return res.json()
}

async function _startGithubAuth(): Promise<string> {
  const token = localStorage.getItem('auth_token') ?? ''
  const returnTo = window.location.pathname + window.location.search
  const params = new URLSearchParams({ return_to: returnTo })
  const res = await fetch(
    `/api/integrations/oauth/github/authorize?${params}`,
    { headers: { Authorization: `Bearer ${token}` } },
  )
  if (!res.ok) throw new Error(`${res.status}`)
  const data = await res.json() as { authorize_url: string }
  return data.authorize_url
}

interface Props {
  stepId: number
  instructions: string | null
}

export default function GitTaskStep({ stepId, instructions }: Props) {
  const [state, dispatch] = useReducer(_reduce, _initial)

  useEffect(() => {
    (async () => {
      try {
        const s = await _fetchGithubStatus()
        dispatch({
          type: 'connection',
          connected: s.connected, login: s.github_login ?? null,
        })
      } catch {
        dispatch({ type: 'connection', connected: false, login: null })
      }
    })()
  }, [])

  const connectGitHub = async () => {
    try {
      const url = await _startGithubAuth()
      window.location.href = url
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Не удалось начать авторизацию')
    }
  }

  const init = async () => {
    dispatch({ type: 'loading' })
    try {
      const repo = await learnExtApi.gitInit(stepId)
      dispatch({ type: 'init', repo })
    } catch (e) {
      dispatch({ type: 'idle' })
      toast.error(e instanceof Error ? e.message : 'Ошибка создания репозитория')
    }
  }

  const verify = async () => {
    dispatch({ type: 'verifying' })
    try {
      const result = await learnExtApi.gitVerify(stepId)
      dispatch({ type: 'verified', result })
      if (result.ok) toast.success('Все проверки пройдены')
    } catch (e) {
      dispatch({ type: 'idle' })
      toast.error(e instanceof Error ? e.message : 'Проверка не выполнилась')
    }
  }

  const reset = async () => {
    if (!confirm('Удалить ваш репозиторий на GitHub и начать заново?')) return
    try {
      await learnExtApi.gitReset(stepId)
      dispatch({ type: 'idle' })
      toast.success('Репозиторий удалён')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка сброса')
    }
  }

  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text)
    toast.success('Скопировано')
  }

  if (state.githubConnected === null) {
    return (
      <div className="p-4 text-sm text-muted-foreground">Проверяем подключение к GitHub…</div>
    )
  }

  if (state.githubConnected === false) {
    return (
      <div className="space-y-4 rounded-lg border border-border p-4">
        {instructions && (
          <div className="rounded-md bg-muted/30 p-3 text-sm whitespace-pre-wrap">
            {instructions}
          </div>
        )}
        <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3
          text-sm space-y-2">
          <p className="font-medium">Для решения задачи нужно подключить GitHub.</p>
          <p className="text-xs text-muted-foreground">
            Репозиторий будет создан в вашем аккаунте — после курса он останется
            у вас в портфолио.
          </p>
        </div>
        <Button onClick={connectGitHub}>
          <Github className="w-4 h-4 mr-2" />
          Подключить GitHub
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-4 rounded-lg border border-border p-4">
      {instructions && (
        <div className="rounded-md bg-muted/30 p-3 text-sm whitespace-pre-wrap">
          {instructions}
        </div>
      )}

      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Github className="w-3.5 h-3.5" />
        Подключено: <code className="font-mono">{state.githubLogin}</code>
      </div>

      {!state.repo ? (
        <Button onClick={init} disabled={state.loading}>
          {state.loading ? (
            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
          ) : (
            <GitBranch className="w-4 h-4 mr-2" />
          )}
          Создать репозиторий на моём GitHub
        </Button>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <code className="flex-1 font-mono text-xs bg-background rounded px-2 py-1
              border border-border overflow-x-auto">
              git clone {state.repo.clone_url}
            </code>
            <Button size="sm" variant="outline"
              onClick={() => copy(`git clone ${state.repo!.clone_url}`)}>
              <Copy className="w-3.5 h-3.5" />
            </Button>
          </div>

          {state.repo.html_url && (
            <a href={state.repo.html_url} target="_blank" rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-sky-500 hover:underline">
              Открыть на GitHub <ExternalLink className="w-3 h-3" />
            </a>
          )}

          <div className="flex gap-2">
            <Button onClick={verify} disabled={state.verifying}>
              {state.verifying ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : null}
              Проверить решение
            </Button>
            <Button variant="ghost" onClick={reset} className="text-rose-500">
              <RefreshCw className="w-4 h-4 mr-2" /> Удалить репо
            </Button>
          </div>
        </div>
      )}

      {state.result && (
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-medium">
            {state.result.ok ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            ) : (
              <XCircle className="w-4 h-4 text-rose-500" />
            )}
            {state.result.ok ? 'Все проверки пройдены' : 'Часть проверок не пройдена'}
          </div>
          <ul className="space-y-1 text-sm">
            {state.result.checks.map((c) => (
              <li
                key={`${String(c.check)}-${String((c as Record<string, unknown>).target ?? (c as Record<string, unknown>).branch ?? (c as Record<string, unknown>).n ?? '')}`}
                className="flex items-start gap-2"
              >
                {c.ok ? (
                  <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 text-emerald-500 shrink-0" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 mt-0.5 text-rose-500 shrink-0" />
                )}
                <code className="text-xs text-muted-foreground">
                  {JSON.stringify(c)}
                </code>
              </li>
            ))}
          </ul>
          {state.result.hint && (
            <p className="text-xs text-rose-500">{state.result.hint}</p>
          )}
        </div>
      )}
    </div>
  )
}
