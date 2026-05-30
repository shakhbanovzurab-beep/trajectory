import { useReducer, useEffect, useCallback } from 'react'
import { adminApi } from '@/src/lib/adminApi'
import { toast } from 'sonner'
import { cn } from '@/src/lib/utils'
import {
  Mail, Send, Eye, Users, Crown, Building2, UserCheck, X, Loader2,
} from 'lucide-react'

const MODES = [
  { key: 'all', label: 'Все пользователи', icon: Users, desc: 'Все незаблокированные' },
  { key: 'pro', label: 'Pro подписчики', icon: Crown, desc: 'С активной подпиской' },
  { key: 'employers', label: 'Работодатели', icon: Building2, desc: 'Аккаунты работодателей' },
  { key: 'custom', label: 'Вручную', icon: UserCheck, desc: 'Указать email адреса' },
] as const

type Mode = typeof MODES[number]['key']

interface State {
  subject: string
  bodyHtml: string
  mode: Mode
  customEmails: string
  stats: { all: number; pro: number; employers: number }
  sending: boolean
  previewHtml: string | null
}

const initial: State = {
  subject: '', bodyHtml: '', mode: 'all', customEmails: '',
  stats: { all: 0, pro: 0, employers: 0 }, sending: false, previewHtml: null,
}

function reducer(s: State, p: Partial<State>): State { return { ...s, ...p } }

export default function AdminEmail() {
  const [s, set] = useReducer(reducer, initial)

  useEffect(() => {
    adminApi.getEmailStats().then(stats => set({ stats })).catch(() => {})
  }, [])

  const recipientCount = s.mode === 'custom'
    ? s.customEmails.split(/[,;\n]/).filter(e => e.trim()).length
    : s.stats[s.mode as keyof typeof s.stats] || 0

  const handlePreview = useCallback(async () => {
    if (!s.subject.trim() || !s.bodyHtml.trim()) {
      toast.error('Заполните тему и текст письма')
      return
    }
    try {
      const r = await adminApi.previewEmail(s.subject, s.bodyHtml)
      set({ previewHtml: r.html })
    } catch (err: any) {
      toast.error(err.message)
    }
  }, [s.subject, s.bodyHtml])

  const handleSend = useCallback(async () => {
    if (!s.subject.trim() || !s.bodyHtml.trim()) {
      toast.error('Заполните тему и текст письма')
      return
    }
    if (s.mode === 'custom' && !s.customEmails.trim()) {
      toast.error('Укажите email адреса')
      return
    }
    set({ sending: true })
    try {
      const emails = s.mode === 'custom'
        ? s.customEmails.split(/[,;\n]/).flatMap(e => { const v = e.trim(); return v ? [v] : [] })
        : undefined
      const r = await adminApi.sendEmail({
        subject: s.subject, body_html: s.bodyHtml,
        recipient_mode: s.mode, custom_emails: emails,
      })
      toast.success(`Отправлено: ${r.success}${r.failed ? `, ошибок: ${r.failed}` : ''}`)
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      set({ sending: false })
    }
  }, [s.subject, s.bodyHtml, s.mode, s.customEmails])

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center gap-3">
        <div className="size-10 rounded-xl bg-primary/10 flex items-center justify-center">
          <Mail className="size-5 text-primary" />
        </div>
        <div>
          <h1 className="text-xl font-bold">Email-рассылка</h1>
          <p className="text-sm text-muted-foreground">Отправка писем с info@x-trajectory.ru</p>
        </div>
      </div>

      {/* Recipient mode */}
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-muted-foreground">Получатели</legend>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {MODES.map(m => (
            <button type="button"
              key={m.key}
              onClick={() => set({ mode: m.key })}
              className={cn(
                "flex flex-col items-start gap-1 p-3 rounded-xl border transition-colors text-left",
                s.mode === m.key
                  ? "border-primary bg-primary/5"
                  : "border-border hover:border-muted-foreground/30",
              )}
            >
              <div className="flex items-center gap-2">
                <m.icon className={cn("size-4", s.mode === m.key ? "text-primary" : "text-muted-foreground")} />
                <span className="text-sm font-medium">{m.label}</span>
              </div>
              <span className="text-xs text-muted-foreground">{m.desc}</span>
              {m.key !== 'custom' && (
                <span className="text-xs font-semibold text-primary">
                  {s.stats[m.key as keyof typeof s.stats] || 0}
                </span>
              )}
            </button>
          ))}
        </div>
      </fieldset>

      {/* Custom emails */}
      {s.mode === 'custom' && (
        <div className="space-y-1">
          <label htmlFor="custom-emails" className="text-sm font-medium text-muted-foreground">
            Email адреса (через запятую или каждый с новой строки)
          </label>
          <textarea
            id="custom-emails"
            value={s.customEmails}
            onChange={e => set({ customEmails: e.target.value })}
            rows={3}
            placeholder="user@example.com, another@example.com"
            className="w-full bg-muted rounded-lg px-3 py-2 text-sm outline-none resize-none"
          />
        </div>
      )}

      {/* Subject */}
      <div className="space-y-1">
        <label htmlFor="email-subject" className="text-sm font-medium text-muted-foreground">Тема письма</label>
        <input
          id="email-subject"
          value={s.subject}
          onChange={e => set({ subject: e.target.value })}
          placeholder="Траектория — Важное обновление"
          className="w-full bg-muted rounded-lg px-3 py-2.5 text-sm outline-none"
        />
      </div>

      {/* Body HTML */}
      <div className="space-y-1">
        <label htmlFor="email-body" className="text-sm font-medium text-muted-foreground">
          Содержание письма (HTML)
        </label>
        <textarea
          id="email-body"
          value={s.bodyHtml}
          onChange={e => set({ bodyHtml: e.target.value })}
          rows={10}
          placeholder="<p style='margin:0 0 8px;font-size:20px;font-weight:600;color:#111111'>Заголовок</p>
<p style='margin:0 0 28px;font-size:14px;color:#555555;line-height:1.6'>Текст письма...</p>"
          className="w-full bg-muted rounded-lg px-3 py-2.5 text-sm outline-none resize-y font-mono"
        />
        <p className="text-xs text-muted-foreground">
          Письмо автоматически оборачивается в фирменный шаблон «Траектория» (логотип, шапка, подвал).
        </p>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-3 flex-wrap">
        <button type="button"
          onClick={handlePreview}
          disabled={!s.subject.trim() || !s.bodyHtml.trim()}
          className="flex items-center gap-2 px-4 py-2.5 rounded-lg border text-sm font-medium hover:bg-muted transition-colors disabled:opacity-40"
        >
          <Eye className="size-4" /> Предпросмотр
        </button>
        <button type="button"
          onClick={handleSend}
          disabled={s.sending || !s.subject.trim() || !s.bodyHtml.trim()}
          className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-40"
        >
          {s.sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          Отправить ({recipientCount})
        </button>
      </div>

      {/* Preview modal */}
      {s.previewHtml && (
        <dialog open className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" aria-label="Предпросмотр письма">
          <button type="button" aria-label="Закрыть" className="absolute inset-0 cursor-default" onClick={() => set({ previewHtml: null })} />
          <div className="relative z-10 bg-white rounded-2xl shadow-2xl w-full max-w-xl mx-4 max-h-[85vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b bg-gray-50">
              <span className="text-sm font-semibold text-gray-900">Предпросмотр письма</span>
              <button type="button" onClick={() => set({ previewHtml: null })} className="size-7 flex items-center justify-center rounded-full hover:bg-gray-200">
                <X className="size-4 text-gray-600" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <iframe
                srcDoc={s.previewHtml}
                title="Email preview"
                className="w-full h-[600px] border-0"
                sandbox=""
              />
            </div>
          </div>
        </dialog>
      )}
    </div>
  )
}
