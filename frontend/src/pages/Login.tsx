import React, { useState, useRef, useEffect, useReducer } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Card, CardContent } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Mail, Lock, User, ArrowLeft, Sun, Moon, Briefcase, Search, AtSign, CheckCircle, XCircle, Loader2, Eye, EyeOff, Building2 } from 'lucide-react'
import { cn } from '@/src/lib/utils'
import { toast } from 'sonner'
import { api } from '@/src/lib/api'
import { mapAuthError } from '@/src/lib/authErrors'
import { useAppStore } from '@/src/lib/store'
import { useSeoMeta } from '@/src/hooks/useSeoMeta'
import { SmartCaptcha } from '@/src/components/SmartCaptcha'

type Step = 'auth' | 'verify' | 'forgot'
type Lang = 'ru' | 'en'
type Role = 'applicant' | 'employer'

// Whitelist the role hint coming from the URL to a known-safe value. Selecting
// "employer" only pre-selects the signup tab — the role is re-validated and
// assigned server-side on registration (employer accounts require INN check).
const validateRole = (raw: string | null): Role => (raw === 'employer' ? 'employer' : 'applicant')

const TG_BOT_ID = '8673796151'
const TG_WIDGET_SRC = 'https://oauth.telegram.org/js/telegram-login.js?5'

// Inject the Telegram Login library if it isn't already present, and wait
// until the script either loads (window.Telegram.Login becomes callable) or
// errors out (network/CSP). Resolves as fast as the browser allows — no
// artificial timeout.
function ensureTelegramWidget(): Promise<boolean> {
  if ((window as any).Telegram?.Login) return Promise.resolve(true)
  const existing = document.querySelector<HTMLScriptElement>(`script[src="${TG_WIDGET_SRC}"]`)
  const script = existing ?? Object.assign(document.createElement('script'), {
    src: TG_WIDGET_SRC,
    async: true,
  })
  if (!existing) document.head.appendChild(script)
  return new Promise<boolean>(resolve => {
    if ((window as any).Telegram?.Login) { resolve(true); return }
    script.addEventListener('load', () => resolve(Boolean((window as any).Telegram?.Login)), { once: true })
    script.addEventListener('error', () => resolve(false), { once: true })
  })
}

const T = {
  ru: {
    showPassword: 'Показать пароль',
    hidePassword: 'Скрыть пароль',
    enterName: 'Введите имя',
    passwordWeak: 'Пароль: минимум 8 символов, хотя бы одна буква и одна цифра',
    orContinueWith: 'или продолжить через',
    continueWithHH: 'Войти через hh.ru',
    continueWithTelegram: 'Войти через Telegram',
    codeSentTo: 'Код отправлен на',
    checking: 'Проверка...',
    confirm: 'Подтвердить',
    resendIn: (s: number) => `Отправить повторно через ${s}с`,
    resendCode: 'Отправить код повторно',
    back: 'Назад',
    namePlaceholder: 'ФИО',
    emailPlaceholder: 'Email или логин',
    emailOnlyPlaceholder: 'Email',
    passwordPlaceholder: 'Пароль',
    loading: 'Загрузка...',
    register: 'Зарегистрироваться',
    login: 'Войти',
    hasAccount: 'Уже есть аккаунт?',
    noAccount: 'Нет аккаунта?',
    codeConfirmation: (code: string) => `Код подтверждения: ${code}`,
    codeSentEmail: 'Код подтверждения отправлен на почту',
    signedIn: 'Вход выполнен',
    verifyFirst: 'Подтвердите email — введите код из письма',
    telegramUnavailable: 'Вход через Telegram сейчас недоступен. Попробуйте другой способ.',
    emailConfirmed: 'Email подтвержден!',
    codeSentAgain: 'Код отправлен повторно',
    enter6digit: 'Введите 6-значный код',
    forgotPassword: 'Забыли пароль?',
    forgotTitle: 'Сброс пароля',
    forgotDesc: 'Введите email, и мы отправим ссылку для сброса пароля',
    sendResetLink: 'Отправить ссылку',
    resetSent: 'Ссылка для сброса отправлена на почту',
    applicant: 'Соискатель',
    employer: 'Работодатель',
    lookingForJob: 'Ищу работу',
    hiringPeople: 'Ищу сотрудников',
    usernamePlaceholder: 'ivan_petrov',
    usernameHint: '3–30 символов, a-z, 0-9, _',
    usernameAvailable: 'Доступен',
    usernameTaken: 'Занят',
    usernameInvalid: 'Только a-z, 0-9, _, от 3 символов',
    legalIntro: 'Я ознакомлен(а) с ',
    legalLinkPrivacy: 'политикой',
    legalComma: ', ',
    legalLinkTerms: 'офертой',
    legalAndGive: ' и даю ',
    legalLinkConsent: 'согласие',
    legalTail: ' на обработку персональных данных',
    legalMarketingIntro: 'Я даю ',
    legalMarketingLink: 'согласие',
    legalMarketingTail: ' на получение информационных рассылок',
    legalMustAccept: 'Для регистрации необходимо принять Политику',
    oauthModalTitle: 'Подтвердите согласие',
    oauthModalSubtitle: 'Перед продолжением подтвердите согласия',
    oauthModalContinue: 'Продолжить',
    oauthModalCancel: 'Отмена',
  },
  en: {
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    enterName: 'Enter your name',
    passwordWeak: 'Password: at least 8 characters, including a letter and a digit',
    codeSentTo: 'Code sent to',
    checking: 'Verifying...',
    confirm: 'Confirm',
    resendIn: (s: number) => `Resend in ${s}s`,
    resendCode: 'Resend code',
    back: 'Back',
    namePlaceholder: 'Full name',
    emailPlaceholder: 'Email or login',
    emailOnlyPlaceholder: 'Email',
    passwordPlaceholder: 'Password',
    loading: 'Loading...',
    register: 'Sign up',
    login: 'Sign in',
    hasAccount: 'Already have an account?',
    noAccount: "Don't have an account?",
    codeConfirmation: (code: string) => `Verification code: ${code}`,
    codeSentEmail: 'Verification code sent to your email',
    signedIn: 'Signed in',
    verifyFirst: 'Please verify your email — enter the code from the email',
    telegramUnavailable: 'Telegram sign-in is unavailable right now. Try another method.',
    emailConfirmed: 'Email confirmed!',
    codeSentAgain: 'Code resent',
    enter6digit: 'Enter 6-digit code',
    forgotPassword: 'Forgot password?',
    forgotTitle: 'Reset password',
    forgotDesc: 'Enter your email and we will send a reset link',
    sendResetLink: 'Send reset link',
    resetSent: 'Reset link sent to your email',
    applicant: 'Applicant',
    employer: 'Employer',
    lookingForJob: 'Looking for a job',
    hiringPeople: 'Hiring people',
    orContinueWith: 'or continue with',
    continueWithHH: 'Sign in with hh.ru',
    continueWithTelegram: 'Sign in with Telegram',
    usernamePlaceholder: 'ivan_petrov',
    usernameHint: '3–30 chars, a-z, 0-9, _',
    usernameAvailable: 'Available',
    usernameTaken: 'Already taken',
    usernameInvalid: 'Only a-z, 0-9, _, min 3 chars',
    legalIntro: 'I have read the ',
    legalLinkPrivacy: 'policy',
    legalComma: ', ',
    legalLinkTerms: 'offer',
    legalAndGive: ' and give my ',
    legalLinkConsent: 'consent',
    legalTail: ' to the processing of personal data',
    legalMarketingIntro: 'I give my ',
    legalMarketingLink: 'consent',
    legalMarketingTail: ' to receive informational communications',
    legalMustAccept: 'You must accept the Privacy Policy to register',
    oauthModalTitle: 'Confirm consent',
    oauthModalSubtitle: 'Please confirm your consent before continuing',
    oauthModalContinue: 'Continue',
    oauthModalCancel: 'Cancel',
  },
}

const CODE_KEYS = ['c0', 'c1', 'c2', 'c3', 'c4', 'c5'] as const

export default function Login() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { setAuth, theme, setTheme } = useAppStore()
  const [st, setSt] = useState(() => {
    const initialRole: Role = validateRole(searchParams.get('role'))
    return {
      isRegister: searchParams.get('register') === 'true', step: 'auth' as Step, loading: false,
      email: '', password: '', name: '', username: '', role: initialRole, inn: '',
      code: ['', '', '', '', '', ''], resendTimer: 0,
      lang: ((localStorage.getItem('trajectory-lang') as Lang) || 'ru') as Lang,
      acceptLegal: false, acceptMarketing: false, showPassword: false,
    }
  })
  const { isRegister, step, loading, email, password, name, username, role, inn, code, resendTimer, lang, acceptLegal, acceptMarketing, showPassword } = st
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const [captchaResetTick, setCaptchaResetTick] = useState(0)
  const resetCaptcha = () => setCaptchaResetTick(n => n + 1)
  useSeoMeta({
    title: lang === 'en'
      ? 'Sign in to Trajectory — EdTech platform for construction careers'
      : 'Войти в Траекторию — EdTech-платформа карьеры в строительной отрасли',
    description: lang === 'en'
      ? 'Sign in to Trajectory: AI career navigator for construction-major students, internships and entry-level jobs across Russia. Free for students.'
      : 'Войдите в Траекторию — AI-навигатор карьеры для студентов строительных направлений, стажировки и вакансии по всей России. Бесплатно для студентов.',
    canonical: 'https://x-trajectory.ru/login',
  })
  const setIsRegister = (v: boolean) => setSt(s => ({ ...s, isRegister: v }))
  const setStep = (v: Step) => setSt(s => ({ ...s, step: v }))
  const setLoading = (v: boolean) => setSt(s => ({ ...s, loading: v }))
  const setEmail = (v: string) => setSt(s => ({ ...s, email: v }))
  const setPassword = (v: string) => setSt(s => ({ ...s, password: v }))
  const setName = (v: string) => setSt(s => ({ ...s, name: v }))
  const setUsername = (v: string) => setSt(s => ({ ...s, username: v }))
  const setRole = (v: Role) => setSt(s => ({ ...s, role: v }))
  const setInn = (v: string) => setSt(s => ({ ...s, inn: v }))
  const setCode = (v: string[] | ((p: string[]) => string[])) => setSt(s => ({ ...s, code: typeof v === 'function' ? v(s.code) : v }))
  const setResendTimer = (v: number | ((p: number) => number)) => setSt(s => ({ ...s, resendTimer: typeof v === 'function' ? v(s.resendTimer) : v }))
  const setLang = (v: Lang) => setSt(s => ({ ...s, lang: v }))
  const setAcceptLegal = (v: boolean) => setSt(s => ({ ...s, acceptLegal: v }))
  const setAcceptMarketing = (v: boolean) => setSt(s => ({ ...s, acceptMarketing: v }))
  const toggleShowPassword = () => setSt(s => ({ ...s, showPassword: !s.showPassword }))
  const [oauthModal, setOauthModal] = useState<null | 'hh' | 'telegram'>(null)

  type UStatus = 'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  const [unameStatus, dispatchUnameStatus] = useReducer(
    (_: UStatus, a: UStatus) => a,
    'idle' as UStatus
  )
  const codeRefs = useRef<(HTMLInputElement | null)[]>([])

  const t = T[lang]

  useEffect(() => {
    localStorage.setItem('trajectory-lang', lang)
  }, [lang])

  useEffect(() => { void ensureTelegramWidget() }, [])

  // Auto-focus first code input when verify step shows
  useEffect(() => {
    if (step !== 'verify') return
    const t = setTimeout(() => codeRefs.current[0]?.focus(), 50)
    return () => clearTimeout(t)
  }, [step])

  useEffect(() => {
    if (resendTimer > 0) {
      const t = setTimeout(() => setResendTimer(prev => prev - 1), 1000)
      return () => clearTimeout(t)
    }
  }, [resendTimer])

  useEffect(() => {
    if (!isRegister || role !== 'applicant') return
    const val = username.trim().toLowerCase()
    if (!val) { dispatchUnameStatus('idle'); return }
    dispatchUnameStatus('checking')
    const timer = setTimeout(async () => {
      const res = await api.checkUsernamePublic(val)
      if (!res) { dispatchUnameStatus('idle'); return }
      const next: UStatus = res.error ? 'invalid' : (res.available ? 'available' : 'taken')
      dispatchUnameStatus(next)
    }, 500)
    return () => clearTimeout(timer)
  }, [username, isRegister, role])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      if (!captchaToken) {
        toast.error(lang === 'ru' ? 'Подтвердите, что вы не робот' : 'Complete the captcha')
        setLoading(false)
        return
      }
      if (isRegister) {
        if (!name.trim()) {
          toast.error(t.enterName)
          setLoading(false)
          return
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
          toast.error(lang === 'ru' ? 'Введите корректный email' : 'Enter a valid email')
          setLoading(false)
          return
        }
        if (password.length < 8 || !/\p{L}/u.test(password) || !/\d/.test(password)) {
          toast.error(t.passwordWeak)
          setLoading(false)
          return
        }
        if (!acceptLegal) {
          toast.error(t.legalMustAccept)
          setLoading(false)
          return
        }
        const result = await api.register(email, password, name, role === 'employer', username.trim().toLowerCase() || undefined, acceptMarketing, captchaToken)
        setStep('verify')
        setResendTimer(60)
        if (result.code) {
          const digits = result.code.split('')
          setCode(digits)
          toast.success(t.codeConfirmation(result.code))
        } else {
          toast.success(t.codeSentEmail)
        }
      } else {
        const tokenData = await api.login(email, password, captchaToken)
        localStorage.setItem('auth_token', tokenData.access_token)
        if (tokenData.refresh_token) localStorage.setItem('refresh_token', tokenData.refresh_token)
        const user = await api.getMe()
        setAuth(tokenData.access_token, user, tokenData.refresh_token)
        toast.success(t.signedIn)
        if (user.is_admin) {
          navigate('/admin')
        } else if (user.is_employer) {
          navigate(user.onboarding ? '/employer' : '/onboarding')
        } else {
          navigate(user.onboarding ? '/dashboard' : '/onboarding')
        }
      }
    } catch (err: any) {
      if (err.message === 'Email not verified') {
        setStep('verify')
        setResendTimer(60)
        toast.info(t.verifyFirst)
      } else {
        toast.error(mapAuthError(err, lang))
      }
      resetCaptcha()
    } finally {
      setLoading(false)
    }
  }

  const handleCodeChange = (index: number, value: string) => {
    if (!/^\d*$/.test(value)) return
    const newCode = [...code]
    newCode[index] = value.slice(-1)
    setCode(newCode)
    if (value && index < 5) {
      codeRefs.current[index + 1]?.focus()
    }
  }

  const handleCodeKeyDown = (index: number, e: React.KeyboardEvent) => {
    if (e.key === 'Backspace' && !code[index] && index > 0) {
      codeRefs.current[index - 1]?.focus()
    }
  }

  const handleCodePaste = (e: React.ClipboardEvent) => {
    e.preventDefault()
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
    const newCode = [...code]
    for (let i = 0; i < pasted.length; i++) {
      newCode[i] = pasted[i]
    }
    setCode(newCode)
    if (pasted.length === 6) {
      handleVerify(newCode.join(''))
    }
  }

  const handleVerify = async (codeStr?: string) => {
    const fullCode = codeStr || code.join('')
    if (fullCode.length !== 6) {
      toast.error(t.enter6digit)
      return
    }
    setLoading(true)
    try {
      const tokenData = await api.verify(email, fullCode)
      localStorage.setItem('auth_token', tokenData.access_token)
      if (tokenData.refresh_token) localStorage.setItem('refresh_token', tokenData.refresh_token)
      const user = await api.getMe()
      setAuth(tokenData.access_token, user, tokenData.refresh_token)
      toast.success(t.emailConfirmed)
      if (user.is_employer && inn.trim()) {
        localStorage.setItem('reg_inn', inn.trim())
      }
      // Use location.replace to avoid React Router <Navigate> race condition
      window.location.replace(user.is_employer ? '/onboarding' : '/onboarding')
    } catch (err: any) {
      toast.error(mapAuthError(err, lang))
    } finally {
      setLoading(false)
    }
  }

  const handleResend = async () => {
    try {
      await api.resendCode(email)
      setResendTimer(60)
      toast.success(t.codeSentAgain)
    } catch (err: any) {
      toast.error(mapAuthError(err, lang))
    }
  }

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim()) { toast.error(lang === 'ru' ? 'Введите email' : 'Enter email'); return }
    setLoading(true)
    try {
      await api.forgotPassword(email)
      toast.success(t.resetSent)
      setStep('auth')
    } catch (err: any) {
      toast.error(mapAuthError(err, lang))
    } finally {
      setLoading(false)
    }
  }

  const storePendingConsent = () => {
    try {
      sessionStorage.setItem('pending_oauth_consent:v1', JSON.stringify({
        accept_marketing: acceptMarketing,
        ts: Date.now(),
      }))
    } catch { /* ignore private-mode */ }
  }

  const proceedHHLogin = async () => {
    storePendingConsent()
    try {
      const { url } = await api.getHHOAuthUrl()
      const { safeRedirect } = await import('@/src/lib/utils')
      safeRedirect(url)
    } catch (err: any) {
      toast.error(mapAuthError(err, lang))
    }
  }

  const handleHHLogin = () => setOauthModal('hh')

  const completeTelegramLogin = async (idToken: string) => {
    setLoading(true)
    try {
      const tokenData = await api.telegramCallback({ id_token: idToken }, acceptMarketing)
      localStorage.setItem('auth_token', tokenData.access_token)
      if (tokenData.refresh_token) localStorage.setItem('refresh_token', tokenData.refresh_token)
      const user = await api.getMe()
      setAuth(tokenData.access_token, user, tokenData.refresh_token)
      toast.success(t.signedIn)
      if (user.is_admin) navigate('/admin')
      else if (user.is_employer) navigate(user.onboarding ? '/employer' : '/onboarding')
      else navigate(user.onboarding ? '/dashboard' : '/onboarding')
    } catch (err: any) {
      console.error('[Telegram] callback failed', err)
      toast.error(mapAuthError(err, lang))
    } finally {
      setLoading(false)
    }
  }

  const proceedTelegramLogin = async () => {
    const ready = await ensureTelegramWidget()
    const tgLogin = (window as any).Telegram?.Login
    const botId = Number((import.meta.env.VITE_TELEGRAM_BOT_ID as string | undefined) || TG_BOT_ID)
    if (!ready || !tgLogin || !botId) {
      // Expected when an ISP blocks oauth.telegram.org — keep it as warn,
      // not error, so it doesn't pollute Sentry / DevTools.
      console.warn('[Telegram] login widget unavailable (oauth.telegram.org unreachable?)')
      toast.error(t.telegramUnavailable)
      return
    }
    storePendingConsent()
    tgLogin.auth({ client_id: botId, request_access: ['write'] }, (data: any) => {
      if (data?.error) {
        if (data.error !== 'popup_closed') toast.error(mapAuthError(data.error, lang))
        return
      }
      if (data?.id_token) void completeTelegramLogin(data.id_token)
    })
  }

  const handleTelegramLogin = () => setOauthModal('telegram')

  const confirmOauth = () => {
    if (!acceptLegal) { toast.error(t.legalMustAccept); return }
    const provider = oauthModal
    setOauthModal(null)
    if (provider === 'hh') proceedHHLogin()
    else if (provider === 'telegram') proceedTelegramLogin()
  }

  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark')
  const toggleLang = () => setLang(lang === 'ru' ? 'en' : 'ru')

  const controls = (
    <div className="fixed top-4 right-4 flex items-center gap-1 z-50">
      <Button
        variant="ghost"
        size="icon"
        className="size-9"
        onClick={toggleLang}
        title={lang === 'ru' ? 'Switch to English' : 'Переключить на русский'}
      >
        <span className="text-xs font-bold">{lang === 'ru' ? 'EN' : 'RU'}</span>
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="size-9"
        onClick={toggleTheme}
      >
        {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
      </Button>
    </div>
  )

  if (step === 'forgot') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        {controls}
        <div className="w-full max-w-sm space-y-6">
          <div className="text-center space-y-2">
            <div className="flex justify-center">
              <div className="p-3 bg-primary/10 rounded-full">
                <Lock className="size-8 text-primary" />
              </div>
            </div>
            <h2 className="text-xl font-semibold">{t.forgotTitle}</h2>
            <p className="text-muted-foreground text-sm">{t.forgotDesc}</p>
          </div>
          <Card>
            <CardContent className="pt-6">
              <form onSubmit={handleForgotPassword} className="space-y-4">
                <div className="relative">
                  <Mail className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                  <Input
                    type="email"
                    placeholder="Email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-9"
                    required
                  />
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? t.loading : t.sendResetLink}
                </Button>
              </form>
              <div className="mt-4 text-center">
                <button type="button"
                  onClick={() => setStep('auth')}
                  className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1 mx-auto"
                >
                  <ArrowLeft className="size-3" /> {t.back}
                </button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  if (step === 'verify') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        {controls}
        <div className="w-full max-w-sm space-y-6">
          <div className="text-center space-y-2">
            <div className="flex justify-center">
              <div className="p-3 bg-primary/10 rounded-full">
                <Mail className="size-8 text-primary" />
              </div>
            </div>
            <p className="text-muted-foreground text-sm">
              {t.codeSentTo} <span className="font-medium text-foreground">{email}</span>
            </p>
          </div>

          <Card>
            <CardContent className="pt-6">
              <div className="flex justify-center gap-2 mb-6" onPaste={handleCodePaste}>
                {code.map((digit, i) => (
                  <Input
                    key={CODE_KEYS[i]}
                    ref={(el) => { codeRefs.current[i] = el }}
                    value={digit}
                    onChange={(e) => handleCodeChange(i, e.target.value)}
                    onKeyDown={(e) => handleCodeKeyDown(i, e)}
                    className="w-12 h-14 text-center text-2xl font-bold"
                    maxLength={1}
                  />
                ))}
              </div>
              <Button
                className="w-full"
                disabled={loading || code.join('').length !== 6}
                onClick={() => handleVerify()}
              >
                {loading ? t.checking : t.confirm}
              </Button>
              <div className="mt-4 text-center text-sm">
                {resendTimer > 0 ? (
                  <span className="text-muted-foreground">
                    {t.resendIn(resendTimer)}
                  </span>
                ) : (
                  <button type="button" onClick={handleResend} className="text-primary hover:underline font-medium">
                    {t.resendCode}
                  </button>
                )}
              </div>
              <div className="mt-2 text-center">
                <button type="button"
                  onClick={() => { setStep('auth'); setCode(['', '', '', '', '', '']) }}
                  className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1 mx-auto"
                >
                  <ArrowLeft className="size-3" /> {t.back}
                </button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      {controls}
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <a href="/" aria-label="Траектория — на главную">
              <img
                src={theme === 'dark' ? '/logo-white.svg' : '/logo-black.svg'}
                alt="Траектория"
                className="h-12"
              />
            </a>
          </div>
        </div>

        {isRegister && (
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setRole('applicant')}
              className={cn(
                "flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all",
                role === 'applicant'
                  ? "border-primary bg-primary/5"
                  : "border-transparent bg-card hover:bg-accent"
              )}
            >
              <Search className={cn("size-6", role === 'applicant' ? "text-primary" : "text-muted-foreground")} />
              <span className={cn("font-semibold text-sm", role === 'applicant' ? "text-primary" : "text-foreground")}>{t.applicant}</span>
              <span className="text-xs text-muted-foreground">{t.lookingForJob}</span>
            </button>
            <button
              type="button"
              onClick={() => setRole('employer')}
              className={cn(
                "flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all",
                role === 'employer'
                  ? "border-primary bg-primary/5"
                  : "border-transparent bg-card hover:bg-accent"
              )}
            >
              <Briefcase className={cn("size-6", role === 'employer' ? "text-primary" : "text-muted-foreground")} />
              <span className={cn("font-semibold text-sm", role === 'employer' ? "text-primary" : "text-foreground")}>{t.employer}</span>
              <span className="text-xs text-muted-foreground">{t.hiringPeople}</span>
            </button>
          </div>
        )}

        <Card>
          <CardContent className="pt-6">
            <form onSubmit={handleSubmit} className="space-y-4">
              {isRegister && (
                <div className="relative">
                  <User className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                  <Input
                    placeholder={role === 'employer' ? (lang === 'ru' ? 'Контактное лицо' : 'Contact person') : t.namePlaceholder}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="pl-9"
                  />
                </div>
              )}
              {isRegister && role === 'employer' && (
                <div className="relative">
                  <Building2 className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                  <Input
                    placeholder={lang === 'ru' ? 'ИНН компании' : 'Company TIN (INN)'}
                    value={inn}
                    onChange={e => setInn(e.target.value.replace(/\D/g, '').slice(0, 12))}
                    className="pl-9"
                    inputMode="numeric"
                  />
                </div>
              )}
              {isRegister && role === 'applicant' && (
                <div className="relative">
                  <AtSign className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                  <Input
                    placeholder={t.usernamePlaceholder}
                    value={username}
                    onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                    className={cn('pl-9 pr-9', unameStatus === 'available' && 'border-green-500', (unameStatus === 'taken' || unameStatus === 'invalid') && 'border-red-400')}
                  />
                  <div className="absolute right-2.5 top-2.5">
                    {unameStatus === 'checking' && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
                    {unameStatus === 'available' && <CheckCircle className="size-4 text-green-500" />}
                    {(unameStatus === 'taken' || unameStatus === 'invalid') && <XCircle className="size-4 text-red-400" />}
                  </div>
                </div>
              )}
              <div className="relative">
                <Mail className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                <Input
                  type={isRegister ? 'email' : 'text'}
                  placeholder={isRegister ? t.emailOnlyPlaceholder : t.emailPlaceholder}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-9"
                  required
                />
              </div>
              <div className="relative">
                <Lock className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                <Input
                  type={showPassword ? 'text' : 'password'}
                  placeholder={t.passwordPlaceholder}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-9 pr-9"
                  required
                  minLength={isRegister ? 8 : 6}
                />
                <button
                  type="button"
                  onClick={toggleShowPassword}
                  tabIndex={-1}
                  aria-label={showPassword ? t.hidePassword : t.showPassword}
                  title={showPassword ? t.hidePassword : t.showPassword}
                  className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground transition-colors"
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              {!isRegister && (
                <div className="relative">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-border" />
                  </div>
                  <div className="relative flex justify-end">
                    <button
                      type="button"
                      onClick={() => setStep('forgot')}
                      className="bg-card pl-3 text-xs text-muted-foreground hover:text-primary transition-colors"
                    >
                      {t.forgotPassword}
                    </button>
                  </div>
                </div>
              )}
              {isRegister && (
                <div className="space-y-3 text-[13px] text-muted-foreground">
                  <label className="flex items-start gap-2.5 cursor-pointer group">
                    <span className="relative mt-[3px] flex size-[18px] shrink-0 items-center justify-center">
                      <input
                        type="checkbox"
                        checked={acceptLegal}
                        onChange={(e) => setAcceptLegal(e.target.checked)}
                        className="peer sr-only"
                      />
                      <span className="size-[18px] rounded-[5px] border-2 border-border bg-background transition-colors peer-checked:bg-primary peer-checked:border-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40" />
                      <svg
                        viewBox="0 0 20 20"
                        className="pointer-events-none absolute size-3 text-primary-foreground opacity-0 transition-opacity peer-checked:opacity-100"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polyline points="4 10 8.5 14.5 16 6.5" />
                      </svg>
                    </span>
                    <span className="leading-[1.5] text-justify [text-align-last:left] hyphens-auto">
                      {t.legalIntro}
                      <a href="/legal/privacy" target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline whitespace-nowrap">{t.legalLinkPrivacy}</a>
                      {t.legalComma}
                      <a href="/legal/terms" target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline whitespace-nowrap">{t.legalLinkTerms}</a>
                      {t.legalAndGive}
                      <a href="/legal/consent" target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline whitespace-nowrap">{t.legalLinkConsent}</a>
                      {t.legalTail}
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 cursor-pointer group">
                    <span className="relative mt-[3px] flex size-[18px] shrink-0 items-center justify-center">
                      <input
                        type="checkbox"
                        checked={acceptMarketing}
                        onChange={(e) => setAcceptMarketing(e.target.checked)}
                        className="peer sr-only"
                      />
                      <span className="size-[18px] rounded-[5px] border-2 border-border bg-background transition-colors peer-checked:bg-primary peer-checked:border-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40" />
                      <svg
                        viewBox="0 0 20 20"
                        className="pointer-events-none absolute size-3 text-primary-foreground opacity-0 transition-opacity peer-checked:opacity-100"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polyline points="4 10 8.5 14.5 16 6.5" />
                      </svg>
                    </span>
                    <span className="leading-[1.5] text-justify [text-align-last:left] hyphens-auto">
                      {t.legalMarketingIntro}
                      <a href="/legal/consent-marketing" target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline whitespace-nowrap">{t.legalMarketingLink}</a>
                      {t.legalMarketingTail}
                    </span>
                  </label>
                </div>
              )}
              <SmartCaptcha
                onToken={setCaptchaToken}
                resetSignal={captchaResetTick}
              />
              <Button type="submit" className="w-full" disabled={loading || !captchaToken || (isRegister && !acceptLegal)}>
                {loading ? t.loading : isRegister ? t.register : t.login}
              </Button>
            </form>
            <div className="mt-4 text-center text-sm">
              <span className="text-muted-foreground">
                {isRegister ? t.hasAccount : t.noAccount}{' '}
              </span>
              <button type="button"
                onClick={() => setIsRegister(!isRegister)}
                className="text-primary hover:underline font-medium"
              >
                {isRegister ? t.login : t.register}
              </button>
            </div>

            {!isRegister && (
              <div className="mt-6">
                <div className="relative">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-border" />
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-card px-2 text-muted-foreground">{t.orContinueWith}</span>
                  </div>
                </div>

                <div className="mt-4 flex justify-center gap-4">
                  <button
                    type="button"
                    onClick={handleHHLogin}
                    className="size-14 rounded-xl border-2 border-border hover:border-primary/50 hover:shadow-md transition-all flex items-center justify-center bg-card"
                    title={t.continueWithHH}
                  >
                    <img src="/hh-logo.png" alt="hh.ru" className="size-10 rounded-lg" />
                  </button>
                  <button
                    type="button"
                    onClick={handleTelegramLogin}
                    className="size-14 rounded-xl border-2 border-border hover:border-primary/50 hover:shadow-md transition-all flex items-center justify-center bg-card"
                    title={t.continueWithTelegram}
                  >
                    <img src="/telegram-logo.svg" alt="Telegram" className="size-10 rounded-lg" />
                  </button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {oauthModal && (
        <dialog
          open
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          aria-labelledby="oauth-modal-title"
        >
          <button type="button" aria-label="Закрыть" className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setOauthModal(null)} />
          <div
            className="relative w-full max-w-sm rounded-2xl bg-card border border-border shadow-xl p-6 space-y-5"
          >
            <div className="flex items-center gap-3">
              <img
                src={oauthModal === 'hh' ? '/hh-logo.png' : '/telegram-logo.svg'}
                alt={oauthModal}
                className="size-10 rounded-lg"
              />
              <div>
                <h3 id="oauth-modal-title" className="font-semibold text-foreground">{t.oauthModalTitle}</h3>
                <p className="text-xs text-muted-foreground">{t.oauthModalSubtitle}</p>
              </div>
            </div>

            <div className="space-y-3 text-[13px] text-muted-foreground">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <span className="relative mt-[3px] flex size-[18px] shrink-0 items-center justify-center">
                  <input
                    type="checkbox"
                    checked={acceptLegal}
                    onChange={(e) => setAcceptLegal(e.target.checked)}
                    className="peer sr-only"
                  />
                  <span className="size-[18px] rounded-[5px] border-2 border-border bg-background transition-colors peer-checked:bg-primary peer-checked:border-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40" />
                  <svg
                    viewBox="0 0 20 20"
                    className="pointer-events-none absolute size-3 text-primary-foreground opacity-0 transition-opacity peer-checked:opacity-100"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="4 10 8.5 14.5 16 6.5" />
                  </svg>
                </span>
                <span className="leading-[1.5] text-justify [text-align-last:left] hyphens-auto">
                  {t.legalIntro}
                  <a href="/legal/privacy" target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline whitespace-nowrap">{t.legalLinkPrivacy}</a>
                  {t.legalComma}
                  <a href="/legal/terms" target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline whitespace-nowrap">{t.legalLinkTerms}</a>
                  {t.legalAndGive}
                  <a href="/legal/consent" target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline whitespace-nowrap">{t.legalLinkConsent}</a>
                  {t.legalTail}
                </span>
              </label>
              <label className="flex items-start gap-2.5 cursor-pointer">
                <span className="relative mt-[3px] flex size-[18px] shrink-0 items-center justify-center">
                  <input
                    type="checkbox"
                    checked={acceptMarketing}
                    onChange={(e) => setAcceptMarketing(e.target.checked)}
                    className="peer sr-only"
                  />
                  <span className="size-[18px] rounded-[5px] border-2 border-border bg-background transition-colors peer-checked:bg-primary peer-checked:border-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40" />
                  <svg
                    viewBox="0 0 20 20"
                    className="pointer-events-none absolute size-3 text-primary-foreground opacity-0 transition-opacity peer-checked:opacity-100"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="4 10 8.5 14.5 16 6.5" />
                  </svg>
                </span>
                <span className="leading-[1.5] text-justify [text-align-last:left] hyphens-auto">
                  {t.legalMarketingIntro}
                  <a href="/legal/consent-marketing" target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline whitespace-nowrap">{t.legalMarketingLink}</a>
                  {t.legalMarketingTail}
                </span>
              </label>
            </div>

            <div className="flex gap-2">
              <Button
                type="button"
                variant="ghost"
                className="flex-1"
                onClick={() => setOauthModal(null)}
              >
                {t.oauthModalCancel}
              </Button>
              <Button
                type="button"
                className="flex-1"
                disabled={!acceptLegal}
                onClick={confirmOauth}
              >
                {t.oauthModalContinue}
              </Button>
            </div>
          </div>
        </dialog>
      )}
    </div>
  )
}
