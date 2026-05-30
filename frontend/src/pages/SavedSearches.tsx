import { useEffect, useState } from 'react'
import { useAppStore } from '@/src/lib/store'
import { api } from '@/src/lib/api'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { Skeleton } from '@/src/components/ui/skeleton'
import { Badge } from '@/src/components/ui/badge'
import { Switch } from '@/src/components/ui/switch'
import { Bookmark, Trash2, Bell, BellOff, ExternalLink, Plus, Search } from 'lucide-react'
import { toast } from 'sonner'
import { useNavigate } from 'react-router-dom'

const T = {
  ru: {
    title: 'Сохранённые поиски',
    subtitle: 'Отслеживайте новые вакансии по вашим критериям',
    empty: 'У вас пока нет сохранённых поисков',
    emptyHint: 'Перейдите в раздел Вакансии, настройте фильтры и сохраните поиск',
    goToVacancies: 'К вакансиям',
    newVacancies: 'новых',
    total: 'всего',
    notify: 'Уведомления',
    delete: 'Удалить',
    view: 'Смотреть',
    markSeen: 'Отметить просмотренным',
    deleted: 'Поиск удалён',
    updated: 'Обновлено',
    filters: 'Фильтры',
    search: 'Поиск',
    direction: 'Направление',
    experience: 'Опыт',
    area: 'Город',
    salary: 'Зарплата',
    skill: 'Навык',
  },
  en: {
    title: 'Saved Searches',
    subtitle: 'Track new vacancies matching your criteria',
    empty: 'You have no saved searches yet',
    emptyHint: 'Go to Vacancies, set up filters and save a search',
    goToVacancies: 'Go to Vacancies',
    newVacancies: 'new',
    total: 'total',
    notify: 'Notifications',
    delete: 'Delete',
    view: 'View',
    markSeen: 'Mark as seen',
    deleted: 'Search deleted',
    updated: 'Updated',
    filters: 'Filters',
    search: 'Search',
    direction: 'Direction',
    experience: 'Experience',
    area: 'City',
    salary: 'Salary',
    skill: 'Skill',
  },
}

interface SavedSearchItem {
  id: number
  name: string
  filters: Record<string, string | number | boolean>
  notify: boolean
  currentCount: number
  newCount: number
  createdAt: string | null
}

export default function SavedSearches() {
  const { language } = useAppStore()
  const t = T[language]
  const navigate = useNavigate()
  const [searches, setSearches] = useState<SavedSearchItem[]>([])
  const [loading, setLoading] = useState(true)

  const load = () => {
    api.getSavedSearches()
      .then(setSearches)
      .catch(console.error)
      .finally(() => setLoading(false))
  }

  // react-doctor-disable-next-line react-doctor/no-initialize-state -- async server data, not derivable at init
  useEffect(() => { load() }, [])

  const handleDelete = async (id: number) => {
    await api.deleteSavedSearch(id)
    setSearches(prev => prev.filter(s => s.id !== id))
    toast.success(t.deleted)
  }

  const handleToggleNotify = async (id: number, notify: boolean) => {
    await api.updateSavedSearch(id, { notify })
    setSearches(prev => prev.map(s => s.id === id ? { ...s, notify } : s))
  }

  const handleMarkSeen = async (id: number) => {
    await api.markSavedSearchSeen(id)
    setSearches(prev => prev.map(s => s.id === id ? { ...s, newCount: 0 } : s))
    toast.success(t.updated)
  }

  const handleView = (filters: Record<string, string | number | boolean>) => {
    const params = new URLSearchParams()
    for (const [k, v] of Object.entries(filters)) {
      if (v !== null && v !== undefined && v !== '') {
        params.set(k, String(v))
      }
    }
    navigate(`/vacancies?${params.toString()}`)
  }

  const renderFilterBadges = (filters: Record<string, string | number | boolean>) => {
    const items: { label: string; value: string }[] = []
    if (filters.search) items.push({ label: t.search, value: String(filters.search) })
    if (filters.direction) items.push({ label: t.direction, value: String(filters.direction) })
    if (filters.experience) items.push({ label: t.experience, value: String(filters.experience) })
    if (filters.area) items.push({ label: t.area, value: String(filters.area) })
    if (filters.salary_from || filters.salary_to) {
      const parts = []
      if (filters.salary_from) parts.push(`${Number(filters.salary_from).toLocaleString()}`)
      if (filters.salary_to) parts.push(`${Number(filters.salary_to).toLocaleString()}`)
      items.push({ label: t.salary, value: parts.join(' - ') + ' ₽' })
    }
    if (filters.skill) items.push({ label: t.skill, value: String(filters.skill) })
    return items
  }

  if (loading) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
      </div>
    )
  }

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{t.title}</h1>
        <p className="text-muted-foreground">{t.subtitle}</p>
      </div>

      {searches.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-muted-foreground">
            <Bookmark className="size-12 mx-auto mb-4 opacity-50" />
            <p className="text-lg mb-2">{t.empty}</p>
            <p className="text-sm mb-4">{t.emptyHint}</p>
            <Button onClick={() => navigate('/vacancies')}>
              <Search className="size-4 mr-2" />
              {t.goToVacancies}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {searches.map((s) => (
            <Card key={s.id} className={s.newCount > 0 ? 'border-primary' : ''}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-2">
                      <h3 className="font-semibold truncate">{s.name}</h3>
                      {s.newCount > 0 && (
                        <Badge variant="default" className="shrink-0">
                          +{s.newCount} {t.newVacancies}
                        </Badge>
                      )}
                      <span className="text-sm text-muted-foreground">
                        {s.currentCount} {t.total}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 mb-3">
                      {renderFilterBadges(s.filters).map(({ label, value }) => (
                        <Badge key={label} variant="outline" className="text-xs">
                          {label}: {value}
                        </Badge>
                      ))}
                    </div>

                    <div className="flex items-center gap-3 flex-wrap">
                      <Button size="sm" variant="default" onClick={() => handleView(s.filters)}>
                        <ExternalLink className="size-3.5 mr-1.5" />
                        {t.view}
                      </Button>
                      {s.newCount > 0 && (
                        <Button size="sm" variant="outline" onClick={() => handleMarkSeen(s.id)}>
                          {t.markSeen}
                        </Button>
                      )}
                      <div className="flex items-center gap-2 ml-auto">
                        {s.notify ? (
                          <Bell className="size-4 text-primary" />
                        ) : (
                          <BellOff className="size-4 text-muted-foreground" />
                        )}
                        <Switch
                          checked={s.notify}
                          onCheckedChange={(v) => handleToggleNotify(s.id, v)}
                        />
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        onClick={() => handleDelete(s.id)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
