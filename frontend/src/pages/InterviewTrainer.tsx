import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { interviewApi, InterviewSession } from '@/src/lib/api'
import { useAppStore } from '@/src/lib/store'
import { useSeoMeta } from '@/src/hooks/useSeoMeta'
import { isProUser, ProLockedView } from '@/src/components/ProGate'
import { Button } from '@/src/components/ui/button'
import {
  Mic,
  Plus,
  FileText,
  Clock,
  Star,
  ChevronRight,
  Loader2,
  Trash2,
  X,
} from 'lucide-react'
import { cn } from '@/src/lib/utils'

const DIRECTIONS = [
  { key: 'data_science', ru: 'Data Science', en: 'Data Science', icon: '📊' },
  { key: 'ml_engineering', ru: 'ML Engineering', en: 'ML Engineering', icon: '⚙️' },
  { key: 'data_analytics', ru: 'Аналитика данных', en: 'Data Analytics', icon: '📈' },
  { key: 'mlops_devops', ru: 'MLOps / DevOps', en: 'MLOps / DevOps', icon: '🚀' },
  { key: 'data_engineering', ru: 'Data Engineering', en: 'Data Engineering', icon: '🗄️' },
  { key: 'nlp_llm', ru: 'NLP / LLM', en: 'NLP / LLM', icon: '🤖' },
  { key: 'computer_vision', ru: 'Computer Vision', en: 'Computer Vision', icon: '👁️' },
] as const

type Direction = typeof DIRECTIONS[number]['key']

function StatusBadge({ status }: { status: InterviewSession['status'] }) {
  const map = {
    created: { label: 'Новое', labelEn: 'New', className: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300' },
    active: { label: 'Активно', labelEn: 'Active', className: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300' },
    completed: { label: 'Завершено', labelEn: 'Completed', className: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300' },
    cancelled: { label: 'Отменено', labelEn: 'Cancelled', className: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400' },
  }
  const cfg = map[status] ?? map.cancelled
  const { language } = useAppStore()
  return (
    <span className={cn('text-xs font-medium px-2 py-0.5 rounded-full', cfg.className)}>
      {language === 'ru' ? cfg.label : cfg.labelEn}
    </span>
  )
}

function formatDuration(seconds: number | null): string {
  if (!seconds) return '—'
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

function ScoreBadge({ score }: { score: number | null }) {
  if (score === null) return <span className="text-muted-foreground">—</span>
  const colour = score >= 7 ? 'text-green-600 dark:text-green-400' : score >= 5 ? 'text-yellow-600 dark:text-yellow-400' : 'text-red-500'
  return <span className={cn('font-bold text-sm', colour)}>{score.toFixed(1)}</span>
}

interface StartModalProps {
  open: boolean
  onClose: () => void
  onStart: (direction: Direction, language: 'ru' | 'en') => void
  loading: boolean
}

function StartModal({ open, onClose, onStart, loading }: StartModalProps) {
  const { language } = useAppStore()
  const [dir, setDir] = useState<Direction>('data_science')
  const [lang, setLang] = useState<'ru' | 'en'>(language === 'ru' ? 'ru' : 'en')

  if (!open) return null

  const t = language === 'ru'
    ? { title: 'Новое собеседование', direction: 'Направление', interviewLang: 'Язык интервью', start: 'Начать', cancel: 'Отмена' }
    : { title: 'New Interview', direction: 'Direction', interviewLang: 'Interview language', start: 'Start', cancel: 'Cancel' }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-card rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">{t.title}</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="w-5 h-5" /></button>
        </div>

        <div>
          <label className="text-sm font-medium text-muted-foreground mb-2 block">{t.direction}</label>
          <div className="grid grid-cols-2 gap-2">
            {DIRECTIONS.map(d => (
              <button
                key={d.key}
                onClick={() => setDir(d.key)}
                className={cn(
                  'flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-medium transition-all',
                  dir === d.key
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-border hover:border-primary/50 hover:bg-accent'
                )}
              >
                <span className="text-base">{d.icon}</span>
                {language === 'ru' ? d.ru : d.en}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="text-sm font-medium text-muted-foreground mb-2 block">{t.interviewLang}</label>
          <div className="flex gap-3">
            {(['ru', 'en'] as const).map(l => (
              <button
                key={l}
                onClick={() => setLang(l)}
                className={cn(
                  'flex-1 py-2 rounded-xl border text-sm font-medium transition-all',
                  lang === l ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:border-primary/50 hover:bg-accent'
                )}
              >
                {l === 'ru' ? '🇷🇺 Русский' : '🇬🇧 English'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex gap-3 pt-1">
          <Button variant="outline" onClick={onClose} className="flex-1">{t.cancel}</Button>
          <Button onClick={() => onStart(dir, lang)} disabled={loading} className="flex-1 gap-2">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mic className="w-4 h-4" />}
            {t.start}
          </Button>
        </div>
      </div>
    </div>
  )
}

export default function InterviewTrainer() {
  const { language, user } = useAppStore()
  const ru = language === 'ru'
  useSeoMeta({
    title: ru ? 'Тренажёр технических интервью Data Science | Datrix' : 'Data Science Technical Interview Trainer | Datrix',
    description: ru
      ? 'Практика технических собеседований: live coding, вопросы по Data Science, ML, Python с AI-обратной связью после каждой сессии.'
      : 'Technical interview practice: live coding, Data Science and ML questions with AI feedback after each session.',
  })
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [modalOpen, setModalOpen] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ['interview-sessions'],
    queryFn: () => interviewApi.listSessions(),
    enabled: isProUser(user),
  })

  const createMutation = useMutation({
    mutationFn: ({ direction, lang }: { direction: Direction; lang: 'ru' | 'en' }) =>
      interviewApi.createSession(direction, lang),
    onSuccess: (session) => {
      queryClient.invalidateQueries({ queryKey: ['interview-sessions'] })
      setModalOpen(false)
      navigate(`/interview/${session.id}`)
    },
  })

  const cancelMutation = useMutation({
    mutationFn: (id: string) => interviewApi.cancelSession(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['interview-sessions'] }),
  })

  const t = language === 'ru'
    ? {
        title: 'Тренажёр собеседований',
        subtitle: 'Голосовой симулятор технического интервью на базе GPT-4o',
        newBtn: 'Начать интервью',
        noSessions: 'Нет сессий. Начните своё первое интервью!',
        direction: 'Направление',
        status: 'Статус',
        score: 'Оценка',
        duration: 'Длительность',
        questions: 'Вопросов',
        actions: '',
        resume: 'Отчёт',
        continue: 'Продолжить',
        cancel: 'Отменить',
      }
    : {
        title: 'Interview Trainer',
        subtitle: 'Voice-based technical interview simulator powered by GPT-4o',
        newBtn: 'Start Interview',
        noSessions: 'No sessions yet. Start your first interview!',
        direction: 'Direction',
        status: 'Status',
        score: 'Score',
        duration: 'Duration',
        questions: 'Questions',
        actions: '',
        resume: 'Report',
        continue: 'Continue',
        cancel: 'Cancel',
      }

  const sessions = data?.sessions ?? []

  if (!isProUser(user)) return <ProLockedView />

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Mic className="w-6 h-6 text-primary" />
            {t.title}
          </h1>
        </div>
        <Button onClick={() => setModalOpen(true)} className="gap-2 shrink-0">
          <Plus className="w-4 h-4" />
          {t.newBtn}
        </Button>
      </div>

      {/* Sessions table */}
      <div className="bg-card rounded-2xl border shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="flex items-center justify-center h-40">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : sessions.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-40 gap-3 text-muted-foreground">
            <Mic className="w-10 h-10 opacity-30" />
            <p>{t.noSessions}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40">
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">{t.direction}</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">{t.status}</th>
                  <th className="text-center px-4 py-3 font-medium text-muted-foreground">{t.score}</th>
                  <th className="text-center px-4 py-3 font-medium text-muted-foreground">{t.questions}</th>
                  <th className="text-center px-4 py-3 font-medium text-muted-foreground">{t.duration}</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {sessions.map((session) => {
                  const dir = DIRECTIONS.find(d => d.key === session.direction)
                  const dirLabel = dir ? (language === 'ru' ? dir.ru : dir.en) : session.direction
                  return (
                    <tr key={session.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3">
                        <span className="flex items-center gap-2">
                          <span>{dir?.icon ?? '📋'}</span>
                          <span className="font-medium">{dirLabel}</span>
                        </span>
                      </td>
                      <td className="px-4 py-3"><StatusBadge status={session.status} /></td>
                      <td className="px-4 py-3 text-center"><ScoreBadge score={session.overall_score} /></td>
                      <td className="px-4 py-3 text-center text-muted-foreground">{session.questions_count || '—'}</td>
                      <td className="px-4 py-3 text-center text-muted-foreground">
                        <span className="flex items-center justify-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          {formatDuration(session.duration_seconds)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          {session.status === 'completed' && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="gap-1 h-7 text-xs"
                              onClick={() => interviewApi.downloadReport(session.id)}
                            >
                              <FileText className="w-3.5 h-3.5" />
                              {t.resume}
                            </Button>
                          )}
                          {(session.status === 'created' || session.status === 'active') && (
                            <>
                              <Button
                                size="sm"
                                className="gap-1 h-7 text-xs"
                                onClick={() => navigate(`/interview/${session.id}`)}
                              >
                                <ChevronRight className="w-3.5 h-3.5" />
                                {t.continue}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                                onClick={() => cancelMutation.mutate(session.id)}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </>
                          )}
                          {session.status === 'completed' && (
                            <>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="gap-1 h-7 text-xs"
                                onClick={() => navigate(`/interview/${session.id}`)}
                              >
                                <Star className="w-3.5 h-3.5" />
                                {language === 'ru' ? 'Подробнее' : 'Details'}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                                onClick={() => cancelMutation.mutate(session.id)}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <StartModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onStart={(direction, lang) => createMutation.mutate({ direction, lang })}
        loading={createMutation.isPending}
      />
    </div>
  )
}
