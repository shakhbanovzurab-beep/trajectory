import { useState, useEffect, useRef } from 'react'
import { api } from '@/src/lib/api'
import { useAppStore } from '@/src/lib/store'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { Skeleton } from '@/src/components/ui/skeleton'
import { Badge } from '@/src/components/ui/badge'
import { Textarea } from '@/src/components/ui/textarea'
import {
  Building2,
  MessageSquare,
  Send,
  CheckCircle2,
  Lock,
  ChevronRight,
  ChevronDown,
  Trash2,
  Star,
  Users,
  AlertTriangle,
  Loader2,
  ArrowLeft,
  Wallet,
  TrendingUp,
  Heart,
  Clock,
} from 'lucide-react'
import { cn } from '@/src/lib/utils'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
} from '@/src/lib/charts'

interface Company {
  company: string
  job_title: string
}

interface MyReview {
  id: number
  company_name: string
  job_title: string
  quality_score: number
  is_valid: boolean
  created_at: string | null
}

interface CompanyListItem {
  company_name: string
  normalized: string
  review_count: number
  avg_quality: number
}

interface SalaryData {
  company: string
  avg_salary: number
  min_salary: number
  max_salary: number
  avg_bonus: number | null
  count: number
}

interface RatingData {
  company: string
  satisfaction: number | null
  culture: number | null
  growth: number | null
  work_life_balance: number | null
  reviews: number
}

type View = 'home' | 'survey' | 'analytics-detail'

function AnimatedDots() {
  const [dots, setDots] = useState('.')
  useEffect(() => {
    const timer = setInterval(() => {
      setDots(prev => prev.length >= 3 ? '.' : prev + '.')
    }, 500)
    return () => clearInterval(timer)
  }, [])
  return <span className="inline-block w-4">{dots}</span>
}

const fmtSalary = (v: number) => {
  if (v >= 1000000) return `${(v / 1000000).toFixed(1)}M`
  if (v >= 1000) return `${Math.round(v / 1000)}K`
  return String(v)
}

const RATING_KEYS = ['satisfaction', 'culture', 'growth', 'work_life_balance'] as const

export default function CompanyReviews() {
  const { language } = useAppStore()
  const ru = language === 'ru'

  const RATING_LABELS: Record<string, string> = {
    satisfaction: ru ? 'Удовлетворённость' : 'Satisfaction',
    culture: ru ? 'Культура' : 'Culture',
    growth: ru ? 'Рост' : 'Growth',
    work_life_balance: 'Work-Life',
  }

  const [st, setSt] = useState({
    view: 'home' as View,
    companies: [] as Company[], myReviews: [] as MyReview[], hasAccess: false,
    analyticsCompanies: [] as CompanyListItem[], salaryData: [] as SalaryData[],
    ratingsData: [] as RatingData[], loadingHome: true, hint: '',
    selectedCompany: null as Company | null, questions: [] as string[], currentQ: 0,
    answers: {} as Record<number, string>, loadingQuestions: false, submitting: false,
    submitResult: null as { quality_score: number; is_valid: boolean } | null,
    detailCompany: '', detailData: null as any, loadingDetail: false,
    expandedQuestion: null as number | null,
  })
  const { view, companies, myReviews, hasAccess, analyticsCompanies, salaryData, ratingsData, loadingHome, hint,
    selectedCompany, questions, currentQ, answers, loadingQuestions, submitting, submitResult,
    detailCompany, detailData, loadingDetail, expandedQuestion } = st
  const setView = (v: View) => setSt(s => ({ ...s, view: v }))
  const setCompanies = (v: Company[]) => setSt(s => ({ ...s, companies: v }))
  const setMyReviews = (v: MyReview[]) => setSt(s => ({ ...s, myReviews: v }))
  const setHasAccess = (v: boolean) => setSt(s => ({ ...s, hasAccess: v }))
  const setAnalyticsCompanies = (v: CompanyListItem[]) => setSt(s => ({ ...s, analyticsCompanies: v }))
  const setSalaryData = (v: SalaryData[]) => setSt(s => ({ ...s, salaryData: v }))
  const setRatingsData = (v: RatingData[]) => setSt(s => ({ ...s, ratingsData: v }))
  const setLoadingHome = (v: boolean) => setSt(s => ({ ...s, loadingHome: v }))
  const setHint = (v: string) => setSt(s => ({ ...s, hint: v }))
  const setSelectedCompany = (v: Company | null) => setSt(s => ({ ...s, selectedCompany: v }))
  const setQuestions = (v: string[]) => setSt(s => ({ ...s, questions: v }))
  const setCurrentQ = (v: number) => setSt(s => ({ ...s, currentQ: v }))
  const setAnswers = (v: Record<number, string> | ((p: Record<number, string>) => Record<number, string>)) => setSt(s => ({ ...s, answers: typeof v === 'function' ? v(s.answers) : v }))
  const setLoadingQuestions = (v: boolean) => setSt(s => ({ ...s, loadingQuestions: v }))
  const setSubmitting = (v: boolean) => setSt(s => ({ ...s, submitting: v }))
  const setSubmitResult = (v: { quality_score: number; is_valid: boolean } | null) => setSt(s => ({ ...s, submitResult: v }))
  const setDetailCompany = (v: string) => setSt(s => ({ ...s, detailCompany: v }))
  const setDetailData = (v: any) => setSt(s => ({ ...s, detailData: v }))
  const setLoadingDetail = (v: boolean) => setSt(s => ({ ...s, loadingDetail: v }))
  const setExpandedQuestion = (v: number | null) => setSt(s => ({ ...s, expandedQuestion: v }))

  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    // react-doctor-disable-next-line react-doctor/no-initialize-state -- async/derived server data or DOM measurement, not statically initialisable
    loadHome()
  }, [])

  async function loadHome() {
    setLoadingHome(true)
    try {
      const [companiesRes, reviewsRes, accessRes] = await Promise.all([
        api.getMyCompanies(),
        api.getMyReviews(),
        api.checkReviewAccess(),
      ])
      setCompanies(companiesRes.companies || [])
      setHint(companiesRes.hint || '')
      setMyReviews(reviewsRes)
      setHasAccess(accessRes.has_access)

      if (accessRes.has_access) {
        try {
          const analytics = await api.getCompanyAnalytics()
          setAnalyticsCompanies(analytics.companies || [])
          setSalaryData(analytics.salary_by_company || [])
          setRatingsData(analytics.ratings_by_company || [])
        } catch { /* no access yet */ }
      }
    } catch (e) {
      console.error(e)
    } finally {
      setLoadingHome(false)
    }
  }

  async function startSurvey(company: Company) {
    setSelectedCompany(company)
    setQuestions([])
    setCurrentQ(0)
    setAnswers({})
    setSubmitResult(null)
    setView('survey')
    setLoadingQuestions(true)
    try {
      const res = await api.generateReviewQuestions(company.company, company.job_title)
      setQuestions(res.questions)
    } catch (e: any) {
      alert(e.message || (ru ? 'Ошибка генерации вопросов' : 'Failed to generate questions'))
      setView('home')
    } finally {
      setLoadingQuestions(false)
    }
  }

  async function handleSubmit() {
    if (!selectedCompany) return
    const qaList = questions.flatMap((q, i) => {
      const answer = (answers[i] || '').trim()
      return answer.length > 0 ? [{ question: q, answer }] : []
    })

    if (qaList.length === 0) {
      alert(ru ? 'Ответьте хотя бы на один вопрос' : 'Answer at least one question')
      return
    }

    setSubmitting(true)
    try {
      const result = await api.submitReview(selectedCompany.company, selectedCompany.job_title, qaList)
      setSubmitResult(result)
    } catch (e: any) {
      alert(e.message || (ru ? 'Ошибка отправки' : 'Submission error'))
    } finally {
      setSubmitting(false)
    }
  }

  async function openDetail(companyName: string) {
    setDetailCompany(companyName)
    setExpandedQuestion(null)
    setView('analytics-detail')
    setLoadingDetail(true)
    try {
      const res = await api.getCompanyAnalytics(companyName)
      setDetailData(res.detail)
    } catch (e) {
      console.error(e)
    } finally {
      setLoadingDetail(false)
    }
  }

  async function deleteReview(id: number) {
    if (!confirm(ru ? 'Удалить отзыв?' : 'Delete review?')) return
    await api.deleteReview(id)
    setMyReviews(prev => prev.filter(r => r.id !== id))
    const accessRes = await api.checkReviewAccess()
    setHasAccess(accessRes.has_access)
  }

  const answeredCount = Object.values(answers).filter(a => a.trim().length > 0).length

  // ── SURVEY VIEW ──
  if (view === 'survey') {
    if (submitResult) {
      return (
        <div className="max-w-2xl mx-auto py-8 space-y-6">
          <Card>
            <CardContent className="p-8 text-center space-y-4">
              <CheckCircle2 className="size-16 mx-auto text-green-500" />
              <h2 className="text-2xl font-bold">
                {ru ? 'Отзыв отправлен!' : 'Review submitted!'}
              </h2>
              <p className="text-muted-foreground">
                {ru ? 'Качество отзыва:' : 'Review quality:'}{' '}
                <span className="font-bold text-foreground">{Math.round(submitResult.quality_score)}%</span>
              </p>
              {!submitResult.is_valid && (
                <p className="text-yellow-500 text-sm">
                  {ru
                    ? 'Отзыв оценён как недостаточно информативный. Он не будет использован в аналитике.'
                    : 'The review was assessed as insufficiently informative. It will not be used in analytics.'}
                </p>
              )}
              <Button onClick={() => { setView('home'); loadHome() }}>
                {ru ? 'Вернуться' : 'Go back'}
              </Button>
            </CardContent>
          </Card>
        </div>
      )
    }

    return (
      <div className="max-w-2xl mx-auto py-4 space-y-4">
        <Button variant="ghost" size="sm" onClick={() => setView('home')}>
          <ArrowLeft className="size-4 mr-1" /> {ru ? 'Назад' : 'Back'}
        </Button>

        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Building2 className="size-5 text-primary" />
            {selectedCompany?.company}
          </h2>
          <p className="text-sm text-muted-foreground">{selectedCompany?.job_title}</p>
        </div>

        {loadingQuestions ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              {ru
                ? 'Мы подготовили вопросы специально под тебя'
                : 'We prepared questions just for you'}
              <AnimatedDots />
            </div>
            {['sk-q1', 'sk-q2', 'sk-q3'].map(k => <Skeleton key={k} className="h-20" />)}
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <MessageSquare className="size-4" />
              {answeredCount} {ru ? 'из' : 'of'} {questions.length} {ru ? 'вопросов' : 'questions'}
            </div>

            <div className="space-y-4">
              {questions.map((q, qi) => (
                <Card key={`q-${q.slice(0,20)}`} className={cn(
                  "transition-all",
                  qi === currentQ ? "border-primary shadow-sm" : "opacity-80"
                )}>
                  <CardContent className="p-4 space-y-3">
                    <p className="text-sm font-medium">{qi + 1}. {q}</p>
                    <Textarea
                      ref={qi === currentQ ? textareaRef : undefined}
                      placeholder={ru ? 'Ваш ответ...' : 'Your answer...'}
                      value={answers[qi] || ''}
                      onChange={(e) => setAnswers(prev => ({ ...prev, [qi]: e.target.value }))}
                      onFocus={() => setCurrentQ(qi)}
                      rows={3}
                      className="resize-none"
                    />
                  </CardContent>
                </Card>
              ))}
            </div>

            <div className="flex justify-end pt-4">
              <Button
                onClick={handleSubmit}
                disabled={answeredCount === 0 || submitting}
              >
                {submitting ? (
                  <><Loader2 className="size-4 mr-1 animate-spin" /> {ru ? 'Проверяем...' : 'Checking...'}</>
                ) : (
                  <><Send className="size-4 mr-1" /> {ru ? 'Отправить' : 'Submit'}</>
                )}
              </Button>
            </div>
          </>
        )}
      </div>
    )
  }

  // ── ANALYTICS DETAIL VIEW ──
  if (view === 'analytics-detail') {
    // Prepare detail metrics for charts
    const detailMetrics = detailData?.metrics || []
    const detailSalaries = detailMetrics.flatMap((m: any) => m.salary
      ? [{ job_title: m.job_title, salary: m.salary, bonus: m.bonus || 0 }]
      : [])

    const detailRatings = RATING_KEYS.flatMap(key => {
      const vals = detailMetrics.flatMap((m: any) => {
        const v = m[key]
        return v != null ? [v] : []
      }) as number[]
      const value = vals.length > 0 ? +(vals.reduce((a: number, b: number) => a + b, 0) / vals.length).toFixed(1) : 0
      return value > 0
        ? [{ metric: RATING_LABELS[key], value, fullMark: 10 }]
        : []
    })

    return (
      <div className="space-y-6">
        <Button variant="ghost" size="sm" onClick={() => setView('home')}>
          <ArrowLeft className="size-4 mr-1" /> {ru ? 'Назад' : 'Back'}
        </Button>

        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Building2 className="size-5 text-primary" />
            {detailCompany}
          </h2>
        </div>

        {loadingDetail ? (
          <div className="space-y-4">
            {['sk-d1', 'sk-d2', 'sk-d3'].map(k => <Skeleton key={k} className="h-48" />)}
          </div>
        ) : detailData ? (
          <>
            <div className="flex flex-wrap gap-2">
              <Badge variant="secondary">
                <Users className="size-3 mr-1" />
                {detailData.total_reviews} {ru ? 'отзывов' : 'reviews'}
              </Badge>
              {detailData.job_titles.map((jt: string) => (
                <Badge key={jt} variant="outline">{jt}</Badge>
              ))}
            </div>

            {/* Detail charts row */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Salary chart for this company */}
              {detailSalaries.length > 0 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Wallet className="size-4 text-green-500" />
                      {ru ? 'Зарплаты по должностям' : 'Salaries by position'}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="h-[250px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={detailSalaries} margin={{ top: 5, right: 10, bottom: 5, left: 10 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                          <XAxis dataKey="job_title" tick={{ fontSize: 10 }} />
                          <YAxis tickFormatter={fmtSalary} />
                          <Tooltip
                            formatter={(v: number, name: string) =>
                              [`${v.toLocaleString()} ₽`, name === 'salary'
                                ? (ru ? 'Зарплата' : 'Salary')
                                : (ru ? 'Премия' : 'Bonus')]
                            }
                          />
                          <Bar
                            dataKey="salary"
                            name={ru ? 'Зарплата' : 'Salary'}
                            fill="#10b981"
                            radius={[4, 4, 0, 0]}
                          />
                          <Bar
                            dataKey="bonus"
                            name={ru ? 'Премия' : 'Bonus'}
                            fill="#f59e0b"
                            radius={[4, 4, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Radar chart for this company */}
              {detailRatings.length > 0 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Star className="size-4 text-amber-500" />
                      {ru ? 'Оценки' : 'Ratings'}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="h-[250px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <RadarChart data={detailRatings}>
                          <PolarGrid stroke="hsl(var(--border))" />
                          <PolarAngleAxis dataKey="metric" tick={{ fontSize: 11 }} />
                          <PolarRadiusAxis angle={90} domain={[0, 10]} tick={{ fontSize: 9 }} />
                          <Radar
                            dataKey="value"
                            stroke="#3b82f6"
                            fill="#3b82f6"
                            fillOpacity={0.3}
                          />
                        </RadarChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>

            {/* Expandable Q&A */}
            <div>
              <h3 className="text-sm font-bold mb-3 text-muted-foreground uppercase tracking-wider">
                {ru ? 'Анонимные ответы' : 'Anonymous answers'}
              </h3>
              <div className="space-y-2">
                {detailData.questions.map((qBlock: any, qi: number) => (
                  <Card key={qBlock.question} className="overflow-hidden">
                    <button type="button"
                      className="w-full flex items-center justify-between p-4 text-left hover:bg-accent/50 transition-colors"
                      onClick={() => setExpandedQuestion(expandedQuestion === qi ? null : qi)}
                    >
                      <span className="text-sm font-medium pr-4">{qBlock.question}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <Badge variant="secondary" className="text-xs">
                          {qBlock.answers.length}
                        </Badge>
                        <ChevronDown className={cn(
                          "size-4 text-muted-foreground transition-transform",
                          expandedQuestion === qi && "rotate-180"
                        )} />
                      </div>
                    </button>
                    {expandedQuestion === qi && (
                      <CardContent className="pt-0 pb-4 px-4 space-y-3 border-t">
                        {qBlock.answers.map((a: any) => (
                          <div key={`${a.job_title}-${a.answer}`} className="border-l-2 border-primary/30 pl-3 py-1.5">
                            <p className="text-sm">{a.answer}</p>
                            <p className="text-xs text-muted-foreground mt-0.5">{a.job_title}</p>
                          </div>
                        ))}
                      </CardContent>
                    )}
                  </Card>
                ))}
              </div>
            </div>

            {detailData.questions.length === 0 && detailSalaries.length === 0 && (
              <Card>
                <CardContent className="p-8 text-center text-muted-foreground">
                  {ru ? 'Нет данных для отображения' : 'No data to display'}
                </CardContent>
              </Card>
            )}
          </>
        ) : (
          <Card>
            <CardContent className="p-8 text-center text-muted-foreground">
              {ru ? 'Не удалось загрузить данные' : 'Failed to load data'}
            </CardContent>
          </Card>
        )}
      </div>
    )
  }

  // ── HOME VIEW ──
  if (loadingHome) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </div>
        <Skeleton className="h-60" />
      </div>
    )
  }

  const reviewedCompanies = new Set(myReviews.map(r => r.company_name.toLowerCase()))
  const availableForSurvey = companies.filter(
    c => !reviewedCompanies.has(c.company.toLowerCase())
  )

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold">
          {ru ? 'Отзывы о компаниях' : 'Company Reviews'}
        </h2>
        <p className="text-muted-foreground text-sm">
          {ru
            ? 'Анонимная аналитика по компаниям на основе отзывов сотрудников'
            : 'Anonymous analytics based on employee reviews'}
        </p>
      </div>

      {/* ── Survey invitation ── */}
      {availableForSurvey.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <MessageSquare className="size-5 text-primary" />
              {ru ? 'Пройдите опрос о вашем месте работы' : 'Take a survey about your workplace'}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground mb-4">
              {ru
                ? 'Мы зададим вопросы о вашем опыте работы. Данные анонимны и используются для аналитики.'
                : 'We will ask about your work experience. Data is anonymous and used for analytics.'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {availableForSurvey.map((c) => (
                <button type="button"
                  key={`${c.company}-${c.job_title}`}
                  onClick={() => startSurvey(c)}
                  className="flex items-center justify-between p-3 rounded-lg border hover:border-primary hover:bg-accent transition-colors text-left group"
                >
                  <div>
                    <p className="font-medium group-hover:text-primary transition-colors">{c.company}</p>
                    <p className="text-xs text-muted-foreground">{c.job_title}</p>
                  </div>
                  <ChevronRight className="size-4 text-muted-foreground group-hover:text-primary" />
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {companies.length === 0 && hint && (
        <Card>
          <CardContent className="p-6 text-center">
            <AlertTriangle className="size-10 mx-auto mb-3 text-yellow-500" />
            <p className="text-muted-foreground">{hint}</p>
          </CardContent>
        </Card>
      )}

      {/* ── My reviews ── */}
      {myReviews.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Star className="size-5 text-amber-500" />
              {ru ? 'Мои отзывы' : 'My reviews'}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {myReviews.map((r) => (
              <div key={r.id} className="flex items-center justify-between py-2 border-b last:border-0">
                <div>
                  <p className="font-medium text-sm">{r.company_name}</p>
                  <p className="text-xs text-muted-foreground">{r.job_title}</p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge variant={r.is_valid ? 'secondary' : 'outline'} className="text-xs">
                    {Math.round(r.quality_score)}%
                  </Badge>
                  {!r.is_valid && (
                    <Badge variant="outline" className="text-xs text-yellow-500 border-yellow-500/30">
                      {ru ? 'Не прошёл проверку' : 'Did not pass review'}
                    </Badge>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8 text-muted-foreground hover:text-destructive"
                    onClick={() => deleteReview(r.id)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* ── Analytics ── */}
      {!hasAccess ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Building2 className="size-5 text-blue-500" />
              {ru ? 'Аналитика по компаниям' : 'Company analytics'}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-center py-6 space-y-3">
              <Lock className="size-10 mx-auto text-muted-foreground" />
              <p className="text-muted-foreground text-sm">
                {ru
                  ? 'Поделитесь отзывом о своей компании, чтобы получить доступ к аналитике'
                  : 'Share a review about your company to get access to analytics'}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Salary comparison chart */}
          {salaryData.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <Wallet className="size-5 text-green-500" />
                  {ru ? 'Зарплаты по компаниям (net)' : 'Salaries by company (net)'}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-[300px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={salaryData}
                      margin={{ top: 5, right: 10, bottom: 40, left: 10 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                      <XAxis
                        dataKey="company"
                        tick={{ fontSize: 10 }}
                        angle={-20}
                        textAnchor="end"
                      />
                      <YAxis tickFormatter={fmtSalary} />
                      <Tooltip
                        formatter={(v: number, name: string) => [
                          `${v.toLocaleString()} ₽`,
                          name === 'avg_salary'
                            ? (ru ? 'Ср. зарплата' : 'Avg. salary')
                            : name === 'avg_bonus'
                              ? (ru ? 'Ср. премия' : 'Avg. bonus')
                              : name,
                        ]}
                        labelFormatter={(label) => {
                          const item = salaryData.find(d => d.company === label)
                          return `${label} (${item?.count || 0} ${ru ? 'отзывов' : 'reviews'})`
                        }}
                      />
                      <Bar
                        dataKey="avg_salary"
                        name={ru ? 'Ср. зарплата' : 'Avg. salary'}
                        fill="#10b981"
                        radius={[4, 4, 0, 0]}
                        cursor="pointer"
                        onClick={(data) => data?.company && openDetail(data.company)}
                      />
                      <Bar
                        dataKey="avg_bonus"
                        name={ru ? 'Ср. премия' : 'Avg. bonus'}
                        fill="#f59e0b"
                        radius={[4, 4, 0, 0]}
                        cursor="pointer"
                        onClick={(data) => data?.company && openDetail(data.company)}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Ratings comparison chart */}
          {ratingsData.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <Heart className="size-5 text-pink-500" />
                  {ru ? 'Удовлетворённость по компаниям' : 'Satisfaction by company'}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-[300px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={ratingsData}
                      margin={{ top: 5, right: 10, bottom: 40, left: 10 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                      <XAxis
                        dataKey="company"
                        tick={{ fontSize: 10 }}
                        angle={-20}
                        textAnchor="end"
                      />
                      <YAxis domain={[0, 10]} />
                      <Tooltip
                        formatter={(v: number, name: string) => [
                          `${v}/10`,
                          RATING_LABELS[name] || name,
                        ]}
                        labelFormatter={(label) => {
                          const item = ratingsData.find(d => d.company === label)
                          return `${label} (${item?.reviews || 0} ${ru ? 'отзывов' : 'reviews'})`
                        }}
                      />
                      <Bar
                        dataKey="satisfaction"
                        name="satisfaction"
                        fill="#3b82f6"
                        radius={[2, 2, 0, 0]}
                        cursor="pointer"
                        onClick={(data) => data?.company && openDetail(data.company)}
                      />
                      <Bar
                        dataKey="culture"
                        name="culture"
                        fill="#8b5cf6"
                        radius={[2, 2, 0, 0]}
                        cursor="pointer"
                        onClick={(data) => data?.company && openDetail(data.company)}
                      />
                      <Bar
                        dataKey="growth"
                        name="growth"
                        fill="#10b981"
                        radius={[2, 2, 0, 0]}
                        cursor="pointer"
                        onClick={(data) => data?.company && openDetail(data.company)}
                      />
                      <Bar
                        dataKey="work_life_balance"
                        name="work_life_balance"
                        fill="#f59e0b"
                        radius={[2, 2, 0, 0]}
                        cursor="pointer"
                        onClick={(data) => data?.company && openDetail(data.company)}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex flex-wrap gap-3 mt-2 justify-center">
                  {Object.entries(RATING_LABELS).map(([key, label]) => (
                    <div key={key} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <div className="size-2.5 rounded-sm" style={{
                        backgroundColor: key === 'satisfaction' ? '#3b82f6'
                          : key === 'culture' ? '#8b5cf6'
                          : key === 'growth' ? '#10b981'
                          : '#f59e0b'
                      }} />
                      {label}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Company list for drill-down */}
          {analyticsCompanies.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <Building2 className="size-5 text-blue-500" />
                  {ru ? 'Все компании' : 'All companies'}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {analyticsCompanies.map((c) => (
                  <button type="button"
                    key={c.normalized}
                    onClick={() => openDetail(c.company_name)}
                    className="flex items-center justify-between w-full p-3 rounded-lg border hover:border-primary hover:bg-accent transition-colors text-left group"
                  >
                    <div>
                      <p className="font-medium group-hover:text-primary transition-colors">{c.company_name}</p>
                      <p className="text-xs text-muted-foreground">
                        {c.review_count} {ru ? 'отзывов' : 'reviews'}
                      </p>
                    </div>
                    <ChevronRight className="size-4 text-muted-foreground group-hover:text-primary" />
                  </button>
                ))}
              </CardContent>
            </Card>
          )}

          {analyticsCompanies.length === 0 && (
            <Card>
              <CardContent className="p-6 text-center text-muted-foreground text-sm">
                {ru
                  ? 'Пока нет данных. Станьте первым, кто оставит отзыв!'
                  : 'No data yet. Be the first to leave a review!'}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
