import { useState, useCallback } from 'react'
import { SafeHtml } from '@/src/components/ui/safe-html'
import { useQuery } from '@tanstack/react-query'
import { Card } from '@/src/components/ui/card'
import { Badge } from '@/src/components/ui/badge'
import { Button } from '@/src/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog'
import { Skeleton } from '@/src/components/ui/skeleton'
import { ExternalLink, Building2, MapPin, CheckCircle2, EyeOff, ThumbsUp, ThumbsDown } from 'lucide-react'
import { Vacancy, api } from '@/src/lib/api'
import { useAppStore } from '@/src/lib/store'

const EXP_MAP_RU: Record<string, string> = {
  noExperience: 'Без опыта',
  between1And3: '1–3 года',
  between3And6: '3–6 лет',
  moreThan6: '6+ лет',
}

const EXP_MAP_EN: Record<string, string> = {
  noExperience: 'No experience',
  between1And3: '1–3 years',
  between3And6: '3–6 years',
  moreThan6: '6+ years',
}

interface Recommendation {
  vacancy: Vacancy
  match_score: number
  explanation: string
}

function VacancyDetailDialog({ vacancyId, open, onClose, ru }: { vacancyId: string; open: boolean; onClose: () => void; ru: boolean }) {
  const { data: vacancy, isLoading } = useQuery({
    queryKey: ['vacancy-detail', vacancyId],
    queryFn: () => api.getVacancyDetail(vacancyId),
    enabled: open,
  })
  const EXP_MAP = ru ? EXP_MAP_RU : EXP_MAP_EN

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="text-xl">
            {vacancy ? vacancy.title : (ru ? 'Загрузка...' : 'Loading...')}
          </DialogTitle>
        </DialogHeader>
        {isLoading && (
          <div className="space-y-4 py-4">
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-40 w-full" />
          </div>
        )}
        {vacancy && (
          <>
            <div className="flex items-center gap-2 mb-1">
              <Badge variant="secondary">{vacancy.direction}</Badge>
              <Badge variant="outline">{EXP_MAP[vacancy.experience] || vacancy.experience}</Badge>
            </div>
            <div className="flex items-center gap-4 text-sm text-muted-foreground pt-1">
              <span className="flex items-center gap-1">
                <Building2 className="size-4" />
                {vacancy.company}
              </span>
              <span className="flex items-center gap-1">
                <MapPin className="size-4" />
                {vacancy.area}
              </span>
            </div>
            {(vacancy.salary_from || vacancy.salary_to) && (
              <p className="text-lg font-bold pt-2">
                {[vacancy.salary_from && `${ru ? 'от' : 'from'} ${vacancy.salary_from.toLocaleString()}`, vacancy.salary_to && `${ru ? 'до' : 'to'} ${vacancy.salary_to.toLocaleString()}`].filter(Boolean).join(' ')} ₽
              </p>
            )}

            {(vacancy.key_skills?.length ?? 0) > 0 && (
              <div className="flex flex-wrap gap-2 pt-2">
                {vacancy.key_skills.map(skill => (
                  <Badge key={skill} variant="outline">{skill}</Badge>
                ))}
              </div>
            )}

            {vacancy.description && (
              <SafeHtml
                html={vacancy.description}
                className="prose prose-sm dark:prose-invert max-w-none pt-4 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-1 [&_p]:my-2"
              />
            )}

            <div className="flex gap-3 pt-4 border-t">
              <Button className="flex-1" asChild>
                <a
                  href={vacancy.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => api.trackInteraction(vacancyId, 'apply')}
                >
                  {ru ? 'Откликнуться на HH' : 'Apply on HH'}
                  <ExternalLink className="size-4 ml-2" />
                </a>
              </Button>
              <Button variant="outline" onClick={onClose}>{ru ? 'Закрыть' : 'Close'}</Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

interface Props {
  recommendations: Recommendation[]
  onHide?: (vacancyId: string) => void
  onHideDirection?: (direction: string) => void
}

export default function RecommendationList({ recommendations, onHide, onHideDirection }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const { language } = useAppStore()
  const ru = language === 'ru'

  const handleView = useCallback((id: string) => {
    api.trackInteraction(id, 'view')
    setSelectedId(id)
  }, [])

  const handleApply = useCallback((id: string) => {
    api.trackInteraction(id, 'apply')
  }, [])

  const handleHide = useCallback((id: string) => {
    api.trackInteraction(id, 'hide')
    onHide?.(id)
  }, [onHide])

  const handleHideDirection = useCallback((direction: string) => {
    api.trackInteraction(direction, 'hide_direction')
    onHideDirection?.(direction)
  }, [onHideDirection])

  const [feedback, setFeedback] = useState<Record<string, 'like' | 'dislike'>>({})

  const handleFeedback = useCallback((id: string, signal: 'like' | 'dislike') => {
    api.recommendationFeedback(id, signal)
    setFeedback((prev) => ({ ...prev, [id]: signal }))
  }, [])

  return (
    <>
      <div className="grid grid-cols-1 gap-6">
        {recommendations.map((rec) => (
          <Card key={rec.vacancy.id} className="overflow-hidden group hover:shadow-lg transition-all border-l-2 border-l-primary">
            <div className="flex flex-col md:flex-row">
              <div className="flex-1 p-6">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <Badge
                        variant="secondary"
                        className="cursor-pointer hover:line-through"
                        title={ru ? 'Скрыть это направление' : 'Hide this direction'}
                        onClick={() => handleHideDirection(rec.vacancy.direction)}
                      >
                        {rec.vacancy.direction} &times;
                      </Badge>
                      <Badge className="bg-emerald-500 hover:bg-emerald-600 text-white border-none">
                        {rec.match_score}% {ru ? 'Совпадение' : 'Match'}
                      </Badge>
                    </div>
                    <h3 className="text-xl font-bold group-hover:text-primary transition-colors">
                      {rec.vacancy.title}
                    </h3>
                    <div className="flex items-center gap-4 text-sm text-muted-foreground mt-1">
                      <span className="flex items-center gap-1">
                        <Building2 className="size-4" />
                        {rec.vacancy.company}
                      </span>
                      <span className="flex items-center gap-1">
                        <MapPin className="size-4" />
                        {rec.vacancy.area}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <button type="button"
                      onClick={() => handleHide(rec.vacancy.id)}
                      className="text-muted-foreground hover:text-destructive transition-colors p-1"
                      title={ru ? 'Скрыть' : 'Hide'}
                    >
                      <EyeOff className="size-4" />
                    </button>
                    <div className="text-right hidden md:block">
                      {(rec.vacancy.salary_from || rec.vacancy.salary_to) ? (
                        <>
                          <p className="text-lg font-bold">
                            {[rec.vacancy.salary_from && `${ru ? 'от' : 'from'} ${rec.vacancy.salary_from.toLocaleString()}`, rec.vacancy.salary_to && `${ru ? 'до' : 'to'} ${rec.vacancy.salary_to.toLocaleString()}`].filter(Boolean).join(' ')} ₽
                          </p>
                          <p className="text-xs text-muted-foreground">{ru ? 'Зарплата в месяц' : 'Monthly salary'}</p>
                        </>
                      ) : (
                        <p className="text-sm text-muted-foreground">{ru ? 'Зарплата не указана' : 'Salary not specified'}</p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="bg-muted/30 rounded-lg p-4 mb-4">
                  <h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
                    <CheckCircle2 className="size-4 text-emerald-500" />
                    {ru ? 'Почему это вам подходит' : 'Why this suits you'}
                  </h4>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {rec.explanation}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {(rec.vacancy.key_skills ?? []).map(skill => (
                    <Badge key={skill} variant="outline" className="bg-background">
                      {skill}
                    </Badge>
                  ))}
                </div>
              </div>

              <div className="bg-muted/10 p-6 flex flex-col justify-center border-t md:border-t-0 md:border-l min-w-[200px]">
                <Button className="w-full mb-2" asChild>
                  <a
                    href={rec.vacancy.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => handleApply(rec.vacancy.id)}
                  >
                    {ru ? 'Откликнуться на HH' : 'Apply on HH'}
                    <ExternalLink className="size-4 ml-2" />
                  </a>
                </Button>
                <Button variant="outline" className="w-full" onClick={() => handleView(rec.vacancy.id)}>
                  {ru ? 'Подробнее' : 'Details'}
                </Button>
                <div className="flex items-center justify-center gap-4 mt-3">
                  <button type="button"
                    onClick={() => handleFeedback(rec.vacancy.id, 'like')}
                    className={`p-1 transition-colors ${feedback[rec.vacancy.id] === 'like' ? 'text-emerald-500' : 'text-muted-foreground hover:text-emerald-500'}`}
                    title={ru ? 'Хорошая рекомендация' : 'Good recommendation'}
                  >
                    <ThumbsUp className="size-4" />
                  </button>
                  <button type="button"
                    onClick={() => handleFeedback(rec.vacancy.id, 'dislike')}
                    className={`p-1 transition-colors ${feedback[rec.vacancy.id] === 'dislike' ? 'text-destructive' : 'text-muted-foreground hover:text-destructive'}`}
                    title={ru ? 'Не подходит' : 'Not relevant'}
                  >
                    <ThumbsDown className="size-4" />
                  </button>
                </div>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {selectedId && (
        <VacancyDetailDialog
          vacancyId={selectedId}
          open={!!selectedId}
          onClose={() => setSelectedId(null)}
          ru={ru}
        />
      )}
    </>
  )
}
