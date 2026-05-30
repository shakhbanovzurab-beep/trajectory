import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, CalendarEvent, CalendarIntegration, Webhook } from '@/src/lib/api'
import { employerApi, EmployerVacancy, EmployerCandidate } from '@/src/lib/employerApi'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { cn } from '@/src/lib/utils'
import { toast } from 'sonner'
import { useAppStore } from '@/src/lib/store'
import {
  ChevronLeft, ChevronRight, Plus, X, Clock, Video, MapPin,
  Calendar as CalIcon, Trash2, Edit2, Copy, Check, Link2, ExternalLink, RefreshCw,
  UserPlus, Briefcase, Search,
} from 'lucide-react'

/* ================================================================
   Constants
   ================================================================ */

const COLORS = ['#2563eb','#16a34a','#dc2626','#9333ea','#ea580c','#0891b2','#4f46e5','#be185d']

const MONTHS_RU = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь']
const MONTHS_EN = ['January','February','March','April','May','June','July','August','September','October','November','December']
const MONTHS_SHORT_RU = ['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек']
const MONTHS_SHORT_EN = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
const WEEKDAYS_RU = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс']
const WEEKDAYS_EN = ['Mo','Tu','We','Th','Fr','Sa','Su']
const WEEKDAYS_FULL_RU = ['Понедельник','Вторник','Среда','Четверг','Пятница','Суббота','Воскресенье']
const WEEKDAYS_FULL_EN = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']
const HOURS = Array.from({ length: 24 }, (_, i) => i)

const HOUR_H = 60 // px per hour (base, before zoom)

type ViewMode = 'day' | 'week' | 'month'

/* ================================================================
   Helpers
   ================================================================ */

function daysInMonth(y: number, m: number) { return new Date(y, m + 1, 0).getDate() }
function firstDOW(y: number, m: number) { const d = new Date(y, m, 1).getDay(); return d === 0 ? 6 : d - 1 }
function dk(d: Date) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` }
function fmtT(iso: string) { return new Date(iso).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}) }
function fmtD(iso: string, ru: boolean) {
  return new Date(iso).toLocaleDateString(ru ? 'ru-RU' : 'en-US', { day: 'numeric', month: 'long' })
}
function fmtDF(iso: string, ru: boolean) {
  return new Date(iso).toLocaleDateString(ru ? 'ru-RU' : 'en-US', { weekday: 'short', day: 'numeric', month: 'long' })
}
function addDays(d: Date, n: number) { const r = new Date(d); r.setDate(r.getDate()+n); return r }
function startOfWeek(d: Date) { const r = new Date(d); const day = r.getDay(); const diff = day === 0 ? -6 : 1 - day; r.setDate(r.getDate()+diff); return r }

/** minutes from midnight */
function minsFromMidnight(iso: string) {
  const d = new Date(iso)
  return d.getHours() * 60 + d.getMinutes()
}

/** duration in minutes between two ISO strings */
function durationMins(start: string, end: string) {
  return Math.max(15, (new Date(end).getTime() - new Date(start).getTime()) / 60000)
}

function toLocal(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const nowIso = () => new Date().toISOString()

// Overlap column assignment for events in a day
function layoutEvents(dayEvs: CalendarEvent[], dayKey?: string) {
  if (!dayEvs.length) return []
  const clampStart = (ev: CalendarEvent) => dayKey && ev.start_at.slice(0,10) < dayKey ? 0 : minsFromMidnight(ev.start_at)
  const clampEnd = (ev: CalendarEvent) => dayKey && ev.end_at.slice(0,10) > dayKey ? 1440 : minsFromMidnight(ev.end_at)
  const sorted = dayEvs.toSorted((a,b) => clampStart(a) - clampStart(b))
  const laid: { ev: CalendarEvent; col: number; totalCols: number }[] = []
  const cols: { end: number }[] = []

  for (const ev of sorted) {
    const start = clampStart(ev)
    const end = Math.max(start + 15, clampEnd(ev))
    let placed = false
    for (let c = 0; c < cols.length; c++) {
      if (start >= cols[c].end) {
        cols[c].end = end
        laid.push({ ev, col: c, totalCols: 0 })
        placed = true
        break
      }
    }
    if (!placed) {
      laid.push({ ev, col: cols.length, totalCols: 0 })
      cols.push({ end })
    }
  }
  const totalCols = cols.length
  return laid.map(l => ({ ...l, totalCols }))
}

/* ================================================================
   EventModal — reused across views
   ================================================================ */

function EventModal({ event, initialDate, initialHour, onSave, onDelete, onClose, ru }: {
  event?: CalendarEvent | null
  initialDate?: string
  initialHour?: number
  onSave: (data: any) => void
  onDelete?: () => void
  onClose: () => void
  ru: boolean
}) {
  const EVENT_TYPES = [
    { value: 'interview', label: ru ? 'Собеседование' : 'Interview', emoji: '🎯' },
    { value: 'meeting',   label: ru ? 'Встреча'       : 'Meeting',   emoji: '🤝' },
    { value: 'task',      label: ru ? 'Задача'        : 'Task',      emoji: '📋' },
    { value: 'reminder',  label: ru ? 'Напоминание'   : 'Reminder',  emoji: '🔔' },
  ]

  const now = new Date()
  // react-doctor-disable-next-line react-doctor/no-event-handler
  const nextHour = initialHour ?? (now.getMinutes() > 0 || now.getSeconds() > 0 ? now.getHours() + 1 : now.getHours())
  // react-doctor-disable-next-line react-doctor/no-event-handler
  const dateStr = initialDate || toLocal(now).slice(0, 10)
  const defaultStart = `${dateStr}T${String(nextHour).padStart(2,'00')}:00`
  const defaultEnd = (() => { const d = new Date(defaultStart); d.setHours(d.getHours()+1); return toLocal(d) })()

  const [fm, setFm] = useState({
    // react-doctor-disable-next-line react-doctor/no-event-handler
    title: event?.title || '', description: event?.description || '',
    startAt: event?.start_at?.slice(0,16) || defaultStart, endAt: event?.end_at?.slice(0,16) || defaultEnd,
    submitting: false, location: event?.location || '',
    eventType: event?.event_type || 'interview', color: event?.color || '#2563eb',
    createMeeting: !event,
    candidateSearch: '', vacancySearch: '',
    candidates: [] as EmployerCandidate[], vacancies: [] as EmployerVacancy[],
    selectedCandidate: null as EmployerCandidate | null, selectedVacancy: null as EmployerVacancy | null,
    showCandidateList: false, showVacancyList: false,
  })
  // react-doctor-disable-next-line react-doctor/no-event-handler
  const { title, description, startAt, endAt, submitting, location, eventType, color, createMeeting } = fm
  const { candidateSearch, vacancySearch, candidates, vacancies, selectedCandidate, selectedVacancy, showCandidateList, showVacancyList } = fm
  const setTitle = (v: string) => setFm(s => ({ ...s, title: v }))
  const setDescription = (v: string) => setFm(s => ({ ...s, description: v }))
  const setStartAt = (v: string) => setFm(s => ({ ...s, startAt: v }))
  const setEndAt = (v: string) => setFm(s => ({ ...s, endAt: v }))
  const setSubmitting = (v: boolean) => setFm(s => ({ ...s, submitting: v }))
  const setLocation = (v: string) => setFm(s => ({ ...s, location: v }))
  const setEventType = (v: string) => setFm(s => ({ ...s, eventType: v }))
  const setColor = (v: string) => setFm(s => ({ ...s, color: v }))
  const setCreateMeeting = (v: boolean) => setFm(s => ({ ...s, createMeeting: v }))
  const setCandidateSearch = (v: string) => setFm(s => ({ ...s, candidateSearch: v }))
  const setVacancySearch = (v: string) => setFm(s => ({ ...s, vacancySearch: v }))
  const setCandidates = (v: EmployerCandidate[]) => setFm(s => ({ ...s, candidates: v }))
  const setVacancies = (v: EmployerVacancy[]) => setFm(s => ({ ...s, vacancies: v }))
  const setSelectedCandidate = (v: EmployerCandidate | null) => setFm(s => ({ ...s, selectedCandidate: v }))
  const setSelectedVacancy = (v: EmployerVacancy | null) => setFm(s => ({ ...s, selectedVacancy: v }))
  const setShowCandidateList = (v: boolean) => setFm(s => ({ ...s, showCandidateList: v }))
  const setShowVacancyList = (v: boolean) => setFm(s => ({ ...s, showVacancyList: v }))
  const candidateTimer = useRef<any>(null)
  const vacancyTimer = useRef<any>(null)

  const searchCandidates = (q: string) => {
    setCandidateSearch(q)
    clearTimeout(candidateTimer.current)
    if (q.length < 2) { setCandidates([]); return }
    candidateTimer.current = setTimeout(async () => {
      try {
        const res = await employerApi.getCandidates({ search: q, limit: 5 })
        setCandidates(Array.isArray(res) ? res : [])
        setShowCandidateList(true)
      } catch { setCandidates([]) }
    }, 300)
  }

  const searchVacancies = (q: string) => {
    setVacancySearch(q)
    clearTimeout(vacancyTimer.current)
    if (q.length < 2) { setVacancies([]); return }
    vacancyTimer.current = setTimeout(async () => {
      try {
        const res = await employerApi.getVacancies({ search: q, limit: 5 })
        setVacancies(res.data || [])
        setShowVacancyList(true)
      } catch { setVacancies([]) }
    }, 300)
  }

  useEffect(() => {
    if (startAt && !endAt) {
      const d = new Date(startAt); d.setHours(d.getHours()+1)
      // react-doctor-disable-next-line react-doctor/no-derived-state react-doctor/no-initialize-state react-doctor/no-pass-data-to-parent react-doctor/no-pass-live-state-to-parent
      setEndAt(toLocal(d))
    }
  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  }, [])

  const submit = async () => {
    if (submitting) return
    if (!title.trim() || !startAt || !endAt) {
      toast.error(ru ? 'Заполните название, начало и конец' : 'Fill in title, start and end')
      return
    }
    setSubmitting(true)
    try {
      await onSave({
        title: title.trim(),
        description: description.trim() || undefined,
        start_at: startAt + ':00',
        end_at: endAt + ':00',
        location: location.trim() || undefined,
        event_type: eventType, color,
        create_meeting: createMeeting,
        candidate_id: selectedCandidate?.id || undefined,
        vacancy_id: selectedVacancy?.id || undefined,
      })
    } finally { setSubmitting(false) }
  }

  return (
    <dialog open className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <button type="button" aria-label="Закрыть" className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-card rounded-2xl w-full max-w-lg shadow-2xl border animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between px-5 py-4 border-b">
          <h3 className="font-semibold">{event ? (ru ? 'Редактировать' : 'Edit') : (ru ? 'Новое событие' : 'New Event')}</h3>
          <button type="button" onClick={onClose} className="size-8 rounded-full flex items-center justify-center hover:bg-muted"><X className="size-4"/></button>
        </div>
        <div className="p-5 space-y-4">
          <Input placeholder={ru ? 'Название *' : 'Title *'} value={title} onChange={e=>setTitle(e.target.value)} className="h-11 text-base font-medium" />
          <div className="flex gap-1.5 flex-wrap">
            {EVENT_TYPES.map(t=>(
              <button type="button" key={t.value} onClick={()=>setEventType(t.value)} className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all', eventType===t.value?'bg-primary text-primary-foreground shadow-sm':'bg-muted hover:bg-muted/80 text-muted-foreground')}>
                <span>{t.emoji}</span>{t.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">{ru ? 'Начало' : 'Start'}
              <input type="datetime-local" value={startAt} onChange={e=>{setStartAt(e.target.value); if(!endAt||e.target.value>=endAt){const d=new Date(e.target.value);d.setHours(d.getHours()+1);setEndAt(toLocal(d))}}} className="w-full h-10 px-3 text-sm rounded-lg bg-muted border border-border outline-none focus:ring-2 focus:ring-primary/30"/>
              </label>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">{ru ? 'Конец' : 'End'}
              <input type="datetime-local" value={endAt} onChange={e=>setEndAt(e.target.value)} className="w-full h-10 px-3 text-sm rounded-lg bg-muted border border-border outline-none focus:ring-2 focus:ring-primary/30"/>
              </label>
            </div>
          </div>
          <textarea aria-label="Описание" placeholder={ru ? 'Описание' : 'Description'} value={description} onChange={e=>setDescription(e.target.value)} rows={2} className="w-full px-3 py-2.5 text-sm rounded-lg bg-muted border border-border outline-none focus:ring-2 focus:ring-primary/30 resize-none"/>

          {/* Candidate selection */}
          {!event && (eventType==='interview'||eventType==='meeting') && (
            <div className="space-y-2">
              <label htmlFor="candidate-search" className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">{ru ? 'Кандидат' : 'Candidate'}</label>
              {selectedCandidate ? (
                <div className="flex items-center gap-2 p-2.5 rounded-lg border bg-muted/50">
                  <UserPlus className="size-4 text-muted-foreground shrink-0"/>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{selectedCandidate.name}</p>
                    {selectedCandidate.job_title && <p className="text-[11px] text-muted-foreground truncate">{selectedCandidate.job_title}</p>}
                  </div>
                  <button type="button" onClick={()=>{setSelectedCandidate(null);setCandidateSearch('')}} className="size-6 rounded-full flex items-center justify-center hover:bg-muted"><X className="size-3"/></button>
                </div>
              ) : (
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"/>
                  <input
                    id="candidate-search"
                    placeholder={ru ? 'Поиск кандидата...' : 'Search candidate...'}
                    value={candidateSearch}
                    onChange={e=>searchCandidates(e.target.value)}
                    onFocus={()=>candidates.length>0&&setShowCandidateList(true)}
                    onBlur={()=>setTimeout(()=>setShowCandidateList(false),200)}
                    className="w-full h-10 pl-9 pr-3 text-sm rounded-lg bg-muted border border-border outline-none focus:ring-2 focus:ring-primary/30"
                  />
                  {showCandidateList && candidates.length > 0 && (
                    <div className="absolute z-50 top-full mt-1 w-full bg-popover border rounded-lg shadow-lg max-h-40 overflow-y-auto">
                      {candidates.map(c=>(
                        <button type="button" key={c.id} className="w-full text-left px-3 py-2 hover:bg-muted flex items-center gap-2 text-sm" onMouseDown={()=>{setSelectedCandidate(c);setCandidateSearch('');setShowCandidateList(false)}}>
                          <UserPlus className="size-3.5 text-muted-foreground shrink-0"/>
                          <div className="min-w-0"><p className="truncate font-medium">{c.name}</p>{c.job_title&&<p className="text-[11px] text-muted-foreground truncate">{c.job_title}</p>}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Vacancy selection */}
          {!event && selectedCandidate && (
            <div className="space-y-2">
              <label htmlFor="vacancy-search" className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">{ru ? 'Вакансия' : 'Vacancy'}</label>
              {selectedVacancy ? (
                <div className="flex items-center gap-2 p-2.5 rounded-lg border bg-muted/50">
                  <Briefcase className="size-4 text-muted-foreground shrink-0"/>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{selectedVacancy.title}</p>
                    <p className="text-[11px] text-muted-foreground truncate">{selectedVacancy.company}{selectedVacancy.area&&` · ${selectedVacancy.area}`}</p>
                  </div>
                  <button type="button" onClick={()=>{setSelectedVacancy(null);setVacancySearch('')}} className="size-6 rounded-full flex items-center justify-center hover:bg-muted"><X className="size-3"/></button>
                </div>
              ) : (
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"/>
                  <input
                    id="vacancy-search"
                    placeholder={ru ? 'Поиск вакансии...' : 'Search vacancy...'}
                    value={vacancySearch}
                    onChange={e=>searchVacancies(e.target.value)}
                    onFocus={()=>vacancies.length>0&&setShowVacancyList(true)}
                    onBlur={()=>setTimeout(()=>setShowVacancyList(false),200)}
                    className="w-full h-10 pl-9 pr-3 text-sm rounded-lg bg-muted border border-border outline-none focus:ring-2 focus:ring-primary/30"
                  />
                  {showVacancyList && vacancies.length > 0 && (
                    <div className="absolute z-50 top-full mt-1 w-full bg-popover border rounded-lg shadow-lg max-h-40 overflow-y-auto">
                      {vacancies.map(v=>(
                        <button type="button" key={v.id} className="w-full text-left px-3 py-2 hover:bg-muted flex items-center gap-2 text-sm" onMouseDown={()=>{setSelectedVacancy(v);setVacancySearch('');setShowVacancyList(false)}}>
                          <Briefcase className="size-3.5 text-muted-foreground shrink-0"/>
                          <div className="min-w-0"><p className="truncate font-medium">{v.title}</p><p className="text-[11px] text-muted-foreground truncate">{v.company}</p></div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {selectedCandidate && selectedVacancy && (
            <p className="text-[11px] text-muted-foreground">
              {ru
                ? 'Кандидату будет отправлено приглашение на собеседование по выбранной вакансии'
                : 'An interview invitation will be sent to the candidate for the selected vacancy'}
            </p>
          )}

          {!event && (eventType==='interview'||eventType==='meeting') && (
            <button type="button" onClick={()=>setCreateMeeting(!createMeeting)} className={cn('w-full flex items-center gap-3 p-3 rounded-xl border transition-all', createMeeting?'border-primary/30 bg-primary/5':'border-border hover:bg-muted/50')}>
              <div className={cn('size-9 rounded-lg flex items-center justify-center', createMeeting?'bg-primary text-primary-foreground':'bg-muted text-muted-foreground')}><Video className="size-4"/></div>
              <div className="flex-1 text-left">
                <p className="text-sm font-medium">{ru ? 'Видеоконференция' : 'Video conference'}</p>
                <p className="text-[11px] text-muted-foreground">{ru ? 'Создать комнату автоматически' : 'Create room automatically'}</p>
              </div>
              <div className={cn('size-5 rounded border-2 flex items-center justify-center', createMeeting?'bg-primary border-primary':'border-muted-foreground/30')}>{createMeeting && <Check className="size-3 text-primary-foreground"/>}</div>
            </button>
          )}
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted-foreground">{ru ? 'Цвет' : 'Color'}</span>
            <div className="flex gap-1.5">{COLORS.map(c=>(
              <button type="button" key={c} aria-label={`Цвет ${c}`} onClick={()=>setColor(c)} className={cn('size-6 rounded-full transition-all', color===c?'ring-2 ring-offset-2 ring-offset-card ring-primary scale-110':'hover:scale-110')} style={{backgroundColor:c}}/>
            ))}</div>
          </div>
        </div>
        <div className="px-5 py-4 border-t flex items-center gap-3">
          {event && onDelete && <Button variant="ghost" size="icon" className="text-destructive hover:text-destructive" onClick={onDelete}><Trash2 className="size-4"/></Button>}
          <div className="flex-1"/>
          <Button variant="ghost" onClick={onClose}>{ru ? 'Отмена' : 'Cancel'}</Button>
          <Button onClick={submit} disabled={submitting}>
            {submitting ? (ru ? 'Создание...' : 'Saving...') : event ? (ru ? 'Сохранить' : 'Save') : (ru ? 'Создать' : 'Create')}
          </Button>
        </div>
      </div>
    </dialog>
  )
}

/* ================================================================
   CurrentTimeLine — red line showing current time
   ================================================================ */

function CurrentTimeLine({ hourHeight }: { hourHeight: number }) {
  const [now, setNow] = useState(new Date())
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t) }, [])
  const mins = now.getHours() * 60 + now.getMinutes()
  const top = (mins / 60) * hourHeight
  return (
    <div className="absolute left-0 right-0 z-20 pointer-events-none" style={{ top }}>
      <div className="flex items-center">
        <div className="size-2.5 rounded-full bg-red-500 -ml-[5px] shrink-0" />
        <div className="flex-1 h-[2px] bg-red-500" />
      </div>
    </div>
  )
}

/* ================================================================
   TimelineGrid — shared hourly grid for Day & Week views
   ================================================================ */

function TimelineGrid({
  days, events, hourHeight, todayKey, onClickSlot, onClickEvent, onDayClick, weekdays,
}: {
  days: Date[]
  events: CalendarEvent[]
  hourHeight: number
  todayKey: string
  onClickSlot: (dateKey: string, hour: number) => void
  onClickEvent: (ev: CalendarEvent) => void
  onDayClick?: (d: Date) => void
  weekdays: string[]
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const isSingle = days.length === 1

  // scroll to ~7am on mount
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 7 * hourHeight
  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  }, [hourHeight, days[0]?.toISOString()])

  // group events by day key
  const evMap = useMemo(() => {
    const m: Record<string, CalendarEvent[]> = {}
    for (const ev of events) {
      const s = ev.start_at.slice(0, 10)
      const e = ev.end_at.slice(0, 10)
      let cur = s
      while (cur <= e) { (m[cur] ??= []).push(ev); const [y,mo,da] = cur.split('-').map(Number); const nd = new Date(y, mo-1, da+1); cur = dk(nd) }
    }
    return m
  }, [events])

  const totalHeight = 24 * hourHeight

  return (
    <div ref={scrollRef} className="flex-1 overflow-auto relative">
      {/* Sticky week header — inside scroll container so columns align perfectly */}
      {!isSingle && onDayClick && (
        <div className="flex border-b sticky top-0 z-10 bg-card w-full">
          <div className="w-14 shrink-0 border-r" />
          {days.map(d => {
            const key = dk(d)
            const isToday = key === todayKey
            const dow = (d.getDay() + 6) % 7
            return (
              <button
                type="button"
                key={key}
                onClick={() => onDayClick(d)}
                className={cn(
                  'flex-1 flex flex-col items-center py-2 cursor-pointer transition-colors hover:bg-accent/30',
                  'border-r',
                  isToday && 'bg-primary/5'
                )}
              >
                <span className={cn('text-[11px] font-medium uppercase', dow>=5?'text-muted-foreground/60':'text-muted-foreground')}>{weekdays[dow]}</span>
                <span className={cn(
                  'text-lg font-bold tabular-nums mt-0.5 size-8 rounded-full flex items-center justify-center',
                  isToday && 'bg-primary text-primary-foreground'
                )}>{d.getDate()}</span>
              </button>
            )
          })}
        </div>
      )}
      <div className="flex min-h-0 w-full" style={{ height: totalHeight }}>
        {/* Time gutter */}
        <div className="w-14 shrink-0 border-r bg-card relative" style={{ height: totalHeight }}>
          {HOURS.map(h => (
            <div key={h} className="absolute left-0 right-0 flex items-start justify-end pr-2" style={{ top: h * hourHeight, height: hourHeight }}>
              <span className="text-[10px] text-muted-foreground -mt-[7px] font-medium tabular-nums">
                {String(h).padStart(2,'0')}:00
              </span>
            </div>
          ))}
        </div>

        {/* Day columns */}
        {days.map((day) => {
          const key = dk(day)
          const isToday = key === todayKey
          const dayEvs = evMap[key] || []
          const layout = layoutEvents(dayEvs, key)

          return (
            <div
              key={key}
              className={cn(
                'flex-1 relative',
                'border-r',
                isToday && 'bg-primary/[0.02]'
              )}
              style={{ height: totalHeight }}
            >
              {/* Hour lines */}
              {HOURS.map(h => (
                <button
                  type="button"
                  key={h}
                  className="absolute left-0 right-0 border-t border-border/40 cursor-pointer hover:bg-accent/20 transition-colors"
                  style={{ top: h * hourHeight, height: hourHeight }}
                  onClick={() => onClickSlot(key, h)}
                >
                  {/* half-hour dashed line */}
                  <div className="absolute left-0 right-0 border-t border-dashed border-border/20" style={{ top: hourHeight / 2 }} />
                </button>
              ))}

              {/* Events */}
              {layout.map(({ ev, col, totalCols }) => {
                const evStartDate = ev.start_at.slice(0, 10)
                const evEndDate = ev.end_at.slice(0, 10)
                const startM = evStartDate < key ? 0 : minsFromMidnight(ev.start_at)
                const endM = evEndDate > key ? 1440 : minsFromMidnight(ev.end_at)
                const dur = Math.max(15, endM - startM)
                const top = (startM / 60) * hourHeight
                const height = Math.max((dur / 60) * hourHeight, 20)
                const colW = 100 / totalCols
                const left = col * colW
                const width = colW

                return (
                  <button
                    type="button"
                    key={ev.id}
                    onClick={(e) => { e.stopPropagation(); onClickEvent(ev) }}
                    className="absolute rounded-md border border-l-[3px] cursor-pointer overflow-hidden group transition-shadow hover:shadow-lg hover:z-30 text-left"
                    style={{
                      top, height,
                      left: `calc(${left}% + 2px)`,
                      width: `calc(${width}% - 4px)`,
                      backgroundColor: ev.color + '18',
                      borderColor: ev.color + '40',
                      borderLeftColor: ev.color,
                    }}
                  >
                    <div className="px-1.5 py-1 h-full overflow-hidden">
                      <p className="text-[11px] font-semibold leading-tight truncate" style={{ color: ev.color }}>{ev.title}</p>
                      {height > 35 && (
                        <p className="text-[10px] text-muted-foreground mt-0.5 truncate">{fmtT(ev.start_at)} – {fmtT(ev.end_at)}</p>
                      )}
                      {height > 55 && ev.location && (
                        <p className="text-[10px] text-muted-foreground truncate flex items-center gap-0.5 mt-0.5">
                          <MapPin className="size-2.5 shrink-0" />{ev.location}
                        </p>
                      )}
                      {height > 55 && ev.meeting_room_id && (
                        <div className="flex items-center gap-0.5 mt-0.5">
                          <Video className="size-2.5 text-blue-500" />
                          <span className="text-[10px] text-blue-500 font-medium">Video</span>
                        </div>
                      )}
                    </div>
                  </button>
                )
              })}

              {/* Current time line */}
              {isToday && <CurrentTimeLine hourHeight={hourHeight} />}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ================================================================
   DayView — single day timeline
   ================================================================ */

function DayView({ date, events, hourHeight, todayKey, onClickSlot, onClickEvent, weekdaysFull, months, weekdays }: {
  date: Date; events: CalendarEvent[]; hourHeight: number; todayKey: string
  onClickSlot: (dk: string, h: number) => void; onClickEvent: (ev: CalendarEvent) => void
  weekdaysFull: string[]; months: string[]; weekdays: string[]
}) {
  const key = dk(date)
  const isToday = key === todayKey
  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Day header */}
      <div className={cn('flex items-center gap-3 px-4 py-2 border-b shrink-0', isToday && 'bg-primary/5')}>
        <div className="w-14 shrink-0" /> {/* gutter spacer */}
        <div className="flex items-center gap-2">
          <span className={cn(
            'text-2xl font-bold tabular-nums',
            isToday && 'text-primary'
          )}>{date.getDate()}</span>
          <div>
            <p className="text-sm font-medium">{weekdaysFull[(date.getDay()+6)%7]}</p>
            <p className="text-[11px] text-muted-foreground">{months[date.getMonth()]} {date.getFullYear()}</p>
          </div>
        </div>
      </div>
      <TimelineGrid days={[date]} events={events} hourHeight={hourHeight} todayKey={todayKey} onClickSlot={onClickSlot} onClickEvent={onClickEvent} weekdays={weekdays} />
    </div>
  )
}

/* ================================================================
   WeekView — 7-day timeline columns
   ================================================================ */

function WeekView({ weekStart, events, hourHeight, todayKey, onClickSlot, onClickEvent, onDayClick, weekdays }: {
  weekStart: Date; events: CalendarEvent[]; hourHeight: number; todayKey: string
  onClickSlot: (dk: string, h: number) => void; onClickEvent: (ev: CalendarEvent) => void
  onDayClick: (d: Date) => void; weekdays: string[]
}) {
  const days = useMemo(() => Array.from({length:7},(_,i)=>addDays(weekStart,i)), [weekStart])

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      <TimelineGrid
        days={days} events={events} hourHeight={hourHeight} todayKey={todayKey}
        onClickSlot={onClickSlot} onClickEvent={onClickEvent} onDayClick={onDayClick} weekdays={weekdays}
      />
    </div>
  )
}

/* ================================================================
   MonthView — classic calendar grid with event dots/labels
   ================================================================ */

function MonthView({ year, month, events, todayKey, selectedDate, onSelectDate, onClickEvent, onDoubleClickDay, weekdays }: {
  year: number; month: number; events: CalendarEvent[]
  todayKey: string; selectedDate: string
  onSelectDate: (k: string) => void; onClickEvent: (ev: CalendarEvent) => void
  onDoubleClickDay: (k: string) => void; weekdays: string[]
}) {
  const dim = daysInMonth(year, month)
  const fDow = firstDOW(year, month)
  const prevDim = daysInMonth(year, month === 0 ? 11 : month - 1)

  const evMap = useMemo(() => {
    const m: Record<string, CalendarEvent[]> = {}
    for (const ev of events) {
      const s = ev.start_at.slice(0,10)
      const e = ev.end_at.slice(0,10)
      let cur = s
      while (cur <= e) { (m[cur]??=[]).push(ev); const [y,mo,da] = cur.split('-').map(Number); const nd = new Date(y, mo-1, da+1); cur = dk(nd) }
    }
    return m
  }, [events])

  const totalCells = Math.ceil((fDow + dim) / 7) * 7
  const cells = useMemo(() => {
    const c: { day: number; key: string; cur: boolean; we: boolean }[] = []
    // prev
    const pm = month === 0 ? 11 : month - 1
    const py = month === 0 ? year - 1 : year
    for (let i = fDow - 1; i >= 0; i--) {
      const d = prevDim - i
      c.push({ day: d, key: `${py}-${String(pm+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`, cur: false, we: c.length%7>=5 })
    }
    // current
    for (let d = 1; d <= dim; d++) {
      c.push({ day: d, key: `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`, cur: true, we: c.length%7>=5 })
    }
    // next
    const nm = month === 11 ? 0 : month + 1
    const ny = month === 11 ? year + 1 : year
    for (let d = 1; c.length < totalCells; d++) {
      c.push({ day: d, key: `${ny}-${String(nm+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`, cur: false, we: c.length%7>=5 })
    }
    return c
  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  }, [year, month, dim, fDow])

  const rows = useMemo(() => {
    const r: typeof cells[] = []
    for (let i = 0; i < cells.length; i += 7) r.push(cells.slice(i, i + 7))
    return r
  }, [cells])

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Weekday header */}
      <div className="grid grid-cols-7 border-b bg-muted/30 shrink-0">
        {weekdays.map((d,i) => (
          <div key={d} className={cn('text-center text-[11px] font-semibold uppercase tracking-wider py-2', i>=5?'text-muted-foreground/60':'text-muted-foreground')}>{d}</div>
        ))}
      </div>
      {/* Grid */}
      <div className="flex-1 grid" style={{ gridTemplateRows: `repeat(${rows.length}, 1fr)` }}>
        {rows.map((week) => (
          <div key={week[0].key} className="grid grid-cols-7 min-h-0">
            {week.map(cell => {
              const dayEvs = evMap[cell.key] || []
              const isToday = cell.key === todayKey
              const isSel = cell.key === selectedDate
              return (
                <div
                  key={cell.key}
                  className={cn(
                    'border-b border-r p-1 transition-colors overflow-hidden relative group',
                    !cell.cur && 'bg-muted/20',
                    cell.we && cell.cur && 'bg-muted/10',
                    isSel && 'bg-primary/5 ring-1 ring-inset ring-primary/20',
                    !isSel && 'hover:bg-accent/30',
                  )}
                >
                  <button
                    type="button"
                    aria-label={`День ${cell.day}`}
                    onClick={() => onSelectDate(cell.key)}
                    onDoubleClick={() => onDoubleClickDay(cell.key)}
                    className="absolute inset-0 cursor-pointer"
                  />
                  <div className="flex items-center justify-between mb-0.5">
                    <span className={cn(
                      'text-xs font-medium inline-flex items-center justify-center size-6 rounded-full',
                      isToday && 'bg-primary text-primary-foreground',
                      !cell.cur && 'text-muted-foreground/40',
                      cell.cur && !isToday && 'text-foreground',
                    )}>{cell.day}</span>
                    <button type="button" aria-label="Добавить событие" onClick={e=>{e.stopPropagation();onDoubleClickDay(cell.key)}} className="relative z-10 size-5 rounded flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-muted transition-all">
                      <Plus className="size-3 text-muted-foreground"/>
                    </button>
                  </div>
                  <div className="space-y-[1px] overflow-hidden">
                    {dayEvs.slice(0,3).map(ev => (
                      <button type="button" key={ev.id} onClick={e=>{e.stopPropagation();onClickEvent(ev)}}
                        className="relative z-10 w-full text-left text-[10px] leading-tight truncate px-1.5 py-[2px] rounded-[3px] font-medium hover:opacity-80"
                        style={{backgroundColor:ev.color+'18',color:ev.color}}>
                        {fmtT(ev.start_at)} {ev.title}
                      </button>
                    ))}
                    {dayEvs.length>3 && <span className="text-[10px] text-muted-foreground/60 px-1">+{dayEvs.length-3}</span>}
                  </div>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}

/* ================================================================
   EventDetailPanel — right sidebar event info
   ================================================================ */

function EventDetailPanel({ event, onEdit, onJoin, onCopyLink, onClose, ru }: {
  event: CalendarEvent; onEdit: () => void; onJoin?: () => void; onCopyLink?: () => void; onClose: () => void; ru: boolean
}) {
  const EVENT_TYPES_LABELS: Record<string, string> = {
    interview: ru ? 'Собеседование' : 'Interview',
    meeting:   ru ? 'Встреча'       : 'Meeting',
    task:      ru ? 'Задача'        : 'Task',
    reminder:  ru ? 'Напоминание'   : 'Reminder',
  }
  const typeLabel = EVENT_TYPES_LABELS[event.event_type] || EVENT_TYPES_LABELS['meeting']
  return (
    <div className="animate-in slide-in-from-right-4 duration-200 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <div className="size-2.5 rounded-full shrink-0" style={{backgroundColor:event.color}} />
            <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">{typeLabel}</span>
          </div>
          <h3 className="font-semibold text-base leading-tight">{event.title}</h3>
        </div>
        <div className="flex gap-1">
          <button type="button" onClick={onEdit} className="size-7 rounded-lg flex items-center justify-center hover:bg-muted"><Edit2 className="size-3.5"/></button>
          <button type="button" onClick={onClose} className="size-7 rounded-lg flex items-center justify-center hover:bg-muted"><X className="size-3.5"/></button>
        </div>
      </div>
      <div className="space-y-2.5">
        <div className="flex items-center gap-2.5 text-sm"><Clock className="size-4 text-muted-foreground shrink-0"/><div><p className="font-medium">{fmtD(event.start_at, ru)}</p><p className="text-xs text-muted-foreground">{fmtT(event.start_at)} – {fmtT(event.end_at)}</p></div></div>
        {event.location && <div className="flex items-center gap-2.5 text-sm"><MapPin className="size-4 text-muted-foreground shrink-0"/><span className="truncate">{event.location}</span></div>}
        {event.description && <p className="text-sm text-muted-foreground leading-relaxed pl-[26px]">{event.description}</p>}
      </div>
      {event.meeting_room_id && (
        <div className="space-y-2 pt-1">
          {onJoin && <Button size="sm" className="w-full" onClick={onJoin}><Video className="size-4 mr-2"/>{ru ? 'Присоединиться' : 'Join'}</Button>}
          {onCopyLink && <Button size="sm" variant="outline" className="w-full" onClick={onCopyLink}><Copy className="size-4 mr-2"/>{ru ? 'Скопировать ссылку' : 'Copy link'}</Button>}
        </div>
      )}
    </div>
  )
}

/* ── Integration providers config ────────────────────────── */

function getProviders(ru: boolean) {
  return [
    {
      id: 'google',
      name: 'Google Calendar',
      icon: '/integrations/google-calendar.svg',
      color: '#4285F4',
      description: ru ? 'Подпишитесь на iCal-ленту в Google Calendar' : 'Subscribe to the iCal feed in Google Calendar',
      helpUrl: 'https://support.google.com/calendar/answer/37100',
    },
    {
      id: 'outlook',
      name: 'Microsoft Outlook',
      icon: '/integrations/outlook.svg',
      color: '#0078D4',
      description: ru ? 'Подпишитесь на iCal-ленту в Outlook' : 'Subscribe to the iCal feed in Outlook',
      helpUrl: 'https://support.microsoft.com/ru-ru/office/cff1429c-5af6-41ec-a5b4-74f2c278e98c',
    },
    {
      id: 'yandex',
      name: 'Яндекс Календарь',
      icon: '/integrations/yandex-calendar.svg',
      color: '#FC3F1D',
      description: ru ? 'Подпишитесь на iCal-ленту в Яндекс Календаре' : 'Subscribe to the iCal feed in Яндекс Календарь',
      helpUrl: 'https://yandex.ru/support/calendar/common/subscribe.html',
    },
    {
      id: 'notion',
      name: 'Notion',
      icon: '/integrations/notion.svg',
      color: '#000000',
      description: ru ? 'Импортируйте .ics файл в базу данных Notion' : 'Import .ics file into a Notion database',
      helpUrl: 'https://www.notion.so/help/import-data-into-notion',
    },
    {
      id: 'zapier',
      name: 'Zapier',
      icon: '/integrations/zapier.svg',
      color: '#FF4A00',
      description: ru ? 'Автоматизация через вебхуки: события календаря → 5000+ сервисов' : 'Automation via webhooks: calendar events → 5000+ services',
      helpUrl: 'https://zapier.com/apps/webhook/integrations',
      isWebhook: true,
    },
    {
      id: 'make',
      name: 'Make (Integromat)',
      icon: '/integrations/make.svg',
      color: '#6D00CC',
      description: ru ? 'Сценарии автоматизации: события → CRM, мессенджеры, таблицы' : 'Automation scenarios: events → CRM, messengers, spreadsheets',
      helpUrl: 'https://www.make.com/en/help/tools/webhooks',
      isWebhook: true,
    },
  ] as const
}

function IntegrationsPanel({ onClose, integrations, icalUrl, onToggle, onCopyUrl, icalCopied, webhooks, onCreateWebhook, onDeleteWebhook, onTestWebhook, ru }: {
  onClose: () => void
  integrations: { provider: string; enabled: boolean; last_synced_at?: string }[]
  icalUrl: string | null
  onToggle: (provider: string, enabled: boolean) => void
  onCopyUrl: () => void
  icalCopied: boolean
  webhooks: { id: string; url: string; secret: string; events: string[]; is_active: boolean }[]
  onCreateWebhook: (url: string) => void
  onDeleteWebhook: (id: string) => void
  onTestWebhook: (id: string) => void
  ru: boolean
}) {
  const [webhookUrl, setWebhookUrl] = useState('')
  const [copiedSecret, setCopiedSecret] = useState<string | null>(null)
  const PROVIDERS = getProviders(ru)

  return (
    <dialog open className="fixed inset-0 z-50 flex items-center justify-center">
      <button type="button" aria-label="Закрыть" className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-card border rounded-2xl shadow-2xl w-full max-w-lg mx-4 max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b">
          <div>
            <h2 className="text-lg font-bold">{ru ? 'Интеграции' : 'Integrations'}</h2>
            <p className="text-xs text-muted-foreground">{ru ? 'Синхронизация с внешними календарями и автоматизация' : 'Sync with external calendars and automation'}</p>
          </div>
          <button type="button" onClick={onClose} className="size-8 rounded-lg flex items-center justify-center hover:bg-muted"><X className="size-4" /></button>
        </div>

        {/* iCal URL section */}
        <div className="p-5 border-b space-y-3">
          <div className="flex items-center gap-2">
            <Link2 className="size-4 text-muted-foreground" />
            <span className="text-sm font-semibold">{ru ? 'iCal-подписка (универсальная)' : 'iCal subscription (universal)'}</span>
          </div>
          <p className="text-xs text-muted-foreground">
            {ru
              ? 'Скопируйте ссылку и добавьте как подписку в любой календарь. События будут обновляться автоматически.'
              : 'Copy the link and add it as a subscription in any calendar app. Events will update automatically.'}
          </p>
          {icalUrl ? (
            <div className="flex gap-2">
              <input aria-label="Поле ввода" type="text" readOnly value={icalUrl} className="flex-1 bg-muted rounded-lg px-3 py-2 text-xs font-mono text-muted-foreground truncate border" />
              <Button size="sm" variant={icalCopied ? 'default' : 'outline'} onClick={onCopyUrl} className="shrink-0">
                {icalCopied
                  ? <><Check className="size-3.5 mr-1" />{ru ? 'Скопировано' : 'Copied'}</>
                  : <><Copy className="size-3.5 mr-1" />{ru ? 'Копировать' : 'Copy'}</>}
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <RefreshCw className="size-3 animate-spin" /> {ru ? 'Загрузка...' : 'Loading...'}
            </div>
          )}
        </div>

        {/* Calendar provider cards */}
        <div className="p-5 space-y-3 border-b">
          <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">{ru ? 'Календари' : 'Calendars'}</p>
          {PROVIDERS.flatMap(provider => {
            if ('isWebhook' in provider && provider.isWebhook) return []
            const integration = integrations.find(i => i.provider === provider.id)
            const isConnected = integration?.enabled
            return [(
              <div key={provider.id} className={cn('rounded-xl border p-4 transition-colors', isConnected ? 'border-primary/30 bg-primary/5' : 'hover:bg-muted/50')}>
                <div className="flex items-center gap-3">
                  <div className="size-10 rounded-xl flex items-center justify-center shrink-0 overflow-hidden" style={{ backgroundColor: provider.color + '10' }}>
                    <img src={provider.icon} alt={provider.name} className="size-7" onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold">{provider.name}</p>
                      {isConnected && <span className="text-[10px] font-bold uppercase tracking-wider text-primary bg-primary/10 px-1.5 py-0.5 rounded">{ru ? 'Подключен' : 'Connected'}</span>}
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-0.5">{provider.description}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {provider.helpUrl && (
                      <a href={provider.helpUrl} target="_blank" rel="noopener noreferrer"
                        className="size-8 rounded-lg flex items-center justify-center hover:bg-muted text-muted-foreground hover:text-foreground transition-colors" title={ru ? 'Инструкция' : 'Instructions'}>
                        <ExternalLink className="size-3.5" />
                      </a>
                    )}
                    <Button size="sm" variant={isConnected ? 'destructive' : 'default'} onClick={() => onToggle(provider.id, !isConnected)}>
                      {isConnected ? (ru ? 'Отключить' : 'Disconnect') : (ru ? 'Подключить' : 'Connect')}
                    </Button>
                  </div>
                </div>
              </div>
            )]
          })}
        </div>

        {/* Zapier / Make — Webhook section */}
        <div className="p-5 space-y-3">
          <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">{ru ? 'Автоматизация (Webhooks)' : 'Automation (Webhooks)'}</p>

          {PROVIDERS.flatMap(provider => ('isWebhook' in provider && provider.isWebhook) ? [(
            <div key={provider.id} className="rounded-xl border p-4 hover:bg-muted/50 transition-colors">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-xl flex items-center justify-center shrink-0 overflow-hidden" style={{ backgroundColor: provider.color + '10' }}>
                  <img src={provider.icon} alt={provider.name} className="size-7" onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold">{provider.name}</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">{provider.description}</p>
                </div>
                <a href={provider.helpUrl} target="_blank" rel="noopener noreferrer"
                  className="size-8 rounded-lg flex items-center justify-center hover:bg-muted text-muted-foreground hover:text-foreground transition-colors shrink-0" title={ru ? 'Инструкция' : 'Instructions'}>
                  <ExternalLink className="size-3.5" />
                </a>
              </div>
            </div>
          )] : [])}

          {/* Webhook management */}
          <div className="rounded-xl border p-4 space-y-3 bg-muted/30">
            <p className="text-xs font-semibold">{ru ? 'Добавить Webhook' : 'Add Webhook'}</p>
            <p className="text-[11px] text-muted-foreground">
              {ru
                ? 'Вставьте URL из Zapier (Catch Hook) или Make (Custom Webhook). «Траектория» будет отправлять события при создании, изменении или удалении событий календаря.'
                : 'Paste the URL from Zapier (Catch Hook) or Make (Custom Webhook). Trajectory will send events when calendar events are created, updated, or deleted.'}
            </p>
            <div className="flex gap-2">
              <Input placeholder="https://hooks.zapier.com/..." value={webhookUrl} onChange={e => setWebhookUrl(e.target.value)} className="text-xs h-9" />
              <Button size="sm" disabled={!webhookUrl.trim()} onClick={() => { onCreateWebhook(webhookUrl.trim()); setWebhookUrl('') }}>
                <Plus className="size-3.5 mr-1" />{ru ? 'Добавить' : 'Add'}
              </Button>
            </div>

            {/* Events legend */}
            <div className="flex flex-wrap gap-1.5">
              {['event.created', 'event.updated', 'event.deleted', 'meeting.started', 'meeting.ended'].map(ev => (
                <span key={ev} className="text-[9px] font-mono bg-muted px-1.5 py-0.5 rounded border">{ev}</span>
              ))}
            </div>
          </div>

          {/* Active webhooks list */}
          {webhooks.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold">{ru ? `Активные вебхуки (${webhooks.length})` : `Active webhooks (${webhooks.length})`}</p>
              {webhooks.map(wh => (
                <div key={wh.id} className="rounded-lg border p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="flex-1 text-xs font-mono truncate text-muted-foreground">{wh.url}</span>
                    <Button size="sm" variant="outline" className="h-7 text-[10px] shrink-0" onClick={() => onTestWebhook(wh.id)}>Test</Button>
                    <Button size="sm" variant="destructive" className="h-7 text-[10px] shrink-0" onClick={() => onDeleteWebhook(wh.id)}>
                      <Trash2 className="size-3" />
                    </Button>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-muted-foreground">Secret:</span>
                    <code className="text-[10px] font-mono bg-muted px-1.5 py-0.5 rounded flex-1 truncate">{wh.secret.slice(0, 12)}...</code>
                    <button type="button" className="text-[10px] text-primary hover:underline" onClick={() => {
                      navigator.clipboard.writeText(wh.secret)
                      setCopiedSecret(wh.id)
                      setTimeout(() => setCopiedSecret(null), 2000)
                    }}>
                      {copiedSecret === wh.id ? (ru ? 'Скопировано!' : 'Copied!') : (ru ? 'Копировать' : 'Copy')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </dialog>
  )
}

/* ================================================================
   MAIN COMPONENT
   ================================================================ */

export default function EmployerCalendar() {
  const navigate = useNavigate()
  const { language } = useAppStore()
  const ru = language === 'ru'

  const MONTHS = ru ? MONTHS_RU : MONTHS_EN
  const MONTHS_SHORT = ru ? MONTHS_SHORT_RU : MONTHS_SHORT_EN
  const WEEKDAYS = ru ? WEEKDAYS_RU : WEEKDAYS_EN
  const WEEKDAYS_FULL = ru ? WEEKDAYS_FULL_RU : WEEKDAYS_FULL_EN

  const today = new Date()
  const todayKey = dk(today)

  /* ── State ─────────────────────────────────────────────── */
  const [st, setSt] = useState({
    view: 'week' as ViewMode, currentDate: today, selectedDate: dk(new Date()),
    events: [] as CalendarEvent[], loading: true,
    editEvent: undefined as CalendarEvent | null | undefined, editInitialHour: undefined as number | undefined,
    focusedEvent: null as CalendarEvent | null, zoom: 1,
    showIntegrations: false,
    integrations: [] as { provider: string; enabled: boolean; last_synced_at?: string }[],
    icalToken: null as string | null, icalCopied: false, webhooks: [] as Webhook[],
  })
  const { view, currentDate, selectedDate, events, loading, editEvent, editInitialHour, focusedEvent, zoom, showIntegrations, integrations, icalToken, icalCopied, webhooks } = st
  const setView = (v: ViewMode) => setSt(s => ({ ...s, view: v }))
  const setCurrentDate = (v: Date) => setSt(s => ({ ...s, currentDate: v }))
  const setSelectedDate = (v: string) => setSt(s => ({ ...s, selectedDate: v }))
  const setEvents = (v: CalendarEvent[] | ((p: CalendarEvent[]) => CalendarEvent[])) => setSt(s => ({ ...s, events: typeof v === 'function' ? v(s.events) : v }))
  const setLoading = (v: boolean) => setSt(s => ({ ...s, loading: v }))
  const setEditEvent = (v: CalendarEvent | null | undefined) => setSt(s => ({ ...s, editEvent: v }))
  const setEditInitialHour = (v: number | undefined) => setSt(s => ({ ...s, editInitialHour: v }))
  const setFocusedEvent = (v: CalendarEvent | null) => setSt(s => ({ ...s, focusedEvent: v }))
  const setZoom = (v: number) => setSt(s => ({ ...s, zoom: v }))
  const setShowIntegrations = (v: boolean) => setSt(s => ({ ...s, showIntegrations: v }))
  const setIntegrations = (v: { provider: string; enabled: boolean; last_synced_at?: string }[]) => setSt(s => ({ ...s, integrations: v }))
  const setIcalToken = (v: string | null) => setSt(s => ({ ...s, icalToken: v }))
  const setIcalCopied = (v: boolean) => setSt(s => ({ ...s, icalCopied: v }))
  const setWebhooks = (v: Webhook[] | ((p: Webhook[]) => Webhook[])) => setSt(s => ({ ...s, webhooks: typeof v === 'function' ? v(s.webhooks) : v }))

  const hourHeight = HOUR_H * zoom

  /* derived month/year for month view */
  const curMonth = currentDate.getMonth()
  const curYear = currentDate.getFullYear()

  /* ── Data loading ──────────────────────────────────────── */
  const loadEvents = useCallback(() => {
    setLoading(true)
    // wide range: 2 months around current
    const pad = (n: number) => String(n).padStart(2, '0')
    const sDate = new Date(curYear, curMonth - 1, 1)
    const eDate = new Date(curYear, curMonth + 2, 0)
    const s = `${sDate.getFullYear()}-${pad(sDate.getMonth()+1)}-${pad(sDate.getDate())}T00:00:00`
    const e = `${eDate.getFullYear()}-${pad(eDate.getMonth()+1)}-${pad(eDate.getDate())}T23:59:59`
    api.getCalendarEvents(s, e).then(setEvents).catch(() => {}).finally(() => setLoading(false))
  }, [curYear, curMonth])

  // react-doctor-disable-next-line react-doctor/no-derived-state
  useEffect(() => { loadEvents() }, [loadEvents])

  /* ── Integrations ───────────────────────────────────────── */
  const loadIntegrations = useCallback(async () => {
    try {
      const [intgs, tokenRes, whs] = await Promise.all([
        api.getIntegrations(),
        api.getIcalToken(),
        api.getWebhooks(),
      ])
      setIntegrations(intgs)
      setIcalToken(tokenRes.token)
      setWebhooks(whs)
    } catch {}
  }, [])

  // loadIntegrations is called directly in onClick handler below

  const icalUrl = icalToken ? `${window.location.origin}/api/calendar/export.ics?token=${icalToken}` : null

  const handleToggleIntegration = async (provider: string, enabled: boolean) => {
    try {
      await api.toggleIntegration(provider, enabled)
      await loadIntegrations()
      toast.success(enabled ? (ru ? 'Подключено' : 'Connected') : (ru ? 'Отключено' : 'Disconnected'))
    } catch (err: any) { toast.error(err.message) }
  }

  const handleCopyIcalUrl = () => {
    if (icalUrl) {
      navigator.clipboard.writeText(icalUrl)
      setIcalCopied(true)
      setTimeout(() => setIcalCopied(false), 2000)
    }
  }

  const handleCreateWebhook = async (url: string) => {
    try {
      await api.createWebhook(url)
      await loadIntegrations()
      toast.success(ru ? 'Webhook добавлен' : 'Webhook added')
    } catch (err: any) { toast.error(err.message) }
  }

  const handleDeleteWebhook = async (id: string) => {
    try {
      await api.deleteWebhook(id)
      await loadIntegrations()
      toast.success(ru ? 'Webhook удалён' : 'Webhook deleted')
    } catch (err: any) { toast.error(err.message) }
  }

  const handleTestWebhook = async (id: string) => {
    try {
      await api.testWebhook(id)
      toast.success(ru ? 'Тестовое событие отправлено' : 'Test event sent')
    } catch (err: any) { toast.error(err.message) }
  }

  /* ── Navigation ────────────────────────────────────────── */
  const goPrev = () => {
    if (view === 'day') setCurrentDate(d => addDays(d, -1))
    else if (view === 'week') setCurrentDate(d => addDays(d, -7))
    else { // month
      setCurrentDate(d => { const n = new Date(d); n.setMonth(n.getMonth()-1); return n })
    }
  }
  const goNext = () => {
    if (view === 'day') setCurrentDate(d => addDays(d, 1))
    else if (view === 'week') setCurrentDate(d => addDays(d, 7))
    else { setCurrentDate(d => { const n = new Date(d); n.setMonth(n.getMonth()+1); return n }) }
  }
  const goToday = () => { setCurrentDate(today); setSelectedDate(todayKey) }

  const weekStart = useMemo(() => startOfWeek(currentDate), [currentDate])

  /* Title for header */
  const headerTitle = useMemo(() => {
    if (view === 'day') return fmtDF(currentDate.toISOString(), ru)
    if (view === 'week') {
      const end = addDays(weekStart, 6)
      if (weekStart.getMonth() === end.getMonth()) return `${weekStart.getDate()} – ${end.getDate()} ${MONTHS[weekStart.getMonth()]} ${weekStart.getFullYear()}`
      return `${weekStart.getDate()} ${MONTHS_SHORT[weekStart.getMonth()]} – ${end.getDate()} ${MONTHS_SHORT[end.getMonth()]} ${end.getFullYear()}`
    }
    return `${MONTHS[curMonth]} ${curYear}`
  }, [view, currentDate, weekStart, curMonth, curYear, ru, MONTHS, MONTHS_SHORT])

  /* ── Zoom (Ctrl + wheel) ───────────────────────────────── */
  useEffect(() => {
    if (view === 'month') return
    const handler = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      setZoom(z => Math.max(0.4, Math.min(2.5, z + (e.deltaY > 0 ? -0.1 : 0.1))))
    }
    window.addEventListener('wheel', handler, { passive: false })
    return () => window.removeEventListener('wheel', handler)
  }, [view])

  /* ── Handlers ──────────────────────────────────────────── */
  const handleSave = async (data: any) => {
    try {
      if (editEvent && editEvent.id) {
        const u = await api.updateCalendarEvent(editEvent.id, data)
        setEvents(p => p.map(e => e.id === u.id ? u : e))
        toast.success(ru ? 'Обновлено' : 'Updated')
      } else {
        const c = await api.createCalendarEvent(data)
        setEvents(p => [...p, c])
        toast.success(ru ? 'Создано' : 'Created')
      }
      setEditEvent(undefined)
    } catch (err: any) { toast.error(err?.message || (ru ? 'Ошибка' : 'Error')) }
  }
  const handleDelete = async () => {
    if (!editEvent?.id) return
    try {
      await api.deleteCalendarEvent(editEvent.id)
      setEvents(p => p.filter(e => e.id !== editEvent.id))
      setFocusedEvent(null); toast.success(ru ? 'Удалено' : 'Deleted'); setEditEvent(undefined)
    } catch { toast.error(ru ? 'Ошибка удаления' : 'Delete error') }
  }
  const handleInstantMeeting = async () => {
    try { const { room_id } = await api.createInstantMeeting(); navigate(`/meeting/${room_id}`) }
    catch { toast.error(ru ? 'Ошибка создания встречи' : 'Failed to create meeting') }
  }
  const onClickSlot = (dateKey: string, hour: number) => {
    setSelectedDate(dateKey)
    setEditInitialHour(hour)
    setEditEvent(null)
  }
  const onClickEvent = (ev: CalendarEvent) => {
    setSelectedDate(ev.start_at.slice(0,10))
    setFocusedEvent(ev)
  }
  const joinMeeting = (id: string) => navigate(`/meeting/${id}`)
  const copyLink = (id: string) => { navigator.clipboard.writeText(`${window.location.origin}/meeting/${id}`); toast.success(ru ? 'Скопировано' : 'Copied') }

  /* ── Selected day events for right panel ─────────────── */
  const selectedEvents = useMemo(() => {
    return events.filter(e => e.start_at.slice(0,10) <= selectedDate && e.end_at.slice(0,10) >= selectedDate).sort((a,b) => a.start_at.localeCompare(b.start_at))
  }, [events, selectedDate])

  /* ── View label helper ─────────────────────────────────── */
  const viewLabel = (v: ViewMode) => {
    if (v === 'day') return ru ? 'День' : 'Day'
    if (v === 'week') return ru ? 'Неделя' : 'Week'
    return ru ? 'Месяц' : 'Month'
  }

  /* ================================================================
     Render
     ================================================================ */

  // suppress unused import warning — CalendarIntegration is used via api types
  void (loading as boolean)

  return (
    <div className="-m-4 md:-m-6 flex flex-col h-screen">
      {editEvent !== undefined && (
        <EventModal
          event={editEvent}
          initialDate={editEvent === null ? selectedDate : undefined}
          initialHour={editInitialHour}
          onSave={handleSave}
          onDelete={editEvent?.id ? handleDelete : undefined}
          onClose={() => { setEditEvent(undefined); setEditInitialHour(undefined) }}
          ru={ru}
        />
      )}

      {showIntegrations && (
        <IntegrationsPanel
          onClose={() => setShowIntegrations(false)}
          integrations={integrations}
          icalUrl={icalUrl}
          onToggle={handleToggleIntegration}
          onCopyUrl={handleCopyIcalUrl}
          icalCopied={icalCopied}
          webhooks={webhooks}
          onCreateWebhook={handleCreateWebhook}
          onDeleteWebhook={handleDeleteWebhook}
          onTestWebhook={handleTestWebhook}
          ru={ru}
        />
      )}

      {/* ── Top bar ─────────────────────────────────────── */}
      <div className="flex items-center justify-between px-3 md:px-5 py-2.5 border-b bg-card/80 backdrop-blur-sm shrink-0 gap-2">
        {/* Left: nav + title */}
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center">
            <button type="button" onClick={goPrev} className="size-8 rounded-lg flex items-center justify-center hover:bg-muted transition-colors"><ChevronLeft className="size-4"/></button>
            <button type="button" onClick={goNext} className="size-8 rounded-lg flex items-center justify-center hover:bg-muted transition-colors"><ChevronRight className="size-4"/></button>
          </div>
          <h1 className="text-base md:text-lg font-bold truncate">{headerTitle}</h1>
          <button type="button" onClick={goToday} className="text-xs font-medium text-primary px-2 py-1 rounded-md hover:bg-primary/5 transition-colors shrink-0">{ru ? 'Сегодня' : 'Today'}</button>
        </div>

        {/* Center: view switcher */}
        <div className="flex rounded-lg border overflow-hidden shrink-0">
          {(['day','week','month'] as ViewMode[]).map(v => (
            <button type="button" key={v} onClick={() => setView(v)} className={cn('px-3 py-1.5 text-xs font-medium transition-colors', view===v ? 'bg-primary text-primary-foreground' : 'hover:bg-muted text-muted-foreground')}>
              {viewLabel(v)}
            </button>
          ))}
        </div>

        {/* Right: actions */}
        <div className="flex items-center gap-2 shrink-0">
          {view !== 'month' && (
            <div className="hidden md:flex items-center gap-1 text-[10px] text-muted-foreground mr-1">
              <span>Zoom</span>
              <input aria-label="Поле ввода" type="range" min="0.4" max="2.5" step="0.1" value={zoom} onChange={e=>setZoom(Number(e.target.value))} className="w-16 h-1 accent-primary" />
              <span className="tabular-nums w-7">{Math.round(zoom*100)}%</span>
            </div>
          )}
          <Button variant="outline" size="sm" className="hidden sm:flex" onClick={() => { setShowIntegrations(true); loadIntegrations() }}><RefreshCw className="size-4 mr-1.5"/>{ru ? 'Интеграции' : 'Integrations'}</Button>
          <Button variant="outline" size="sm" className="hidden sm:flex" onClick={handleInstantMeeting}><Video className="size-4 mr-1.5"/>{ru ? 'Встреча' : 'Meeting'}</Button>
          <Button size="sm" onClick={() => { setEditInitialHour(undefined); setEditEvent(null) }}><Plus className="size-4 mr-1"/><span className="hidden sm:inline">{ru ? 'Событие' : 'Event'}</span></Button>
        </div>
      </div>

      {/* ── Main area ───────────────────────────────────── */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Calendar view area */}
        {view === 'day' && (
          <DayView date={currentDate} events={events} hourHeight={hourHeight} todayKey={todayKey} onClickSlot={onClickSlot} onClickEvent={onClickEvent} weekdaysFull={WEEKDAYS_FULL} months={MONTHS} weekdays={WEEKDAYS} />
        )}
        {view === 'week' && (
          <WeekView weekStart={weekStart} events={events} hourHeight={hourHeight} todayKey={todayKey} onClickSlot={onClickSlot} onClickEvent={onClickEvent}
            onDayClick={d => { setCurrentDate(d); setView('day') }} weekdays={WEEKDAYS} />
        )}
        {view === 'month' && (
          <MonthView year={curYear} month={curMonth} events={events} todayKey={todayKey} selectedDate={selectedDate}
            onSelectDate={k => { setSelectedDate(k); setFocusedEvent(null) }}
            onClickEvent={onClickEvent}
            onDoubleClickDay={k => { setSelectedDate(k); setEditInitialHour(undefined); setEditEvent(null) }}
            weekdays={WEEKDAYS} />
        )}

        {/* ── Right sidebar ─────────────────────────────── */}
        <div className="w-72 lg:w-80 border-l bg-card overflow-y-auto shrink-0 hidden md:block">
          <div className="flex items-center justify-between px-4 py-2.5 border-b shrink-0">
            <div>
              <p className="text-2xl font-bold tabular-nums">{selectedDate ? new Date(selectedDate+'T00:00:00').getDate() : ''}</p>
              <p className="text-xs text-muted-foreground">{selectedDate ? fmtDF(selectedDate+'T00:00:00', ru) : ''}</p>
            </div>
            <Button size="sm" variant="ghost" onClick={goToday}><CalIcon className="size-4"/></Button>
          </div>
          <div className="p-4 space-y-4">

            {/* Focused event detail */}
            {focusedEvent ? (
              <EventDetailPanel event={focusedEvent} onEdit={()=>setEditEvent(focusedEvent)}
                onJoin={focusedEvent.meeting_room_id?()=>joinMeeting(focusedEvent.meeting_room_id!):undefined}
                onCopyLink={focusedEvent.meeting_room_id?()=>copyLink(focusedEvent.meeting_room_id!):undefined}
                onClose={()=>setFocusedEvent(null)} ru={ru} />
            ) : (
              <>
                {selectedEvents.length === 0 ? (
                  <div className="text-center py-6">
                    <div className="size-10 rounded-full bg-muted flex items-center justify-center mx-auto mb-2"><CalIcon className="size-4 text-muted-foreground/40"/></div>
                    <p className="text-sm text-muted-foreground mb-2">{ru ? 'Нет событий' : 'No events'}</p>
                    <Button size="sm" variant="outline" onClick={()=>{setEditInitialHour(undefined);setEditEvent(null)}}><Plus className="size-3.5 mr-1"/>{ru ? 'Добавить' : 'Add'}</Button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">{ru ? 'События дня' : "Today's events"}</p>
                    {selectedEvents.map(ev => (
                      <button type="button" key={ev.id} onClick={()=>setFocusedEvent(ev)} className="w-full text-left p-2.5 rounded-xl border hover:bg-accent/30 transition-colors">
                        <div className="flex items-start gap-2.5">
                          <div className="w-1 self-stretch rounded-full shrink-0" style={{backgroundColor:ev.color}} />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">{ev.title}</p>
                            <p className="text-[11px] text-muted-foreground">{fmtT(ev.start_at)} – {fmtT(ev.end_at)}</p>
                          </div>
                          {ev.meeting_room_id && <Video className="size-3.5 text-blue-500 shrink-0 mt-0.5"/>}
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {/* Upcoming */}
                <div className="pt-3 border-t">
                  <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">{ru ? 'Ближайшие' : 'Upcoming'}</p>
                  <div className="space-y-1">
                    {events
                      .filter(e => e.start_at >= nowIso() && !e.is_cancelled)
                      .sort((a,b) => a.start_at.localeCompare(b.start_at))
                      .slice(0, 5)
                      .map(ev => (
                        <button type="button" key={ev.id} onClick={()=>{setSelectedDate(ev.start_at.slice(0,10));setFocusedEvent(ev)}} className="w-full text-left p-2 rounded-lg hover:bg-accent/30 transition-colors">
                          <div className="flex items-center gap-2">
                            <div className="w-1 h-7 rounded-full shrink-0" style={{backgroundColor:ev.color}} />
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-medium truncate">{ev.title}</p>
                              <p className="text-[10px] text-muted-foreground">{fmtD(ev.start_at, ru)}, {fmtT(ev.start_at)}</p>
                            </div>
                          </div>
                        </button>
                      ))
                    }
                    {events.filter(e => e.start_at >= nowIso() && !e.is_cancelled).length === 0 && (
                      <p className="text-xs text-muted-foreground text-center py-2">{ru ? 'Нет предстоящих' : 'No upcoming events'}</p>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
