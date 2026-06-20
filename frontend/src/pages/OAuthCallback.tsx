import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom'
import { api } from '@/src/lib/api'
import { mapAuthError } from '@/src/lib/authErrors'
import { useAppStore } from '@/src/lib/store'
import { Skeleton } from '@/src/components/ui/skeleton'
import { Card, CardContent } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { FileText, Check, ArrowRight, Link } from 'lucide-react'

interface HHResume {
  id: string
  title: string
  url: string
}

const _TG_MAX_PAYLOAD = 4096
const _TG_ALLOWED_KEYS = new Set([
  'id', 'auth_date', 'hash', 'first_name', 'last_name',
  'username', 'photo_url',
])

function _validateTgData(data: unknown): Record<string, any> | null {
  if (!data || typeof data !== 'object') return null
  const obj = data as Record<string, unknown>
  if (typeof obj.id !== 'number' && typeof obj.id !== 'string') return null
  if (obj.hash !== undefined && typeof obj.hash !== 'string') return null
  if (obj.auth_date !== undefined && typeof obj.auth_date !== 'number' && typeof obj.auth_date !== 'string') return null
  const out: Record<string, any> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (!_TG_ALLOWED_KEYS.has(k)) continue
    if (typeof v === 'string' && v.length > 512) return null
    out[k] = v
  }
  return out
}

function parseTelegramHash(hash: string): Record<string, any> | null {
  const raw = hash.replace(/^#/, '')
  if (raw.length > _TG_MAX_PAYLOAD) return null
  const params = new URLSearchParams(raw)
  const tgResult = params.get('tgAuthResult')
  if (tgResult) {
    if (tgResult.length > _TG_MAX_PAYLOAD) return null
    try {
      return _validateTgData(JSON.parse(atob(tgResult)))
    } catch {
      return null
    }
  }
  const data: Record<string, any> = {}
  params.forEach((value, key) => {
    if (!_TG_ALLOWED_KEYS.has(key)) return
    data[key] = key === 'id' || key === 'auth_date' ? Number(value) : value
  })
  return data.id ? _validateTgData(data) : null
}

function ResumeSelector({
  resumes,
  hhAccessToken,
  onDone,
  ru,
}: {
  resumes: HHResume[]
  hhAccessToken: string
  onDone: () => void
  ru: boolean
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const { setUser } = useAppStore()

  const handleImport = async () => {
    if (!selectedId) return
    setImporting(true)
    try {
      const updatedUser = await api.hhImportResume(hhAccessToken, selectedId)
      setUser(updatedUser)
    } catch {
      // Silent fail
    }
    onDone()
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md space-y-4">
        <div className="text-center space-y-2">
          <h2 className="text-xl font-semibold">
            {ru ? 'Импорт резюме с hh.ru' : 'Import resume from hh.ru'}
          </h2>
          <p className="text-sm text-muted-foreground">
            {ru ? 'Выберите резюме для загрузки в «Траекторию»' : 'Select a resume to import into Trajectory'}
          </p>
        </div>

        <div className="space-y-2">
          {resumes.map((r) => (
            <Card
              key={r.id}
              className={`cursor-pointer transition-all ${
                selectedId === r.id
                  ? 'ring-2 ring-primary bg-primary/5'
                  : 'hover:bg-accent'
              }`}
              onClick={() => setSelectedId(r.id)}
            >
              <CardContent className="flex items-center gap-3 py-3">
                <FileText className={`size-5 shrink-0 ${
                  selectedId === r.id ? 'text-primary' : 'text-muted-foreground'
                }`} />
                <span className="flex-1 text-sm font-medium truncate">
                  {r.title || (ru ? 'Без названия' : 'Untitled')}
                </span>
                {selectedId === r.id && (
                  <Check className="size-5 text-primary shrink-0" />
                )}
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="flex gap-2">
          <Button
            className="flex-1 gap-2"
            disabled={!selectedId || importing}
            onClick={handleImport}
          >
            {importing ? (ru ? 'Загрузка...' : 'Loading...') : (ru ? 'Импортировать' : 'Import')}
          </Button>
          <Button
            variant="ghost"
            className="gap-1"
            onClick={onDone}
          >
            {ru ? 'Пропустить' : 'Skip'} <ArrowRight className="size-4" />
          </Button>
        </div>
      </div>
    </div>
  )
}

function ResumeUrlImport({
  hhAccessToken,
  resumesCount,
  onDone,
  ru,
}: {
  hhAccessToken: string
  resumesCount: number
  onDone: () => void
  ru: boolean
}) {
  const [url, setUrl] = useState('')
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState('')
  const { setUser } = useAppStore()

  const handleImport = async () => {
    if (!url.trim()) return
    setImporting(true)
    setError('')
    try {
      const updatedUser = await api.hhImportResume(hhAccessToken, url.trim())
      setUser(updatedUser)
      onDone()
    } catch (e: any) {
      setError(e.message || (ru ? 'Не удалось загрузить резюме' : 'Failed to load resume'))
      setImporting(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md space-y-4">
        <div className="text-center space-y-2">
          <h2 className="text-xl font-semibold">
            {ru ? 'Импорт резюме с hh.ru' : 'Import resume from hh.ru'}
          </h2>
          <p className="text-sm text-muted-foreground">
            {ru
              ? `У вас ${resumesCount} ${resumesCount === 1 ? 'резюме' : 'резюме'} на hh.ru. Вставьте ссылку на резюме, которое хотите загрузить.`
              : `You have ${resumesCount} ${resumesCount === 1 ? 'resume' : 'resumes'} on hh.ru. Paste the link to the resume you want to import.`
            }
          </p>
        </div>

        <div className="space-y-3">
          <div className="relative">
            <Link className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <input aria-label="https://hh.ru/resume/abc123..."
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://hh.ru/resume/abc123..."
              className="w-full pl-10 pr-4 py-2.5 rounded-lg border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <p className="text-xs text-muted-foreground">
            {ru
              ? 'Откройте hh.ru, перейдите в раздел "Мои резюме" и скопируйте ссылку'
              : 'Open hh.ru, go to "My resumes" and copy the link'
            }
          </p>
        </div>

        <div className="flex gap-2">
          <Button
            className="flex-1"
            disabled={!url.trim() || importing}
            onClick={handleImport}
          >
            {importing ? (ru ? 'Загрузка...' : 'Loading...') : (ru ? 'Импортировать' : 'Import')}
          </Button>
          <Button
            variant="ghost"
            className="gap-1"
            onClick={onDone}
          >
            {ru ? 'Пропустить' : 'Skip'} <ArrowRight className="size-4" />
          </Button>
        </div>
      </div>
    </div>
  )
}

export default function OAuthCallback({ provider }: { provider: 'hh' | 'telegram' }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const { setAuth, language } = useAppStore()
  const ru = language === 'ru'
  const [error, setError] = useState<string | null>(null)

  // hh.ru resume state
  const [hh, setHh] = useState({
    resumes: null as HHResume[] | null,
    accessToken: '',
    resumesCount: 0,
    showUrlImport: false,
    userReady: null as { is_admin?: boolean; is_employer?: boolean; onboarding?: any } | null,
  })

  const navigateToApp = (user: { is_admin?: boolean; is_employer?: boolean; onboarding?: any }) => {
    if (user.is_admin) navigate('/admin', { replace: true })
    else if (user.is_employer) navigate('/employer', { replace: true })
    else navigate(user.onboarding ? '/dashboard' : '/onboarding', { replace: true })
  }

  // react-doctor-disable-next-line react-doctor/no-cascading-set-state
  useEffect(() => {
    const readPendingConsent = (): boolean => {
      try {
        const raw = sessionStorage.getItem('pending_oauth_consent:v1')
        if (!raw) return false
        sessionStorage.removeItem('pending_oauth_consent:v1')
        const parsed = JSON.parse(raw)
        return Boolean(parsed?.accept_marketing)
      } catch {
        return false
      }
    }
    const authenticate = async () => {
      try {
        if (provider === 'hh') {
          const code = searchParams.get('code')
          if (!code) {
            setError(mapAuthError('No authorization code received', language))
            return
          }
          const acceptMarketing = readPendingConsent()
          const data = await api.hhCallback(code, acceptMarketing)
          localStorage.setItem('auth_token', data.access_token)
          if (data.refresh_token) localStorage.setItem('refresh_token', data.refresh_token)
          const user = await api.getMe()
          setAuth(data.access_token, user, data.refresh_token)

          // If API returned resume list — show selector
          if (data.resumes && data.resumes.length > 0 && !user.resume_filename) {
            setHh(s => ({ ...s, resumes: data.resumes, accessToken: data.hh_access_token, userReady: user }))
            return
          }

          // If user has resumes on hh.ru but we couldn't list them — show URL input
          if (data.resumes_count > 0 && !user.resume_filename) {
            setHh(s => ({ ...s, accessToken: data.hh_access_token, resumesCount: data.resumes_count, showUrlImport: true, userReady: user }))
            return
          }

          navigateToApp(user)
        } else {
          // Telegram
          let tgData: Record<string, any> | null = null

          if (searchParams.get('id') && searchParams.get('hash')) {
            tgData = {}
            searchParams.forEach((value, key) => {
              tgData![key] = key === 'id' || key === 'auth_date' ? Number(value) : value
            })
          }
          if (!tgData && location.hash) {
            tgData = parseTelegramHash(location.hash)
          }
          if (!tgData && window.location.hash) {
            tgData = parseTelegramHash(window.location.hash)
          }
          if (!tgData || !tgData.id || !tgData.hash) {
            setError(mapAuthError('No Telegram auth data received', language))
            return
          }

          const acceptMarketingTg = readPendingConsent()
          const tokenData = await api.telegramCallback(tgData, acceptMarketingTg)
          localStorage.setItem('auth_token', tokenData.access_token)
          if (tokenData.refresh_token) localStorage.setItem('refresh_token', tokenData.refresh_token)
          const user = await api.getMe()
          setAuth(tokenData.access_token, user, tokenData.refresh_token)
          navigateToApp(user)
        }
      } catch (err: any) {
        setError(mapAuthError(err, language))
      }
    }

    // react-doctor-disable-next-line react-doctor/no-initialize-state -- async/derived server data or DOM measurement, not statically initialisable
    authenticate()
  // react-doctor-disable-next-line react-doctor/exhaustive-deps -- intentional effect (data load / livekit / auth / media / mount-only)
  }, [])

  // Show resume list selector
  if (hh.resumes && hh.userReady) {
    return (
      <ResumeSelector
        resumes={hh.resumes}
        hhAccessToken={hh.accessToken}
        onDone={() => navigateToApp(hh.userReady!)}
        ru={ru}
      />
    )
  }

  // Show URL import (fallback when /resumes/mine is forbidden)
  if (hh.showUrlImport && hh.userReady) {
    return (
      <ResumeUrlImport
        hhAccessToken={hh.accessToken}
        resumesCount={hh.resumesCount}
        onDone={() => navigateToApp(hh.userReady!)}
        ru={ru}
      />
    )
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="text-center space-y-4">
          <p className="text-destructive text-lg">{error}</p>
          <button type="button"
            onClick={() => navigate('/login')}
            className="text-primary hover:underline"
          >
            {ru ? 'Вернуться на страницу входа' : 'Back to login'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="space-y-4 w-64">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-4 w-3/4 mx-auto" />
      </div>
    </div>
  )
}
