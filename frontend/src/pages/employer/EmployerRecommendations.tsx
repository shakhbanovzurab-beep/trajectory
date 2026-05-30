import { useEffect, useState, useRef, useCallback } from 'react'
import { Card, CardContent } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { cn } from '@/src/lib/utils'
import {
  employerApi,
  EmployerVacancy,
  CandidateRecommendation,
  EmployerCandidateDetail,
} from '@/src/lib/employerApi'
import {
  Briefcase, MapPin, Star, ChevronDown, Search, Sparkles, Loader2,
  User, FileText, Target, MessageSquare, X, Download, ExternalLink,
} from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/src/lib/store'

function scoreColor(score: number) {
  if (score >= 80) return 'text-green-500'
  if (score >= 60) return 'text-yellow-500'
  if (score >= 40) return 'text-orange-500'
  return 'text-red-500'
}

function scoreBg(score: number) {
  if (score >= 80) return 'bg-green-500/10'
  if (score >= 60) return 'bg-yellow-500/10'
  if (score >= 40) return 'bg-orange-500/10'
  return 'bg-red-500/10'
}

export default function EmployerRecommendations() {
  const { theme, language } = useAppStore()

  const t = {
    ru: {
      pageTitle: 'Рекомендации кандидатов',
      selectVacancyPlaceholder: 'Выберите вакансию',
      vacancySearchPlaceholder: 'Поиск вакансии...',
      noVacancies: 'Нет вакансий',
      emptyStateTitle: 'Выберите вакансию',
      emptyStateDesc: 'AI проанализирует всех кандидатов и покажет наиболее подходящих для выбранной вакансии с оценкой совместимости',
      analyzingCandidates: 'AI анализирует кандидатов...',
      noCandidatesFound: 'Подходящие кандидаты не найдены',
      resume: 'Резюме',
      profileButton: 'Профиль',
      candidateProfileTitle: 'Профиль кандидата',
      skillsLabel: 'Навыки',
      goalsLabel: 'Цели',
      directionLabel: 'Направление',
      salaryLabel: 'Зарплата',
      resumeLabel: 'Резюме',
      download: 'Скачать',
      inviteButton: 'Пригласить на собеседование',
      inviteToast: 'Перейдите в "Кандидаты" для отправки приглашения',
      loadError: 'Ошибка загрузки рекомендаций',
      profileError: 'Не удалось загрузить профиль',
      closeLabel: 'Close',
    },
    en: {
      pageTitle: 'Candidate Recommendations',
      selectVacancyPlaceholder: 'Select a vacancy',
      vacancySearchPlaceholder: 'Search vacancy...',
      noVacancies: 'No vacancies',
      emptyStateTitle: 'Select a vacancy',
      emptyStateDesc: 'AI will analyse all candidates and show the most suitable ones for the selected vacancy with a compatibility score',
      analyzingCandidates: 'AI is analysing candidates...',
      noCandidatesFound: 'No suitable candidates found',
      resume: 'Resume',
      profileButton: 'Profile',
      candidateProfileTitle: 'Candidate Profile',
      skillsLabel: 'Skills',
      goalsLabel: 'Goals',
      directionLabel: 'Direction',
      salaryLabel: 'Salary',
      resumeLabel: 'Resume',
      download: 'Download',
      inviteButton: 'Invite to interview',
      inviteToast: 'Go to "Candidates" to send an invitation',
      loadError: 'Failed to load recommendations',
      profileError: 'Failed to load profile',
      closeLabel: 'Close',
    },
  }[language]

  const [st, setSt] = useState({
    vacancies: [] as EmployerVacancy[], selectedVacancy: null as EmployerVacancy | null,
    showVacancyDropdown: false, vacancySearch: '',
    recommendations: [] as CandidateRecommendation[], page: 1, hasMore: true,
    loading: false, initialLoading: false,
    selectedCandidate: null as EmployerCandidateDetail | null, candidateLoading: false,
  })
  // react-doctor-disable-next-line react-doctor/no-event-handler -- intentional effect (data load / livekit / auth / media / mount-only)
  const { vacancies, selectedVacancy, showVacancyDropdown, vacancySearch, recommendations, page, hasMore, loading, initialLoading, selectedCandidate, candidateLoading } = st
  const setVacancies = (v: EmployerVacancy[]) => setSt(s => ({ ...s, vacancies: v }))
  const setSelectedVacancy = (v: EmployerVacancy | null) => setSt(s => ({ ...s, selectedVacancy: v }))
  const setShowVacancyDropdown = (v: boolean) => setSt(s => ({ ...s, showVacancyDropdown: v }))
  const setVacancySearch = (v: string) => setSt(s => ({ ...s, vacancySearch: v }))
  const setRecommendations = (v: CandidateRecommendation[] | ((p: CandidateRecommendation[]) => CandidateRecommendation[])) => setSt(s => ({ ...s, recommendations: typeof v === 'function' ? v(s.recommendations) : v }))
  const setPage = (v: number | ((p: number) => number)) => setSt(s => ({ ...s, page: typeof v === 'function' ? v(s.page) : v }))
  const setHasMore = (v: boolean) => setSt(s => ({ ...s, hasMore: v }))
  const setLoading = (v: boolean) => setSt(s => ({ ...s, loading: v }))
  const setInitialLoading = (v: boolean) => setSt(s => ({ ...s, initialLoading: v }))
  const setSelectedCandidate = (v: EmployerCandidateDetail | null) => setSt(s => ({ ...s, selectedCandidate: v }))
  const setCandidateLoading = (v: boolean) => setSt(s => ({ ...s, candidateLoading: v }))

  const observerRef = useRef<IntersectionObserver | null>(null)
  const sentinelRef = useRef<HTMLDivElement | null>(null)

  // Load vacancies
  useEffect(() => {
    employerApi.getVacancies({ limit: 100 }).then(res => {
      const active = (res.data || []).filter((v: EmployerVacancy) => !v.archived)
      setVacancies(active)
    }).catch(() => {})
  }, [])

  // Load recommendations when vacancy changes
  const loadRecommendations = useCallback(async (vacancyId: string, pageNum: number, append = false) => {
    if (pageNum === 1) setInitialLoading(true)
    else setLoading(true)

    try {
      const recs = await employerApi.getVacancyRecommendations(vacancyId, pageNum, 20)
      if (append) {
        setRecommendations(prev => [...prev, ...recs])
      } else {
        setRecommendations(recs)
      }
      setHasMore(recs.length === 20)
    } catch (e: any) {
      toast.error(e.message || t.loadError)
      setHasMore(false)
    } finally {
      setLoading(false)
      setInitialLoading(false)
    }
  }, [t.loadError])

  const selectVacancy = (v: EmployerVacancy) => {
    setSelectedVacancy(v)
    setShowVacancyDropdown(false)
    setVacancySearch('')
    setPage(1)
    setRecommendations([])
    setHasMore(true)
    loadRecommendations(v.id, 1)
  }

  // Infinite scroll
  useEffect(() => {
    if (!sentinelRef.current) return
    observerRef.current = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && hasMore && !loading && !initialLoading && selectedVacancy) {
        setPage(p => p + 1)
      }
    }, { threshold: 0.1 })
    observerRef.current.observe(sentinelRef.current)
    return () => observerRef.current?.disconnect()
  }, [hasMore, loading, initialLoading, selectedVacancy])

  useEffect(() => {
    if (page > 1 && selectedVacancy) {
      // react-doctor-disable-next-line react-doctor/no-derived-state -- async/derived server data or DOM measurement, not statically initialisable
      loadRecommendations(selectedVacancy.id, page, true)
    }
  }, [page, selectedVacancy, loadRecommendations])

  // Open candidate detail
  const openCandidate = async (id: string) => {
    setCandidateLoading(true)
    try {
      const detail = await employerApi.getCandidate(id)
      setSelectedCandidate(detail)
    } catch { toast.error(t.profileError) }
    finally { setCandidateLoading(false) }
  }

  const filteredVacancies = vacancySearch
    ? vacancies.filter(v => v.title.toLowerCase().includes(vacancySearch.toLowerCase()))
    : vacancies

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t.pageTitle}</h1>
      </div>

      {/* Vacancy selector */}
      <div className="relative max-w-xl">
        <Button
          variant="outline"
          className="w-full justify-between h-11 text-left"
          onClick={() => setShowVacancyDropdown(!showVacancyDropdown)}
        >
          <span className={cn("truncate", !selectedVacancy && "text-muted-foreground")}>
            {selectedVacancy ? selectedVacancy.title : t.selectVacancyPlaceholder}
          </span>
          <ChevronDown className="size-4 shrink-0 ml-2" />
        </Button>

        {showVacancyDropdown && (
          <div className="absolute z-50 mt-1 w-full rounded-lg border bg-popover shadow-lg">
            <div className="p-2 border-b">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <Input
                  placeholder={t.vacancySearchPlaceholder}
                  value={vacancySearch}
                  onChange={e => setVacancySearch(e.target.value)}
                  className="pl-8 h-9"
                />
              </div>
            </div>
            <div className="max-h-64 overflow-y-auto p-1">
              {filteredVacancies.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">{t.noVacancies}</p>
              ) : filteredVacancies.map(v => (
                <button type="button"
                  key={v.id}
                  onClick={() => selectVacancy(v)}
                  className={cn(
                    "w-full text-left px-3 py-2 rounded-md text-sm hover:bg-accent transition-colors",
                    selectedVacancy?.id === v.id && "bg-accent"
                  )}
                >
                  <p className="font-medium truncate">{v.title}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {v.company} · {v.area}
                    {v.key_skills?.length > 0 && ` · ${v.key_skills.slice(0,3).join(', ')}`}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Empty state */}
      {!selectedVacancy && (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="p-4 bg-primary/10 rounded-full mb-4">
            <Sparkles className="size-10 text-primary" />
          </div>
          <h2 className="text-lg font-semibold mb-1">{t.emptyStateTitle}</h2>
          <p className="text-muted-foreground max-w-md">
            {t.emptyStateDesc}
          </p>
        </div>
      )}

      {/* Initial loading */}
      {initialLoading && (
        <div className="flex flex-col items-center justify-center py-20">
          <Loader2 className="size-8 animate-spin text-primary mb-3" />
          <p className="text-sm text-muted-foreground">{t.analyzingCandidates}</p>
        </div>
      )}

      {/* Results */}
      {selectedVacancy && !initialLoading && (
        <>
          {recommendations.length === 0 && !loading ? (
            <div className="text-center py-12 text-muted-foreground">
              {t.noCandidatesFound}
            </div>
          ) : (
            <div className="space-y-3">
              {recommendations.map((rec, i) => (
                <Card
                  key={rec.candidate.id}
                  className="cursor-pointer hover:shadow-md transition-shadow"
                  onClick={() => openCandidate(rec.candidate.id)}
                >
                  <CardContent className="p-4">
                    <div className="flex items-start gap-4">
                      {/* Rank & Score */}
                      <div className="flex flex-col items-center gap-1 shrink-0 w-14">
                        <span className="text-xs text-muted-foreground font-medium">#{i + 1}</span>
                        <div className={cn("rounded-full size-12 flex items-center justify-center font-bold text-lg", scoreBg(rec.match_score), scoreColor(rec.match_score))}>
                          {rec.match_score}
                        </div>
                      </div>

                      {/* Info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-semibold">{rec.candidate.name}</h3>
                          {rec.candidate.username && (
                            <span className="text-xs font-medium text-violet-500">@{rec.candidate.username}</span>
                          )}
                          {rec.candidate.has_resume && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-blue-500/10 text-blue-500 font-medium">{t.resume}</span>
                          )}
                        </div>
                        {rec.candidate.job_title && (
                          <p className="text-sm text-muted-foreground">{rec.candidate.job_title}</p>
                        )}

                        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5 text-xs text-muted-foreground">
                          {rec.candidate.location && (
                            <span className="flex items-center gap-1"><MapPin className="size-3" />{rec.candidate.location}</span>
                          )}
                          {rec.candidate.experience_level && (
                            <span className="flex items-center gap-1"><Briefcase className="size-3" />{rec.candidate.experience_level}</span>
                          )}
                          {rec.candidate.desired_direction && (
                            <span className="flex items-center gap-1"><Target className="size-3" />{rec.candidate.desired_direction}</span>
                          )}
                          {rec.candidate.salary_expectation && (
                            <span>💰 {rec.candidate.salary_expectation}</span>
                          )}
                        </div>

                        {rec.candidate.skills.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-2">
                            {rec.candidate.skills.slice(0, 8).map(s => (
                              <span key={s} className="px-2 py-0.5 rounded-full text-[11px] bg-muted text-muted-foreground">{s}</span>
                            ))}
                            {rec.candidate.skills.length > 8 && (
                              <span className="px-2 py-0.5 text-[11px] text-muted-foreground">+{rec.candidate.skills.length - 8}</span>
                            )}
                          </div>
                        )}

                        {/* AI explanation */}
                        <div className={cn("mt-2 p-2 rounded-md text-xs", theme === 'dark' ? "bg-white/5" : "bg-slate-50")}>
                          <span className="font-medium">AI: </span>{rec.explanation}
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="shrink-0 flex flex-col gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1.5 text-xs"
                          onClick={(e) => { e.stopPropagation(); openCandidate(rec.candidate.id) }}
                        >
                          <User className="size-3.5" />
                          {t.profileButton}
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}

              {/* Infinite scroll sentinel */}
              <div ref={sentinelRef} className="h-10 flex items-center justify-center">
                {loading && <Loader2 className="size-5 animate-spin text-muted-foreground" />}
              </div>
            </div>
          )}
        </>
      )}

      {/* Candidate detail modal */}
      {selectedCandidate && (
        <dialog open className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <button type="button" aria-label={t.closeLabel} className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setSelectedCandidate(null)} />
          <div
            className="relative bg-card rounded-2xl w-full max-w-2xl shadow-2xl border max-h-[85vh] flex flex-col animate-in fade-in zoom-in-95 duration-200"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b shrink-0">
              <h3 className="font-semibold text-lg">{t.candidateProfileTitle}</h3>
              <button type="button" onClick={() => setSelectedCandidate(null)} className="size-8 rounded-full flex items-center justify-center hover:bg-muted">
                <X className="size-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-4">
              {/* Header */}
              <div className="flex items-center gap-4">
                {selectedCandidate.avatar_url ? (
                  <img src={selectedCandidate.avatar_url} alt={selectedCandidate.name} className="size-16 rounded-full object-cover" />
                ) : (
                  <div className="size-16 rounded-full bg-muted flex items-center justify-center">
                    <User className="size-8 text-muted-foreground" />
                  </div>
                )}
                <div>
                  <h2 className="text-xl font-bold">{selectedCandidate.name}</h2>
                  {selectedCandidate.username && (
                    <p className="text-sm font-medium text-violet-500">@{selectedCandidate.username}</p>
                  )}
                  {selectedCandidate.job_title && <p className="text-muted-foreground">{selectedCandidate.job_title}</p>}
                  <div className="flex gap-3 text-sm text-muted-foreground mt-1">
                    {selectedCandidate.location && <span className="flex items-center gap-1"><MapPin className="size-3.5" />{selectedCandidate.location}</span>}
                    {selectedCandidate.experience_level && <span className="flex items-center gap-1"><Briefcase className="size-3.5" />{selectedCandidate.experience_level}</span>}
                  </div>
                </div>
              </div>

              {/* Skills */}
              {selectedCandidate.skills.length > 0 && (
                <div>
                  <h4 className="text-sm font-medium mb-2">{t.skillsLabel}</h4>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedCandidate.skills.map(s => (
                      <span key={s} className="px-2.5 py-1 rounded-full text-xs bg-primary/10 text-primary">{s}</span>
                    ))}
                  </div>
                </div>
              )}

              {/* Goals */}
              {selectedCandidate.goals?.length > 0 && (
                <div>
                  <h4 className="text-sm font-medium mb-2">{t.goalsLabel}</h4>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedCandidate.goals.map(g => (
                      <span key={g} className="px-2.5 py-1 rounded-full text-xs bg-muted">{g}</span>
                    ))}
                  </div>
                </div>
              )}

              {/* Details */}
              <div className="grid grid-cols-2 gap-3 text-sm">
                {selectedCandidate.desired_direction && (
                  <div className="p-3 rounded-lg bg-muted/50">
                    <p className="text-xs text-muted-foreground mb-1">{t.directionLabel}</p>
                    <p className="font-medium">{selectedCandidate.desired_direction}</p>
                  </div>
                )}
                {selectedCandidate.salary_expectation && (
                  <div className="p-3 rounded-lg bg-muted/50">
                    <p className="text-xs text-muted-foreground mb-1">{t.salaryLabel}</p>
                    <p className="font-medium">{selectedCandidate.salary_expectation}</p>
                  </div>
                )}
              </div>

              {/* Resume text */}
              {selectedCandidate.resume_text && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-sm font-medium">{t.resumeLabel}</h4>
                    {selectedCandidate.resume_filename && (
                      <Button size="sm" variant="ghost" className="gap-1.5 text-xs h-7" onClick={() => employerApi.downloadResume(selectedCandidate.id, selectedCandidate.resume_filename || undefined)}>
                        <Download className="size-3.5" />
                        {t.download}
                      </Button>
                    )}
                  </div>
                  <div className={cn("rounded-lg p-3 text-sm whitespace-pre-wrap max-h-64 overflow-y-auto", theme === 'dark' ? "bg-white/5" : "bg-slate-50")}>
                    {selectedCandidate.resume_text}
                  </div>
                </div>
              )}
            </div>

            {/* Footer actions */}
            <div className="border-t px-5 py-3 flex gap-2 shrink-0">
              <Button className="flex-1 gap-2" onClick={() => { setSelectedCandidate(null); toast.info(t.inviteToast) }}>
                <MessageSquare className="size-4" />
                {t.inviteButton}
              </Button>
            </div>
          </div>
        </dialog>
      )}

      {candidateLoading && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40">
          <Loader2 className="size-8 animate-spin text-white" />
        </div>
      )}
    </div>
  )
}
