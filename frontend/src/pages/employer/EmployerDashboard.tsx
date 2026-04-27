import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import {
  Briefcase, Send, CheckCircle, XCircle, Clock, BarChart3,
  CalendarDays, Video, Timer, ChevronRight, Calendar as CalIcon,
} from 'lucide-react'
import { employerApi, EmployerDashboard as DashboardData } from '@/src/lib/employerApi'
import { api, CalendarEvent } from '@/src/lib/api'
import { cn } from '@/src/lib/utils'
import { useAppStore } from '@/src/lib/store'

function dk(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`
}

function fmtTime(iso: string) {
  const d = new Date(iso)
  return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`
}

const EVENT_EMOJI: Record<string, string> = {
  interview: '🎯',
  meeting: '🤝',
  task: '📋',
  reminder: '🔔',
}

export default function EmployerDashboard() {
  const navigate = useNavigate()
  const { language } = useAppStore()
  const ru = language === 'ru'

  const t = {
    ru: {
      dashboard: 'Дашборд',
      totalVacancies: 'Всего вакансий',
      activeVacancies: 'Активные вакансии',
      totalInvitations: 'Всего приглашений',
      pendingInvitations: 'Ожидают ответа',
      acceptedInvitations: 'Приняты',
      declinedInvitations: 'Отклонены',
      nextEvent: 'Ближайшее событие',
      noUpcomingEvents: 'Нет предстоящих событий',
      join: 'Присоединиться',
      today: 'Сегодня',
      schedule: 'Расписание на сегодня',
      calendar: 'Календарь',
      noEventsToday: 'Нет событий на сегодня',
      nowLabel: 'Сейчас',
      withVideo: 'с видео',
    },
    en: {
      dashboard: 'Dashboard',
      totalVacancies: 'Total Vacancies',
      activeVacancies: 'Active Vacancies',
      totalInvitations: 'Total Invitations',
      pendingInvitations: 'Awaiting Response',
      acceptedInvitations: 'Accepted',
      declinedInvitations: 'Declined',
      nextEvent: 'Next Event',
      noUpcomingEvents: 'No upcoming events',
      join: 'Join',
      today: 'Today',
      schedule: "Today's Schedule",
      calendar: 'Calendar',
      noEventsToday: 'No events today',
      nowLabel: 'Now',
      withVideo: 'with video',
    },
  }[language] ?? {
    dashboard: 'Dashboard',
    totalVacancies: 'Total Vacancies',
    activeVacancies: 'Active Vacancies',
    totalInvitations: 'Total Invitations',
    pendingInvitations: 'Awaiting Response',
    acceptedInvitations: 'Accepted',
    declinedInvitations: 'Declined',
    nextEvent: 'Next Event',
    noUpcomingEvents: 'No upcoming events',
    join: 'Join',
    today: 'Today',
    schedule: "Today's Schedule",
    calendar: 'Calendar',
    noEventsToday: 'No events today',
    nowLabel: 'Now',
    withVideo: 'with video',
  }

  const [state, ss] = useState({ data: null as DashboardData | null, events: [] as CalendarEvent[], loading: true })
  const [now, setNow] = useState(new Date())

  useEffect(() => {
    Promise.all([
      employerApi.getDashboard(),
      employerApi.getCompanyProfile(),
      api.getCalendarEvents(
        `${dk(new Date())}T00:00:00`,
        `${dk(new Date(Date.now() + 7 * 86400000))}T23:59:59`
      ),
    ]).then(([dash, profile, evts]) => {
      if (!profile) {
        navigate('/employer/company', { replace: true })
        return
      }
      ss({ data: dash, events: evts.filter(e => !e.is_cancelled), loading: false })
    }).catch(() => ss(s => ({ ...s, loading: false })))
  }, [navigate])

  const { data, events, loading } = state

  // Update "now" every 30s for countdown
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000)
    return () => clearInterval(timer)
  }, [])

  function formatCountdown(ms: number): string {
    if (ms <= 0) return t.nowLabel
    const mins = Math.floor(ms / 60000)
    const hours = Math.floor(mins / 60)
    const days = Math.floor(hours / 24)
    if (ru) {
      if (days > 0) return `через ${days}д ${hours % 24}ч`
      if (hours > 0) return `через ${hours}ч ${mins % 60}мин`
      return `через ${mins}мин`
    }
    if (days > 0) return `in ${days}d ${hours % 24}h`
    if (hours > 0) return `in ${hours}h ${mins % 60}min`
    return `in ${mins}min`
  }

  function pluralEvents(n: number): string {
    if (ru) {
      if (n === 1) return 'событие'
      if (n >= 2 && n <= 4) return 'события'
      return 'событий'
    }
    return n === 1 ? 'event' : 'events'
  }

  function pluralInterviews(n: number): string {
    if (ru) return `собеседован${n === 1 ? 'ие' : 'ий'}`
    return n === 1 ? 'interview' : 'interviews'
  }

  function pluralMeetings(n: number): string {
    if (ru) return `встреч${n === 1 ? 'а' : ''}`
    return n === 1 ? 'meeting' : 'meetings'
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    )
  }

  if (!data) return null

  const todayKey = dk(now)
  const todayEvents = events
    .filter(e => e.start_at.slice(0,10) <= todayKey && e.end_at.slice(0,10) >= todayKey)
    .sort((a,b) => a.start_at.localeCompare(b.start_at))

  const upcomingEvents = events
    .filter(e => new Date(e.start_at) > now)
    .sort((a,b) => a.start_at.localeCompare(b.start_at))

  const nextEvent = upcomingEvents[0] || null
  const nextEventMs = nextEvent ? new Date(nextEvent.start_at).getTime() - now.getTime() : 0

  const todayInterviews = todayEvents.filter(e => e.event_type === 'interview').length
  const todayMeetings = todayEvents.filter(e => e.event_type === 'meeting').length
  const todayWithVideo = todayEvents.filter(e => e.meeting_room_id).length

  const tomorrowKey = dk(new Date(Date.now() + 86400000))
  const tomorrowEvents = events
    .filter(e => e.start_at.slice(0,10) <= tomorrowKey && e.end_at.slice(0,10) >= tomorrowKey)

  const dateLocale = ru ? 'ru-RU' : 'en-US'

  const cards = [
    { title: t.totalVacancies, value: data.total_vacancies, icon: Briefcase, color: 'text-blue-500' },
    { title: t.activeVacancies, value: data.active_vacancies, icon: BarChart3, color: 'text-green-500' },
    { title: t.totalInvitations, value: data.total_invitations, icon: Send, color: 'text-purple-500' },
    { title: t.pendingInvitations, value: data.pending_invitations, icon: Clock, color: 'text-yellow-500' },
    { title: t.acceptedInvitations, value: data.accepted_invitations, icon: CheckCircle, color: 'text-emerald-500' },
    { title: t.declinedInvitations, value: data.declined_invitations, icon: XCircle, color: 'text-red-500' },
  ]

  const tomorrowLabel = ru ? 'Завтра' : 'Tomorrow'

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t.dashboard}</h1>

      {/* Stats cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card) => (
          <Card key={card.title}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{card.title}</CardTitle>
              <card.icon className={`w-5 h-5 ${card.color}`} />
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">{card.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Calendar section */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

        {/* Next event card */}
        <Card className="lg:col-span-1">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">{t.nextEvent}</CardTitle>
            <Timer className="w-5 h-5 text-orange-500" />
          </CardHeader>
          <CardContent>
            {nextEvent ? (
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-1 h-12 rounded-full shrink-0" style={{ backgroundColor: nextEvent.color }} />
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{nextEvent.title}</p>
                    <p className="text-sm text-muted-foreground">
                      {new Date(nextEvent.start_at).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' })}, {fmtTime(nextEvent.start_at)} – {fmtTime(nextEvent.end_at)}
                    </p>
                  </div>
                </div>
                <div className={cn(
                  "text-lg font-bold tabular-nums",
                  nextEventMs < 3600000 ? "text-orange-500" : "text-muted-foreground"
                )}>
                  {formatCountdown(nextEventMs)}
                </div>
                {nextEvent.meeting_room_id && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full gap-2"
                    onClick={() => navigate(`/meeting/${nextEvent.meeting_room_id}`)}
                  >
                    <Video className="w-4 h-4" />
                    {t.join}
                  </Button>
                )}
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">{t.noUpcomingEvents}</p>
            )}
          </CardContent>
        </Card>

        {/* Today summary */}
        <Card className="lg:col-span-1">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">{t.today}</CardTitle>
            <CalendarDays className="w-5 h-5 text-blue-500" />
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <p className="text-3xl font-bold">{todayEvents.length} <span className="text-base font-normal text-muted-foreground">{pluralEvents(todayEvents.length)}</span></p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                {todayInterviews > 0 && <span>🎯 {todayInterviews} {pluralInterviews(todayInterviews)}</span>}
                {todayMeetings > 0 && <span>🤝 {todayMeetings} {pluralMeetings(todayMeetings)}</span>}
                {todayWithVideo > 0 && <span><Video className="w-3.5 h-3.5 inline -mt-0.5" /> {todayWithVideo} {t.withVideo}</span>}
              </div>
              <div className="pt-1 border-t">
                <p className="text-xs text-muted-foreground">{tomorrowLabel}: {tomorrowEvents.length} {pluralEvents(tomorrowEvents.length)}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Today's schedule */}
        <Card className="lg:col-span-1">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">{t.schedule}</CardTitle>
            <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={() => navigate('/employer/calendar')}>
              <CalIcon className="w-3.5 h-3.5" />
              {t.calendar}
              <ChevronRight className="w-3 h-3" />
            </Button>
          </CardHeader>
          <CardContent>
            {todayEvents.length > 0 ? (
              <div className="space-y-2 max-h-[200px] overflow-y-auto">
                {todayEvents.map(ev => {
                  const isPast = new Date(ev.end_at) < now
                  const isNow = new Date(ev.start_at) <= now && new Date(ev.end_at) >= now
                  return (
                    <div
                      key={ev.id}
                      role="button"
                      tabIndex={0}
                      className={cn(
                        "flex items-center gap-3 p-2 rounded-lg cursor-pointer transition-colors hover:bg-accent/50",
                        isPast && "opacity-50",
                        isNow && "bg-accent/30 ring-1 ring-primary/20"
                      )}
                      onClick={() => navigate('/employer/calendar')}
                      onKeyDown={e => e.key === 'Enter' && navigate('/employer/calendar')}
                    >
                      <div className="w-1 h-8 rounded-full shrink-0" style={{ backgroundColor: ev.color }} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">
                          {EVENT_EMOJI[ev.event_type] || ''} {ev.title}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {fmtTime(ev.start_at)} – {fmtTime(ev.end_at)}
                          {ev.meeting_room_id && <Video className="w-3 h-3 inline ml-1.5 -mt-0.5" />}
                        </p>
                      </div>
                      {isNow && <span className="text-[10px] font-medium text-primary bg-primary/10 px-1.5 py-0.5 rounded-full shrink-0">{t.nowLabel}</span>}
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">{t.noEventsToday}</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
