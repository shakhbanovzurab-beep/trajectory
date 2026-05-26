import { useParams, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Badge } from '@/src/components/ui/badge'
import { Button } from '@/src/components/ui/button'
import { Card, CardContent } from '@/src/components/ui/card'
import { Skeleton } from '@/src/components/ui/skeleton'
import { Building2, MapPin, Briefcase, ExternalLink, LogIn, Share2 } from 'lucide-react'
import { format } from 'date-fns'
import { useAppStore } from '@/src/lib/store'
import { SafeHtml } from '@/src/components/ui/safe-html'
import { toast } from 'sonner'
import { formatSalary } from '@/src/lib/utils'
import Logo from '@/src/components/layout/Logo'

interface VacancyData {
  id: string; title: string; company: string; direction: string
  experience: string; area: string; salary_from: number | null
  salary_to: number | null; salary_currency: string | null
  salary_period: string | null; key_skills: string[]
  published_at: string; url: string; description: string | null
  source?: string
}

const EXP_LABELS_RU: Record<string, string> = {
  noExperience: 'Без опыта', between1And3: '1-3 года',
  between3And6: '3-6 лет', moreThan6: 'Более 6 лет',
}
const EXP_LABELS_EN: Record<string, string> = {
  noExperience: 'No experience', between1And3: '1-3 years',
  between3And6: '3-6 years', moreThan6: '6+ years',
}

export default function VacancyPublic() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { token, language } = useAppStore()
  const ru = language === 'ru'
  const expMap = ru ? EXP_LABELS_RU : EXP_LABELS_EN

  const { data: vacancy, isLoading: loading, isError: notFound } = useQuery<VacancyData>({
    queryKey: ['vacancy-public', id],
    queryFn: async () => {
      const r = await fetch(`/api/vacancies/${id}`)
      if (!r.ok) throw new Error('Not found')
      return r.json()
    },
    retry: false,
  })

  const handleShare = async () => {
    const shareUrl = window.location.href
    if (navigator.share) {
      navigator.share({ title: vacancy?.title, url: shareUrl }).catch(() => {})
    } else {
      await navigator.clipboard.writeText(shareUrl)
      toast.success(ru ? 'Ссылка скопирована!' : 'Link copied!')
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background p-6 max-w-3xl mx-auto space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-[400px]" />
      </div>
    )
  }

  if (notFound || !vacancy) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center space-y-4">
          <p className="text-2xl font-bold">{ru ? 'Вакансия не найдена' : 'Vacancy not found'}</p>
          <Button onClick={() => navigate('/')}>
            {ru ? 'На главную' : 'Go home'}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b bg-card">
        <div className="max-w-3xl mx-auto px-6 py-4 flex items-center justify-between">
          <button type="button" onClick={() => navigate('/')} className="hover:opacity-80">
            <Logo className="h-7" />
          </button>
          {!token && (
            <Button variant="outline" size="sm" onClick={() => navigate('/login')}>
              <LogIn className="size-4 mr-2" />
              {ru ? 'Войти' : 'Sign in'}
            </Button>
          )}
          {token && (
            <Button variant="outline" size="sm" onClick={() => navigate('/vacancies')}>
              {ru ? 'К вакансиям' : 'All vacancies'}
            </Button>
          )}
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-6 py-8 space-y-6">
        {/* Title + badges */}
        <div>
          <div className="flex flex-wrap gap-2 mb-3">
            <Badge variant="secondary">{vacancy.direction}</Badge>
            <Badge variant="outline">{expMap[vacancy.experience] || vacancy.experience}</Badge>
          </div>
          <h1 className="text-3xl font-bold">{vacancy.title}</h1>
          <div className="flex flex-wrap items-center gap-4 mt-2 text-muted-foreground">
            <span className="flex items-center gap-1">
              <Building2 className="size-4" />
              {vacancy.company}
            </span>
            <span className="flex items-center gap-1">
              <MapPin className="size-4" />
              {vacancy.area}
            </span>
          </div>
        </div>

        {/* Salary + date */}
        <div className="grid grid-cols-2 gap-4">
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground uppercase font-bold">{ru ? 'Зарплата' : 'Salary'}</p>
              <p className="text-lg font-semibold mt-1">
                {vacancy.salary_from || vacancy.salary_to
                  ? (() => {
                    const cur = vacancy.salary_currency
                    const from = vacancy.salary_from ? formatSalary(vacancy.salary_from, cur) : '...'
                    const to = vacancy.salary_to ? formatSalary(vacancy.salary_to, cur) : '...'
                    const period = vacancy.salary_period === 'year' ? (ru ? ' / год' : ' / yr') : ''
                    return `${from} – ${to}${period}`
                  })()
                  : (ru ? 'Не указана' : 'Not specified')}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground uppercase font-bold">{ru ? 'Опубликовано' : 'Published'}</p>
              <p className="text-lg font-semibold mt-1">
                {format(new Date(vacancy.published_at), 'dd.MM.yy')}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Skills */}
        {vacancy.key_skills.length > 0 && (
          <div>
            <h3 className="font-semibold mb-2 flex items-center gap-2">
              <Briefcase className="size-4" />
              {ru ? 'Ключевые навыки' : 'Key skills'}
            </h3>
            <div className="flex flex-wrap gap-2">
              {vacancy.key_skills.map((skill) => (
                <Badge key={skill} variant="secondary" className="px-3 py-1">{skill}</Badge>
              ))}
            </div>
          </div>
        )}

        {/* Description */}
        {vacancy.description && (
          <div className="prose prose-sm dark:prose-invert max-w-none">
            <h3 className="font-semibold mb-2">{ru ? 'Описание' : 'Description'}</h3>
            <SafeHtml html={vacancy.description} className="text-muted-foreground" />
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-3 pt-4 border-t">
          {token ? (
            <Button asChild className="flex-1 sm:flex-initial">
              <a href={vacancy.url} target="_blank" rel="noopener noreferrer">
                {ru ? 'Откликнуться' : 'Apply'}
                <ExternalLink className="size-4 ml-2" />
              </a>
            </Button>
          ) : (
            <Button className="flex-1 sm:flex-initial" onClick={() => navigate('/login')}>
              <LogIn className="size-4 mr-2" />
              {ru ? 'Войдите, чтобы откликнуться' : 'Sign in to apply'}
            </Button>
          )}
          <Button variant="outline" onClick={handleShare}>
            <Share2 className="size-4 mr-2" />
            {ru ? 'Поделиться' : 'Share'}
          </Button>
        </div>

        {/* Footer CTA for non-authed */}
        {!token && (
          <Card className="bg-primary/5 border-primary/20">
            <CardContent className="p-6 text-center space-y-3">
              <p className="font-semibold text-lg">
                {ru ? 'Зарегистрируйтесь бесплатно' : 'Sign up for free'}
              </p>
              <p className="text-sm text-muted-foreground">
                {ru
                  ? 'Откликайтесь на вакансии, получайте персональные рекомендации и отслеживайте отклики'
                  : 'Apply to vacancies, get personalized recommendations, and track your applications'}
              </p>
              <Button onClick={() => navigate('/login')}>
                {ru ? 'Начать' : 'Get started'}
              </Button>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  )
}
