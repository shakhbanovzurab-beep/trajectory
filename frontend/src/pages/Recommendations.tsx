import { useState, useEffect, useRef, useCallback, useEffectEvent } from 'react'
import { api } from '@/src/lib/api'
import { useAppStore } from '@/src/lib/store'
import { useSeoMeta } from '@/src/hooks/useSeoMeta'
import ResumeUpload from '@/src/components/recommendations/ResumeUpload'
import RecommendationList from '@/src/components/recommendations/RecommendationList'
import { Progress } from '@/src/components/ui/progress'
import { Skeleton } from '@/src/components/ui/skeleton'
import { Button } from '@/src/components/ui/button'
import { toast } from 'sonner'
import { FileText, RefreshCw, Loader2 } from 'lucide-react'

const PAGE_SIZE = 20

export default function Recommendations() {
  const { user, language } = useAppStore()
  const ru = language === 'ru'
  useSeoMeta({
    title: ru ? 'AI-Рекомендации стажировок и вакансий в строительстве | Траектория' : 'AI Internship & Job Recommendations in Construction | Trajectory',
    description: ru
      ? 'Персональный AI-подбор стажировок и вакансий строительной отрасли на основе вашего профиля, GPA и карьерных целей. Лучшие совпадения студент ↔ компания по всей России.'
      : 'Personalized AI matching of construction-industry internships and jobs based on your profile, GPA and career goals. Best student–company fit across Russia.',
  })
  const hasResume = !!user?.resume_filename

  const [st, setSt] = useState({
    recommendations: [] as any[], page: 1, hasMore: true,
    initialLoading: false, loadingMore: false,
    uploading: false, progress: 0,
    uploadedFile: null as File | null, started: false,
  })
  // react-doctor-disable-next-line react-doctor/no-event-handler -- intentional effect (data load / livekit / auth / media / mount-only)
  const { recommendations, page, hasMore, initialLoading, loadingMore, uploading, progress, uploadedFile, started } = st
  const up = (patch: Partial<typeof st>) => setSt(s => ({ ...s, ...patch }))

  const sentinelRef = useRef<HTMLDivElement | null>(null)
  const observerRef = useRef<IntersectionObserver | null>(null)

  const t = {
    ru: {
      title: 'Умный подбор вакансий',
      subtitleWithResume: 'Рекомендации на основе вашего резюме из профиля',
      subtitleNoResume: 'Загрузите резюме, чтобы получить рекомендации вакансий под ваш опыт и навыки',
      refresh: 'Обновить',
      analyzingTitle: 'Анализируем ваше резюме...',
      analyzingSubtitle: 'Извлекаем навыки и сопоставляем с вакансиями',
      progressLabel: (p: number) => `${p}% завершено`,
      bestMatches: 'Лучшие совпадения для вас',
      noRecsTitle: 'Рекомендации не найдены',
      noRecsSubtitle: 'Попробуйте обновить резюме в профиле или загрузить другое.',
      toastSuccess: 'Резюме успешно проанализировано!',
      toastError: 'Не удалось проанализировать резюме. Попробуйте снова.',
    },
    en: {
      title: 'Smart Job Matching',
      subtitleWithResume: 'Recommendations based on your profile resume',
      subtitleNoResume: 'Upload your resume and our AI will find the perfect Data Science roles for you.',
      refresh: 'Refresh',
      analyzingTitle: 'Analyzing your resume...',
      analyzingSubtitle: 'Extracting skills and matching with vacancies',
      progressLabel: (p: number) => `${p}% complete`,
      bestMatches: 'Best matches for you',
      noRecsTitle: 'No recommendations found',
      noRecsSubtitle: 'Try updating your resume in your profile or uploading a different one.',
      toastSuccess: 'Resume analyzed successfully!',
      toastError: 'Failed to analyze resume. Try again.',
    },
  }[language]

  const loadPage = useCallback(async (pageNum: number, file?: File | null) => {
    if (pageNum === 1) up({ initialLoading: true })
    else up({ loadingMore: true })

    try {
      const recs = file
        ? await api.getRecommendations(file, pageNum, PAGE_SIZE)
        : await api.getRecommendationsFromProfile(pageNum, PAGE_SIZE)

      setSt(s => ({
        ...s,
        recommendations: pageNum === 1 ? recs : [...s.recommendations, ...recs],
        hasMore: recs.length === PAGE_SIZE,
        started: true, initialLoading: false, loadingMore: false, uploading: false,
      }))
    } catch {
      toast.error(t.toastError)
      up({ hasMore: false, initialLoading: false, loadingMore: false, uploading: false })
    }
  }, [t.toastError])

  // Auto-load from profile resume
  const maybeAutoLoad = useEffectEvent(() => {
    if (!started && !uploading) loadPage(1)
  })
  useEffect(() => {
    // react-doctor-disable-next-line react-doctor/no-derived-state -- async/derived server data or DOM measurement, not statically initialisable
    if (hasResume) maybeAutoLoad()
  }, [hasResume])

  const handleUpload = (file: File) => {
    up({ uploading: true, progress: 0, uploadedFile: file, recommendations: [], page: 1, hasMore: true })
    const interval = setInterval(() => {
      setSt(s => {
        if (s.progress >= 95) { clearInterval(interval); return s }
        return { ...s, progress: s.progress + 5 }
      })
    }, 100)
    loadPage(1, file).then(() => {
      clearInterval(interval)
      up({ progress: 100 })
      toast.success(t.toastSuccess)
    })
  }

  const handleRefresh = () => {
    up({ recommendations: [], page: 1, hasMore: true })
    loadPage(1, uploadedFile)
  }

  // Infinite scroll observer
  useEffect(() => {
    if (!sentinelRef.current) return
    observerRef.current = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && hasMore && !loadingMore && !initialLoading && started) {
        setSt(s => ({ ...s, page: s.page + 1 }))
      }
    }, { threshold: 0.1 })
    observerRef.current.observe(sentinelRef.current)
    return () => observerRef.current?.disconnect()
  }, [hasMore, loadingMore, initialLoading, started])

  // Load next page
  const loadNextPage = useEffectEvent((p: number) => {
    if (started) loadPage(p, uploadedFile)
  })
  useEffect(() => {
    // react-doctor-disable-next-line react-doctor/no-derived-state -- async/derived server data or DOM measurement, not statically initialisable
    if (page > 1) loadNextPage(page)
  }, [page])

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <div className="text-center space-y-2">
        <h1 className="text-4xl font-bold tracking-tight">{t.title}</h1>
        <p className="text-xl text-muted-foreground">
          {hasResume ? t.subtitleWithResume : t.subtitleNoResume}
        </p>
      </div>

      {hasResume && !uploading && (
        <div className="flex items-center justify-center gap-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <FileText className="size-4" />
            <span>{user.resume_filename}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={initialLoading}
          >
            <RefreshCw className={`size-4 mr-1 ${initialLoading ? 'animate-spin' : ''}`} />
            {ru ? 'Обновить' : 'Refresh'}
          </Button>
        </div>
      )}

      {!hasResume && !started && !uploading && (
        <ResumeUpload onUpload={handleUpload} />
      )}

      {uploading && (
        <div className="bg-card border rounded-xl p-12 flex flex-col items-center justify-center gap-y-6 animate-in fade-in zoom-in duration-500">
          <div className="relative size-24">
            <div className="absolute inset-0 border-4 border-primary/20 rounded-full"></div>
            <div className="absolute inset-0 border-4 border-primary rounded-full border-t-transparent animate-spin"></div>
          </div>
          <div className="text-center space-y-2">
            <h3 className="text-xl font-semibold">{t.analyzingTitle}</h3>
            <p className="text-muted-foreground">{t.analyzingSubtitle}</p>
          </div>
          <div className="w-full max-w-md space-y-2">
            <Progress value={progress} className="h-2" />
            <p className="text-xs text-center text-muted-foreground">{t.progressLabel(progress)}</p>
          </div>
        </div>
      )}

      {initialLoading && !uploading && (
        <div className="space-y-6">
          {['s1', 's2', 's3'].map(k => <Skeleton key={k} className="h-48 w-full rounded-xl" />)}
        </div>
      )}

      {started && !initialLoading && !uploading && (
        <>
          {recommendations.length > 0 ? (
            <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-700">
              <div className="flex items-center justify-between">
                <h2 className="text-2xl font-bold">{t.bestMatches}</h2>
              </div>
              <RecommendationList
                recommendations={recommendations}
                onHide={(id) => up({ recommendations: recommendations.filter(r => r.vacancy.id !== id) })}
                onHideDirection={(dir) => up({ recommendations: recommendations.filter(r => r.vacancy.direction !== dir) })}
              />
              <div ref={sentinelRef} className="h-10 flex items-center justify-center">
                {loadingMore && <Loader2 className="size-5 animate-spin text-muted-foreground" />}
              </div>
            </div>
          ) : (
            <div className="bg-card border rounded-xl p-12 text-center space-y-3">
              <h3 className="text-xl font-semibold">{t.noRecsTitle}</h3>
              <p className="text-muted-foreground">{t.noRecsSubtitle}</p>
            </div>
          )}
        </>
      )}
    </div>
  )
}
