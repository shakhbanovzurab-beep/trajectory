import { useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/src/components/ui/dialog'
import { Button } from '@/src/components/ui/button'
import { Badge } from '@/src/components/ui/badge'
import { Vacancy, VacancyDetail, api } from '@/src/lib/api'
import { ExternalLink, Building2, MapPin, Briefcase, Heart, Send, Globe, Users, Factory, MessageCircle, Share2 } from 'lucide-react'
import { format } from 'date-fns'
import { useAppStore } from '@/src/lib/store'
import { cn, formatSalary } from '@/src/lib/utils'
import { toast } from 'sonner'
import { SafeHtml } from '@/src/components/ui/safe-html'

function formatHrContactUrl(contact: string): string {
  const c = contact.trim()
  if (c.startsWith('http://') || c.startsWith('https://')) return c
  if (c.startsWith('t.me/') || c.startsWith('@')) {
    const username = c.replace(/^@/, '').replace(/^t\.me\//, '')
    return `https://t.me/${username}`
  }
  if (c.includes('t.me/')) return c.startsWith('//') ? `https:${c}` : `https://${c}`
  if (c.includes('@')) return `mailto:${c}`
  if (c.startsWith('+') || /^\d{10,}$/.test(c)) return `https://wa.me/${c.replace(/[^\d+]/g, '')}`
  return '#'
}

interface VacancyDetailsModalProps {
  vacancy: Vacancy | null
  onClose: () => void
  onApplyTracked?: () => void
}

export default function VacancyDetailsModal({ vacancy, onClose, onApplyTracked }: VacancyDetailsModalProps) {
  const { favoriteIds, addFavoriteId, removeFavoriteId, language } = useAppStore()
  const ru = language === 'ru'
  const [state, setState] = useState({ detail: null as VacancyDetail | null, loadingDetail: false, applying: false, applied: false })

  // react-doctor-disable-next-line react-doctor/no-cascading-set-state
  useEffect(() => {
    if (vacancy) {
      setState(s => ({ ...s, detail: null, applied: false, loadingDetail: true }))
      api.getVacancyDetail(vacancy.id)
        .then(detail => setState(s => ({ ...s, detail, loadingDetail: false })))
        .catch(() => setState(s => ({ ...s, loadingDetail: false })))
    }
  }, [vacancy?.id])

  const { detail, loadingDetail, applying, applied } = state
  const setApplying = (applying: boolean) => setState(s => ({ ...s, applying }))
  const setApplied = (applied: boolean) => setState(s => ({ ...s, applied }))

  if (!vacancy) return null

  const isEmployerVacancy = (detail?.source || vacancy.source) === 'employer'
  const isManualVacancy = (detail?.source || vacancy.source) === 'manual'
  const isDsjVacancy = (detail?.source || vacancy.source) === 'dsj'
  const hrContact = vacancy.hr_contact_url || detail?.hr_contact_url
  const useEnglish = language === 'en' && isDsjVacancy

  const isFav = favoriteIds.includes(vacancy.id)
  const handleToggleFav = () => {
    if (isFav) {
      removeFavoriteId(vacancy.id)
      api.removeFavorite(vacancy.id)
    } else {
      addFavoriteId(vacancy.id)
      api.addFavorite(vacancy.id)
    }
  }

  const handleApply = async () => {
    setApplying(true)
    try {
      await api.applyToVacancy(vacancy.id)
      api.trackInteraction(vacancy.id, 'apply')
      setApplied(true)
      toast.success(ru ? 'Отклик отправлен!' : 'Application sent!')
      onApplyTracked?.()
    } catch {
      toast.error(ru ? 'Не удалось отправить отклик' : 'Failed to send application')
    }
    setApplying(false)
  }

  const handleExternalApply = () => {
    api.trackInteraction(vacancy.id, 'apply')
    onApplyTracked?.()
  }

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/vacancy/${vacancy.id}`
    if (navigator.share) {
      navigator.share({ title: vacancy.title, text: `${vacancy.title} — ${vacancy.company}`, url: shareUrl }).catch(() => {})
    } else {
      await navigator.clipboard.writeText(shareUrl)
      toast.success(ru ? 'Ссылка скопирована!' : 'Link copied!')
    }
  }

  const expMap: Record<string, string> = ru
    ? {
        noExperience: 'Без опыта',
        between1And3: '1-3 года',
        between3And6: '3-6 лет',
        moreThan6: 'Более 6 лет',
      }
    : {
        noExperience: 'No experience',
        between1And3: '1-3 years',
        between3And6: '3-6 years',
        moreThan6: 'More than 6 years',
      }

  return (
    <Dialog open={!!vacancy} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[650px] max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2 mb-2">
            <Badge variant="secondary">{vacancy.direction}</Badge>
            <Badge variant="outline">{expMap[vacancy.experience] || vacancy.experience}</Badge>
            {isEmployerVacancy && (
              <Badge className="bg-blue-500/10 text-blue-600 border-blue-200">
                {ru ? 'Прямой работодатель' : 'Direct employer'}
              </Badge>
            )}
            {isManualVacancy && (
              <Badge className="bg-purple-500/10 text-purple-600 border-purple-200">
                {ru ? 'Из Telegram' : 'From Telegram'}
              </Badge>
            )}
            {isDsjVacancy && (
              <Badge className="bg-emerald-500/10 text-emerald-600 border-emerald-200">
                {ru ? 'Зарубежная вакансия' : 'International vacancy'}
              </Badge>
            )}
          </div>
          <DialogTitle className="text-2xl">{useEnglish && detail?.title_en ? detail.title_en : vacancy.title}</DialogTitle>
          <DialogDescription asChild>
            <div className="flex items-center gap-4 pt-2">
              <div className="flex items-center gap-2">
                {vacancy.employer_url ? (
                  <a
                    href={vacancy.employer_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Building2 className="w-4 h-4" />
                    {vacancy.company}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ) : (
                  <span className="flex items-center gap-1 text-sm text-muted-foreground">
                    <Building2 className="w-4 h-4" />
                    {vacancy.company}
                  </span>
                )}
              </div>
              <span className="flex items-center gap-1 text-sm text-muted-foreground">
                <MapPin className="w-4 h-4" />
                {vacancy.area}
              </span>
            </div>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-muted/50 p-3 rounded-lg">
              <p className="text-xs text-muted-foreground uppercase font-bold tracking-wider">
                {ru ? 'Зарплата' : 'Salary'}
              </p>
              <p className="text-lg font-semibold">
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
            </div>
            <div className="bg-muted/50 p-3 rounded-lg">
              <p className="text-xs text-muted-foreground uppercase font-bold tracking-wider">
                {ru ? 'Опубликовано' : 'Published'}
              </p>
              <p className="text-lg font-semibold">
                {format(new Date(vacancy.published_at), 'dd.MM.yy')}
              </p>
            </div>
          </div>

          {vacancy.key_skills.length > 0 && (
            <div>
              <h4 className="font-semibold mb-3 flex items-center gap-2">
                <Briefcase className="w-4 h-4" />
                {ru ? 'Ключевые навыки' : 'Key skills'}
              </h4>
              <div className="flex flex-wrap gap-2">
                {vacancy.key_skills.map((skill) => (
                  <Badge key={skill} variant="secondary" className="px-3 py-1">
                    {skill}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {/* Description */}
          <div className="prose prose-sm dark:prose-invert max-w-none">
            <h4 className="font-semibold mb-2">{ru ? 'Описание' : 'Description'}</h4>
            {loadingDetail ? (
              <div className="h-20 flex items-center justify-center">
                <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-primary" />
              </div>
            ) : (useEnglish && detail?.description_en) ? (
              <SafeHtml
                html={detail.description_en}
                className="text-muted-foreground chat-markdown"
              />
            ) : detail?.description ? (
              <SafeHtml
                html={detail.description}
                className="text-muted-foreground chat-markdown"
              />
            ) : (
              <p className="text-muted-foreground">
                {ru
                  ? `Мы ищем специалиста на позицию ${vacancy.title} в команду ${vacancy.company}.`
                  : `We are looking for a ${vacancy.title} to join ${vacancy.company}.`}
                {vacancy.key_skills.length > 0 && (ru
                  ? ` Идеальный кандидат должен иметь опыт работы с ${vacancy.key_skills.slice(0, 3).join(', ')}.`
                  : ` The ideal candidate should have experience with ${vacancy.key_skills.slice(0, 3).join(', ')}.`)}
              </p>
            )}
          </div>

          {/* Company info for employer vacancies */}
          {isEmployerVacancy && detail && (detail.company_description || detail.company_industry) && (
            <div className="border rounded-lg p-4 space-y-3">
              <h4 className="font-semibold flex items-center gap-2">
                <Building2 className="w-4 h-4" />
                {ru ? 'О компании' : 'About the company'}
              </h4>
              {detail.company_description && (
                <p className="text-sm text-muted-foreground">{detail.company_description}</p>
              )}
              <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
                {detail.company_industry && (
                  <span className="flex items-center gap-1">
                    <Factory className="w-3.5 h-3.5" />
                    {detail.company_industry}
                  </span>
                )}
                {detail.company_city && (
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    {detail.company_city}
                  </span>
                )}
                {detail.company_employee_count && (
                  <span className="flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" />
                    {detail.company_employee_count} {ru ? 'сотрудников' : 'employees'}
                  </span>
                )}
                {detail.company_website && (
                  <a
                    href={detail.company_website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 hover:text-foreground transition-colors"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    {ru ? 'Сайт компании' : 'Company website'}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="flex-col gap-2 sm:flex-row sm:gap-0">
          {isManualVacancy && hrContact ? (
            <Button asChild className="w-full sm:w-auto bg-purple-600 hover:bg-purple-700">
              <a href={formatHrContactUrl(hrContact)} target="_blank" rel="noopener noreferrer">
                <MessageCircle className="w-4 h-4 mr-2" />
                {ru ? 'Написать HR' : 'Contact HR'}
              </a>
            </Button>
          ) : isEmployerVacancy ? (
            <Button className="w-full sm:w-auto" onClick={handleApply} disabled={applying || applied}>
              <Send className="w-4 h-4 mr-2" />
              {applied
                ? (ru ? 'Отклик отправлен' : 'Application sent')
                : applying
                  ? (ru ? 'Отправка...' : 'Sending...')
                  : (ru ? 'Откликнуться' : 'Apply')}
            </Button>
          ) : (
            <Button className="w-full sm:w-auto" asChild>
              <a href={vacancy.url} target="_blank" rel="noopener noreferrer" onClick={handleExternalApply}>
                {ru ? 'Откликнуться' : 'Apply on HH'}
                <ExternalLink className="w-4 h-4 ml-2" />
              </a>
            </Button>
          )}
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1 sm:flex-initial" onClick={handleShare}>
              <Share2 className="w-4 h-4 mr-2" />
              {ru ? 'Поделиться' : 'Share'}
            </Button>
            <Button variant="outline" className="flex-1 sm:flex-initial" onClick={handleToggleFav}>
              <Heart className={cn("w-4 h-4 mr-2", isFav ? "fill-red-500 text-red-500" : "")} />
              {isFav ? (ru ? 'В избранном' : 'Saved') : (ru ? 'В избранное' : 'Save')}
            </Button>
            <Button variant="outline" className="flex-1 sm:flex-initial" onClick={onClose}>
              {ru ? 'Закрыть' : 'Close'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
