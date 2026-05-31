import { useEffect, useState, useEffectEvent } from 'react'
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
import { Search, Send, MapPin, Briefcase, ChevronLeft, ChevronRight, FileText, Eye, Target, Download, FolderOpen, GraduationCap, Link2 } from 'lucide-react'
import { employerApi, EmployerCandidate, EmployerCandidateDetail, EmployerVacancy } from '@/src/lib/employerApi'
import { useAppStore } from '@/src/lib/store'
import { toast } from 'sonner'

const expMap: Record<string, string> = {
  junior: 'Junior',
  middle: 'Middle',
  senior: 'Senior',
  lead: 'Lead',
}

function ProfileLink({ url, label }: { url: string | null; label: string }) {
  // Only render http(s) links — guards against javascript:/data: URIs in user-set fields.
  if (!url || !/^https?:\/\//i.test(url)) return null
  return (
    <a href={url} target="_blank" rel="noreferrer" className="text-violet-500 hover:underline">
      {label}
    </a>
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
      goalsLabel: 'Цели:',
      skillsLabel: 'Навыки:',
      educationLabel: 'Образование:',
      courseLabel: 'курс',
      linksLabel: 'Ссылки:',
      aboutLabel: 'О себе:',
      rolesLabel: 'Желаемые роли:',
      softSkillsLabel: 'Soft skills:',
      languagesLabel: 'Языки:',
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
      goalsLabel: 'Goals:',
      skillsLabel: 'Skills:',
      educationLabel: 'Education:',
      courseLabel: 'year',
      linksLabel: 'Links:',
      aboutLabel: 'About:',
      rolesLabel: 'Desired roles:',
      softSkillsLabel: 'Soft skills:',
      languagesLabel: 'Languages:',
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
            <div className="space-y-4 py-2">
              <div className="flex flex-wrap gap-3 text-sm text-muted-foreground">
                {viewCandidate.job_title && (
                  <span className="flex items-center gap-1">
                    <Briefcase className="size-4" />
                    {viewCandidate.job_title}
                  </span>
                )}
                {viewCandidate.location && (
                  <span className="flex items-center gap-1">
                    <MapPin className="size-4" />
                    {viewCandidate.location}
                  </span>
                )}
                {viewCandidate.experience_level && (
                  <Badge variant="outline">{expMap[viewCandidate.experience_level] || viewCandidate.experience_level}</Badge>
                )}
              </div>

              {(viewCandidate.university || viewCandidate.course) && (
                <div className="flex items-center gap-2 text-sm">
                  <GraduationCap className="size-4 text-muted-foreground" />
                  <span>
                    {t.educationLabel}{' '}
                    <strong>
                      {viewCandidate.university}
                      {viewCandidate.university && viewCandidate.course ? ', ' : ''}
                      {viewCandidate.course ? `${viewCandidate.course} ${t.courseLabel}` : ''}
                    </strong>
                  </span>
                </div>
              )}

              {(viewCandidate.github || viewCandidate.linkedin) && (
                <div className="flex items-center gap-3 flex-wrap text-sm">
                  <Link2 className="size-4 text-muted-foreground" />
                  <ProfileLink url={viewCandidate.github} label="GitHub" />
                  <ProfileLink url={viewCandidate.linkedin} label="LinkedIn" />
                </div>
              )}

              {viewCandidate.construction?.about_me && (
                <div className="text-sm">
                  <p className="font-medium mb-0.5">{t.aboutLabel}</p>
                  <p className="text-muted-foreground whitespace-pre-wrap">{viewCandidate.construction.about_me}</p>
                </div>
              )}

              {viewCandidate.construction && viewCandidate.construction.target_roles.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap text-sm">
                  <span className="font-medium">{t.rolesLabel}</span>
                  {viewCandidate.construction.target_roles.map((role) => (
                    <Badge key={role} variant="outline" className="text-xs">{role}</Badge>
                  ))}
                </div>
              )}

              {viewCandidate.construction && viewCandidate.construction.soft_skills.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap text-sm">
                  <span className="font-medium">{t.softSkillsLabel}</span>
                  {viewCandidate.construction.soft_skills.map((skill) => (
                    <Badge key={skill} variant="secondary" className="text-xs">{skill}</Badge>
                  ))}
                </div>
              )}

              {viewCandidate.construction && viewCandidate.construction.languages.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap text-sm">
                  <span className="font-medium">{t.languagesLabel}</span>
                  {viewCandidate.construction.languages.map((lang) => (
                    <Badge key={lang} variant="outline" className="text-xs">{lang}</Badge>
                  ))}
                </div>
              )}

              {viewCandidate.desired_direction && (
                <div className="flex items-center gap-2 text-sm">
                  <Target className="size-4 text-muted-foreground" />
                  <span>{t.directionLabel} <strong>{t.directionLabels[viewCandidate.desired_direction] || viewCandidate.desired_direction}</strong></span>
                </div>
              )}

              {viewCandidate.salary_expectation && (
                <div className="flex items-center gap-2 text-sm">
                  <Briefcase className="size-4 text-muted-foreground" />
                  <span>{t.salaryLabel} <strong>{t.salaryLabels[viewCandidate.salary_expectation] || viewCandidate.salary_expectation}</strong></span>
                </div>
              )}

              {viewCandidate.goals && viewCandidate.goals.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap text-sm">
                  <span className="font-medium">{t.goalsLabel}</span>
                  {viewCandidate.goals.map((goal) => (
                    <Badge key={goal} variant="outline" className="text-xs">{t.goalLabels[goal] || goal}</Badge>
                  ))}
                </div>
              )}

              {viewCandidate.skills.length > 0 && (
                <div>
                  <p className="text-sm font-medium mb-1">{t.skillsLabel}</p>
                  <div className="flex flex-wrap gap-1">
                    {viewCandidate.skills.map((skill) => (
                      <Badge key={skill} variant="secondary" className="text-xs">{skill}</Badge>
                    ))}
                  </div>
                </div>
              )}

              {viewCandidate.has_resume ? (
                <div className="border rounded-lg p-4">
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
                <div className="border rounded-lg p-4 text-center text-muted-foreground text-sm">
                  <FileText className="size-8 mx-auto mb-2 opacity-30" />
                  {t.noResume}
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
