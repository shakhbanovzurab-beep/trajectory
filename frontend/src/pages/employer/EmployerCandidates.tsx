import { useEffect, useState, useEffectEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { Badge } from '@/src/components/ui/badge'
import { Input } from '@/src/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/src/components/ui/dialog'
import { Label } from '@/src/components/ui/label'
import { Search, Send, MapPin, Briefcase, ChevronLeft, ChevronRight, FileText, Eye, Target, Download, FolderOpen, GraduationCap, Link2, Star } from 'lucide-react'
import { employerApi, EmployerCandidate, EmployerCandidateDetail, EmployerVacancy } from '@/src/lib/employerApi'
import { labelsOf, labelOf } from '@/src/lib/internshipsLabels'
import { useAppStore } from '@/src/lib/store'
import { toast } from 'sonner'

const expMap: Record<string, string> = {
  junior: 'Junior',
  middle: 'Middle',
  senior: 'Senior',
  lead: 'Lead',
}

function isHttpUrl(url: string | null): boolean {
  // Guards against javascript:/data: URIs in user-set profile fields.
  return !!url && /^https?:\/\//i.test(url)
}

function ProfileLink({ url, label }: { url: string | null; label: string }) {
  if (!isHttpUrl(url)) return null
  return (
    <a href={url!} target="_blank" rel="noreferrer" className="text-violet-500 hover:underline">
      {label}
    </a>
  )
}

function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center text-[12px] px-2.5 py-1 rounded-full bg-muted text-foreground/80">
      {children}
    </span>
  )
}

function ChipSection({ label, items }: { label: string; items: string[] }) {
  if (items.length === 0) return null
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium mb-1.5">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {items.map((it) => <Chip key={it}>{it}</Chip>)}
      </div>
    </div>
  )
}

function FactRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium text-foreground text-right">{value}</span>
    </div>
  )
}

export default function EmployerCandidates() {
  const navigate = useNavigate()
  const { language } = useAppStore()

  const t = {
    ru: {
      pageTitle: 'Кандидаты',
      searchPlaceholder: 'Поиск по имени или должности...',
      notFound: 'Кандидаты не найдены',
      resume: 'Резюме',
      profile: 'Профиль',
      invite: 'Пригласить',
      page: 'Стр.',
      directionLabel: 'Направление:',
      salaryLabel: 'Ожидаемая зарплата:',
      goalsLabel: 'Цели',
      skillsLabel: 'Навыки',
      educationLabel: 'Образование:',
      courseLabel: 'курс',
      linksLabel: 'Ссылки:',
      aboutLabel: 'О себе',
      rolesLabel: 'Желаемые роли',
      specializedLabel: 'Специализация',
      softSkillsLabel: 'Soft skills',
      formatLabel: 'Формат работы',
      languagesLabel: 'Языки',
      weeklyLoadLabel: 'Загрузка',
      payLabel: 'Оплата',
      noResume: 'Кандидат не загрузил резюме',
      download: 'Скачать',
      close: 'Закрыть',
      inviteTitle: 'Пригласить',
      vacancyLabel: 'Вакансия *',
      vacancyPlaceholder: 'Выберите вакансию',
      messageLabel: 'Сообщение (необязательно)',
      messagePlaceholder: 'Здравствуйте! Мы хотели бы пригласить вас...',
      cancel: 'Отмена',
      sending: 'Отправка...',
      send: 'Отправить',
      inviteSent: 'Приглашение отправлено',
      inviteFailed: 'Не удалось отправить приглашение',
      profileFailed: 'Не удалось загрузить профиль',
      resumeUnavailable: 'Файл резюме недоступен',
      resumeIframeTitle: 'Резюме кандидата',
      directionLabels: {
        data_science: 'Data Science',
        ml_engineering: 'ML Engineering',
        data_analytics: 'Аналитика данных',
        data_engineering: 'Data Engineering',
        nlp_llm: 'NLP / LLM',
        computer_vision: 'Computer Vision',
        mlops: 'MLOps / DevOps',
        exploring: 'Ещё определяюсь',
      } as Record<string, string>,
      goalLabels: {
        salary_growth: 'Вырасти в зарплате',
        change_direction: 'Сменить направление',
        first_job: 'Найти первую работу в DS',
        level_up_junior: 'Вырасти с Junior до Middle',
        level_up_middle: 'Вырасти с Middle до Senior',
        level_up_senior: 'Перейти в Lead / Architect',
        creative_work: 'Исследовательские задачи',
        remote_work: 'Найти удалённую работу',
        startup: 'Уйти в стартап / свой проект',
        big_tech: 'Попасть в крупную компанию',
        enter_ds: 'Войти в Data Science из другой сферы',
      } as Record<string, string>,
      salaryLabels: {
        under_100k: 'До 100 000 ₽',
        '100k_200k': '100 000 — 200 000 ₽',
        '200k_350k': '200 000 — 350 000 ₽',
        '350k_500k': '350 000 — 500 000 ₽',
        over_500k: '500 000+ ₽',
        not_important: 'Зарплата не главное',
      } as Record<string, string>,
    },
    en: {
      pageTitle: 'Candidates',
      searchPlaceholder: 'Search by name or job title...',
      notFound: 'No candidates found',
      resume: 'Resume',
      profile: 'Profile',
      invite: 'Invite',
      page: 'Page',
      directionLabel: 'Direction:',
      salaryLabel: 'Expected salary:',
      goalsLabel: 'Goals',
      skillsLabel: 'Skills',
      educationLabel: 'Education:',
      courseLabel: 'year',
      linksLabel: 'Links:',
      aboutLabel: 'About',
      rolesLabel: 'Desired roles',
      specializedLabel: 'Specialization',
      softSkillsLabel: 'Soft skills',
      formatLabel: 'Work format',
      languagesLabel: 'Languages',
      weeklyLoadLabel: 'Workload',
      payLabel: 'Pay',
      noResume: 'Candidate has not uploaded a resume',
      download: 'Download',
      close: 'Close',
      inviteTitle: 'Invite',
      vacancyLabel: 'Vacancy *',
      vacancyPlaceholder: 'Select a vacancy',
      messageLabel: 'Message (optional)',
      messagePlaceholder: 'Hello! We would like to invite you...',
      cancel: 'Cancel',
      sending: 'Sending...',
      send: 'Send',
      inviteSent: 'Invitation sent',
      inviteFailed: 'Failed to send invitation',
      profileFailed: 'Failed to load profile',
      resumeUnavailable: 'Resume file unavailable',
      resumeIframeTitle: 'Candidate resume',
      directionLabels: {
        data_science: 'Data Science',
        ml_engineering: 'ML Engineering',
        data_analytics: 'Data Analytics',
        data_engineering: 'Data Engineering',
        nlp_llm: 'NLP / LLM',
        computer_vision: 'Computer Vision',
        mlops: 'MLOps / DevOps',
        exploring: 'Still deciding',
      } as Record<string, string>,
      goalLabels: {
        salary_growth: 'Grow in salary',
        change_direction: 'Change direction',
        first_job: 'Find first job in DS',
        level_up_junior: 'Grow from Junior to Middle',
        level_up_middle: 'Grow from Middle to Senior',
        level_up_senior: 'Move to Lead / Architect',
        creative_work: 'Research tasks',
        remote_work: 'Find remote work',
        startup: 'Join a startup / own project',
        big_tech: 'Get into a big company',
        enter_ds: 'Enter Data Science from another field',
      } as Record<string, string>,
      salaryLabels: {
        under_100k: 'Under 100,000 ₽',
        '100k_200k': '100,000 — 200,000 ₽',
        '200k_350k': '200,000 — 350,000 ₽',
        '350k_500k': '350,000 — 500,000 ₽',
        over_500k: '500,000+ ₽',
        not_important: 'Salary is not the main concern',
      } as Record<string, string>,
    },
  }[language]

  const [st, setSt] = useState({
    candidates: [] as EmployerCandidate[], search: '', page: 1, loading: true,
    inviteCandidate: null as EmployerCandidate | null, viewCandidate: null as EmployerCandidateDetail | null,
    loadingProfile: false, resumeBlobUrl: null as string | null,
    vacancies: [] as EmployerVacancy[], selectedVacancy: '', inviteMessage: '', sending: false,
  })
  const { candidates, search, page, loading, inviteCandidate, viewCandidate, loadingProfile, resumeBlobUrl, vacancies, selectedVacancy, inviteMessage, sending } = st
  const setCandidates = (v: EmployerCandidate[]) => setSt(s => ({ ...s, candidates: v }))
  const setSearch = (v: string) => setSt(s => ({ ...s, search: v }))
  const setPage = (v: number | ((p: number) => number)) => setSt(s => ({ ...s, page: typeof v === 'function' ? v(s.page) : v }))
  const setLoading = (v: boolean) => setSt(s => ({ ...s, loading: v }))
  const setInviteCandidate = (v: EmployerCandidate | null) => setSt(s => ({ ...s, inviteCandidate: v }))
  const setViewCandidate = (v: EmployerCandidateDetail | null) => setSt(s => ({ ...s, viewCandidate: v }))
  const setLoadingProfile = (v: boolean) => setSt(s => ({ ...s, loadingProfile: v }))
  const setResumeBlobUrl = (v: string | null) => setSt(s => ({ ...s, resumeBlobUrl: v }))
  const setVacancies = (v: EmployerVacancy[]) => setSt(s => ({ ...s, vacancies: v }))
  const setSelectedVacancy = (v: string) => setSt(s => ({ ...s, selectedVacancy: v }))
  const setInviteMessage = (v: string) => setSt(s => ({ ...s, inviteMessage: v }))
  const setSending = (v: boolean) => setSt(s => ({ ...s, sending: v }))
  const limit = 20

  const loadCandidates = async () => {
    setLoading(true)
    try {
      const result = await employerApi.getCandidates({ page, limit, search: search || undefined })
      setCandidates(result)
    } catch { /* ignore */ }
    setLoading(false)
  }

  const loadForPage = useEffectEvent((_page: number) => { loadCandidates() })
  // react-doctor-disable-next-line react-doctor/no-derived-state -- async/derived server data or DOM measurement, not statically initialisable
  useEffect(() => { loadForPage(page) }, [page])

  const handleSearch = () => {
    setPage(1)
    loadCandidates()
  }

  const openInviteDialog = async (candidate: EmployerCandidate) => {
    setInviteCandidate(candidate)
    setSelectedVacancy('')
    setInviteMessage('')
    try {
      const result = await employerApi.getVacancies({ limit: 100 })
      setVacancies(result.data.filter((v) => !v.archived))
    } catch { /* ignore */ }
  }

  const openProfile = async (candidate: EmployerCandidate) => {
    setLoadingProfile(true)
    if (resumeBlobUrl) {
      URL.revokeObjectURL(resumeBlobUrl)
      setResumeBlobUrl(null)
    }
    try {
      const detail = await employerApi.getCandidate(candidate.id)
      setViewCandidate(detail)
      if (detail.has_resume) {
        try {
          const blobUrl = await employerApi.getResumeBlobUrl(candidate.id)
          setResumeBlobUrl(blobUrl)
        } catch { /* resume blob not available */ }
      }
    } catch {
      toast.error(t.profileFailed)
    }
    setLoadingProfile(false)
  }

  const closeProfile = () => {
    setViewCandidate(null)
    if (resumeBlobUrl) {
      URL.revokeObjectURL(resumeBlobUrl)
      setResumeBlobUrl(null)
    }
  }

  const handleSendInvite = async () => {
    if (!inviteCandidate || !selectedVacancy) return
    setSending(true)
    try {
      await employerApi.createInvitation({
        candidate_id: inviteCandidate.id,
        vacancy_id: selectedVacancy,
        message: inviteMessage || undefined,
      })
      toast.success(t.inviteSent)
      setInviteCandidate(null)
    } catch {
      toast.error(t.inviteFailed)
    }
    setSending(false)
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t.pageTitle}</h1>

      <div className="flex gap-2">
        <Input
          placeholder={t.searchPlaceholder}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
          className="max-w-sm"
        />
        <Button variant="outline" onClick={handleSearch}>
          <Search className="size-4" />
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-32">
          <div className="animate-spin rounded-full size-8 border-b-2 border-primary" />
        </div>
      ) : candidates.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            {t.notFound}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {candidates.map((candidate) => (
            <Card key={candidate.id}>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-lg">{candidate.name}</CardTitle>
                    {candidate.username && <p className="text-xs font-medium text-violet-500 mt-0.5">@{candidate.username}</p>}
                  </div>
                  <div className="flex gap-1">
                    {candidate.side_job_rating_count > 0 && (
                      <Badge className="bg-amber-500/10 text-amber-600 border-amber-200 text-xs">
                        <Star className="size-3 mr-1 fill-amber-500 text-amber-500" />
                        {candidate.side_job_rating_avg?.toFixed(1)} · {candidate.side_job_rating_count}
                      </Badge>
                    )}
                    {candidate.has_resume && (
                      <Badge className="bg-green-500/10 text-green-600 border-green-200 text-xs">
                        <FileText className="size-3 mr-1" />
                        {t.resume}
                      </Badge>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-2 text-sm text-muted-foreground">
                  {candidate.job_title && (
                    <span className="flex items-center gap-1">
                      <Briefcase className="size-3.5" />
                      {candidate.job_title}
                    </span>
                  )}
                  {candidate.location && (
                    <span className="flex items-center gap-1">
                      <MapPin className="size-3.5" />
                      {candidate.location}
                    </span>
                  )}
                  {candidate.experience_level && (
                    <Badge variant="outline">{expMap[candidate.experience_level] || candidate.experience_level}</Badge>
                  )}
                </div>

                {candidate.desired_direction && (
                  <div className="flex items-center gap-1.5 text-sm">
                    <Target className="size-3.5 text-muted-foreground" />
                    <span>{t.directionLabels[candidate.desired_direction] || candidate.desired_direction}</span>
                  </div>
                )}

                {candidate.salary_expectation && (
                  <div className="text-sm text-muted-foreground">
                    {t.salaryLabels[candidate.salary_expectation] || candidate.salary_expectation}
                  </div>
                )}

                {candidate.goals && candidate.goals.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {candidate.goals.map((goal) => (
                      <Badge key={goal} variant="outline" className="text-xs">{t.goalLabels[goal] || goal}</Badge>
                    ))}
                  </div>
                )}

                {candidate.skills.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {candidate.skills.slice(0, 6).map((skill) => (
                      <Badge key={skill} variant="secondary" className="text-xs">{skill}</Badge>
                    ))}
                    {candidate.skills.length > 6 && (
                      <Badge variant="secondary" className="text-xs">+{candidate.skills.length - 6}</Badge>
                    )}
                  </div>
                )}

                <div className="flex gap-2 flex-wrap">
                  <Button size="sm" variant="outline" onClick={() => openProfile(candidate)}>
                    <Eye className="size-4 mr-2" />
                    {t.profile}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => navigate(`/employer/candidates/${candidate.id}/portfolio`)}>
                    <FolderOpen className="size-4 mr-2" />
                    {language === 'ru' ? 'Портфолио' : 'Portfolio'}
                  </Button>
                  <Button size="sm" onClick={() => openInviteDialog(candidate)}>
                    <Send className="size-4 mr-2" />
                    {t.invite}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {candidates.length >= limit && (
        <div className="flex items-center justify-center gap-4">
          <Button variant="outline" size="sm" disabled={page <= 1}
            onClick={() => setPage(p => Math.max(1, p - 1))}>
            <ChevronLeft className="size-4" />
          </Button>
          <span className="text-sm text-muted-foreground">{t.page} {page}</span>
          <Button variant="outline" size="sm"
            onClick={() => setPage(p => p + 1)}>
            <ChevronRight className="size-4" />
          </Button>
        </div>
      )}

      {/* Candidate Profile Dialog */}
      <Dialog open={!!viewCandidate} onOpenChange={() => closeProfile()}>
        <DialogContent className="sm:max-w-[900px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-3">
              {viewCandidate?.avatar_url && (
                <img src={viewCandidate.avatar_url} alt="" className="size-10 rounded-full object-cover" />
              )}
              <span>
                {viewCandidate?.name}
                {viewCandidate?.username && <span className="text-sm font-normal text-violet-500 ml-2">@{viewCandidate.username}</span>}
              </span>
            </DialogTitle>
          </DialogHeader>

          {viewCandidate && (
            <div className="space-y-5 py-2">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-muted-foreground">
                {viewCandidate.job_title && (
                  <span className="inline-flex items-center gap-1.5">
                    <Briefcase className="size-4" />
                    {viewCandidate.job_title}
                  </span>
                )}
                {viewCandidate.location && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="size-4" />
                    {viewCandidate.location}
                  </span>
                )}
                {(viewCandidate.university || viewCandidate.course) && (
                  <span className="inline-flex items-center gap-1.5">
                    <GraduationCap className="size-4" />
                    {viewCandidate.university}
                    {viewCandidate.university && viewCandidate.course ? ', ' : ''}
                    {viewCandidate.course ? `${viewCandidate.course} ${t.courseLabel}` : ''}
                  </span>
                )}
                {viewCandidate.experience_level && (
                  <Chip>{expMap[viewCandidate.experience_level] || viewCandidate.experience_level}</Chip>
                )}
                {(isHttpUrl(viewCandidate.github) || isHttpUrl(viewCandidate.linkedin)) && (
                  <span className="inline-flex items-center gap-2.5">
                    <Link2 className="size-4" />
                    <ProfileLink url={viewCandidate.github} label="GitHub" />
                    <ProfileLink url={viewCandidate.linkedin} label="LinkedIn" />
                  </span>
                )}
              </div>

              {viewCandidate.construction?.about_me && (
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium mb-1.5">{t.aboutLabel}</p>
                  <p className="text-[14px] text-foreground/90 whitespace-pre-wrap leading-relaxed">{viewCandidate.construction.about_me}</p>
                </div>
              )}

              <ChipSection label={t.rolesLabel} items={labelsOf('role', viewCandidate.construction?.target_roles)} />
              <ChipSection label={t.specializedLabel} items={labelsOf('skill', viewCandidate.construction?.specialized_skills)} />
              <ChipSection label={t.softSkillsLabel} items={labelsOf('soft', viewCandidate.construction?.soft_skills)} />
              <ChipSection label={t.formatLabel} items={labelsOf('format', viewCandidate.construction?.work_format)} />
              <ChipSection label={t.languagesLabel} items={viewCandidate.construction?.languages ?? []} />
              <ChipSection label={t.goalsLabel} items={(viewCandidate.goals ?? []).map((g) => t.goalLabels[g] || g)} />
              <ChipSection label={t.skillsLabel} items={viewCandidate.skills} />

              {(viewCandidate.desired_direction || viewCandidate.salary_expectation
                || viewCandidate.construction?.weekly_load || viewCandidate.construction?.pay_expectation) && (
                <div className="grid gap-2 rounded-2xl border border-border/70 bg-muted/30 p-4 text-[13px] sm:grid-cols-2">
                  {viewCandidate.desired_direction && (
                    <FactRow label={t.directionLabel} value={t.directionLabels[viewCandidate.desired_direction] || viewCandidate.desired_direction} />
                  )}
                  {viewCandidate.salary_expectation && (
                    <FactRow label={t.salaryLabel} value={t.salaryLabels[viewCandidate.salary_expectation] || viewCandidate.salary_expectation} />
                  )}
                  {viewCandidate.construction?.weekly_load && (
                    <FactRow label={t.weeklyLoadLabel} value={labelOf('weekly_load', viewCandidate.construction.weekly_load)} />
                  )}
                  {viewCandidate.construction?.pay_expectation && (
                    <FactRow label={t.payLabel} value={labelOf('pay_expectation', viewCandidate.construction.pay_expectation)} />
                  )}
                </div>
              )}

              {viewCandidate.side_job_rating_count > 0 && (
                <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <Star className="size-4 fill-amber-500 text-amber-500" />
                    <h4 className="font-semibold text-sm">
                      Оценка по подработкам
                      <span className="text-muted-foreground font-normal ml-2">
                        {viewCandidate.side_job_rating_avg?.toFixed(1)} / 5 · {viewCandidate.side_job_rating_count} отз.
                      </span>
                    </h4>
                  </div>
                  <div className="space-y-2">
                    {viewCandidate.side_job_reviews.map((r) => (
                      <div key={`${r.rater_name}-${r.created_at}`} className="rounded-xl bg-muted/40 p-3 text-[13px]">
                        <div className="flex items-center justify-between">
                          <span className="font-medium">{r.rater_name}</span>
                          <span className="flex items-center gap-0.5">
                            {Array.from({ length: r.score }).map((_, j) => (
                              <Star key={j} className="size-3 fill-amber-500 text-amber-500" />
                            ))}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground">{r.job_title}</p>
                        {r.comment && <p className="mt-1 text-foreground/90">{r.comment}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {viewCandidate.has_resume ? (
                <div className="rounded-2xl border border-border/70 bg-card p-4">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <FileText className="size-4 text-primary" />
                      <h4 className="font-semibold text-sm">
                        {t.resume}
                        {viewCandidate.resume_filename && (
                          <span className="text-muted-foreground font-normal ml-2">({viewCandidate.resume_filename})</span>
                        )}
                      </h4>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        employerApi.downloadResume(viewCandidate.id, viewCandidate.resume_filename || undefined)
                          .catch(() => toast.error(t.resumeUnavailable))
                      }}
                    >
                      <Download className="size-4 mr-1" />
                      {t.download}
                    </Button>
                  </div>
                  {resumeBlobUrl ? (
                    <iframe
                      src={`${resumeBlobUrl}#zoom=100&pagemode=none`}
                      className="w-full rounded border"
                      style={{ height: '70vh' }}
                      title={t.resumeIframeTitle}
                      sandbox=""
                    />
                  ) : (
                    <div className="flex items-center justify-center h-32">
                      <div className="animate-spin rounded-full size-6 border-b-2 border-primary" />
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center text-center py-12 px-4 rounded-2xl border border-border/70 bg-card">
                  <span className="flex items-center justify-center size-12 rounded-2xl bg-muted mb-3">
                    <FileText className="size-5 text-muted-foreground" />
                  </span>
                  <p className="text-[14px] text-muted-foreground">{t.noResume}</p>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => closeProfile()}>{t.close}</Button>
            <Button onClick={() => {
              if (viewCandidate) {
                const candidate = viewCandidate
                closeProfile()
                openInviteDialog(candidate)
              }
            }}>
              <Send className="size-4 mr-2" />
              {t.invite}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Invite Dialog */}
      <Dialog open={!!inviteCandidate} onOpenChange={() => setInviteCandidate(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.inviteTitle} {inviteCandidate?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="vacancy-select">{t.vacancyLabel}</Label>
              <select
                id="vacancy-select"
                value={selectedVacancy}
                onChange={(e) => setSelectedVacancy(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">{t.vacancyPlaceholder}</option>
                {vacancies.map((v) => (
                  <option key={v.id} value={v.id}>{v.title}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="invite-message">{t.messageLabel}</Label>
              <textarea aria-label="Поле ввода"
                id="invite-message"
                value={inviteMessage}
                onChange={(e) => setInviteMessage(e.target.value)}
                placeholder={t.messagePlaceholder}
                rows={4}
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-y"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setInviteCandidate(null)}>{t.cancel}</Button>
            <Button onClick={handleSendInvite} disabled={!selectedVacancy || sending}>
              <Send className="size-4 mr-2" />
              {sending ? t.sending : t.send}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
