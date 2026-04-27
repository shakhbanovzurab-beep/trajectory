import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, CardContent } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { Badge } from '@/src/components/ui/badge'
import { Skeleton } from '@/src/components/ui/skeleton'
import { Switch } from '@/src/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/src/components/ui/tabs'
import { api, Vacancy } from '@/src/lib/api'
import { useAppStore } from '@/src/lib/store'
import {
  Heart, ExternalLink, Building2, MapPin, Briefcase,
  Bookmark, Trash2, Bell, BellOff, Search,
} from 'lucide-react'
import { cn } from '@/src/lib/utils'
import { toast } from 'sonner'
import VacancyDetailsModal from '@/src/components/vacancies/VacancyDetailsModal'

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

interface SavedSearchItem {
  id: number
  name: string
  filters: Record<string, string | number | boolean>
  notify: boolean
  currentCount: number
  newCount: number
  createdAt: string | null
}

const T = {
  ru: {
    title: 'Избранное',
    tabVacancies: 'Вакансии',
    tabSearches: 'Поиски',
    emptyVacancies: 'Нет избранных вакансий',
    emptyVacanciesHint: 'Нажмите на сердечко рядом с вакансией, чтобы сохранить её здесь',
    emptySearches: 'Нет сохранённых поисков',
    emptySearchesHint: 'Перейдите в раздел Вакансии, настройте фильтры и сохраните поиск',
    goToVacancies: 'К вакансиям',
    newVacancies: 'новых',
    total: 'всего',
    delete: 'Удалить',
    view: 'Смотреть',
    markSeen: 'Отметить просмотренным',
    deleted: 'Поиск удалён',
    updated: 'Обновлено',
    search: 'Поиск',
    direction: 'Направление',
    experience: 'Опыт',
    area: 'Город',
    salary: 'Зарплата',
    skill: 'Навык',
    removeFromFav: 'Убрать из избранного',
    openOnHH: 'Открыть на HH.ru',
  },
  en: {
    title: 'Favorites',
    tabVacancies: 'Vacancies',
    tabSearches: 'Searches',
    emptyVacancies: 'No favorites yet',
    emptyVacanciesHint: 'Click the heart icon on any vacancy to save it here',
    emptySearches: 'No saved searches yet',
    emptySearchesHint: 'Go to Vacancies, set up filters and save a search',
    goToVacancies: 'Go to Vacancies',
    newVacancies: 'new',
    total: 'total',
    delete: 'Delete',
    view: 'View',
    markSeen: 'Mark as seen',
    deleted: 'Search deleted',
    updated: 'Updated',
    search: 'Search',
    direction: 'Direction',
    experience: 'Experience',
    area: 'City',
    salary: 'Salary',
    skill: 'Skill',
    removeFromFav: 'Remove from favorites',
    openOnHH: 'Open on HH.ru',
  },
}

export default function Favorites() {
  const { language, favoriteIds, removeFavoriteId } = useAppStore()
  const t = T[language]
  const ru = language === 'ru'
  const EXP_MAP = ru ? EXP_MAP_RU : EXP_MAP_EN
  const navigate = useNavigate()

  const [data, setData] = useState({ vacancies: [] as Vacancy[], loadingVac: true, searches: [] as SavedSearchItem[], loadingSearch: true })
  const [selected, setSelected] = useState<Vacancy | null>(null)

  const { vacancies, loadingVac, searches, loadingSearch } = data

  useEffect(() => {
    Promise.all([
      api.getFavorites().catch(() => null),
      api.getSavedSearches().catch(() => null),
    ]).then(([v, s]) => {
      setData(d => ({ ...d, vacancies: v ?? d.vacancies, loadingVac: false, searches: s ?? d.searches, loadingSearch: false }))
    })
  }, [])

  const handleRemoveFav = (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    removeFavoriteId(id)
    api.removeFavorite(id)
    setData(d => ({ ...d, vacancies: d.vacancies.filter(v => v.id !== id) }))
  }

  const handleDeleteSearch = async (id: number) => {
    await api.deleteSavedSearch(id)
    setData(d => ({ ...d, searches: d.searches.filter(s => s.id !== id) }))
    toast.success(t.deleted)
  }

  const handleToggleNotify = async (id: number, notify: boolean) => {
    await api.updateSavedSearch(id, { notify })
    setData(d => ({ ...d, searches: d.searches.map(s => s.id === id ? { ...s, notify } : s) }))
  }

  const handleMarkSeen = async (id: number) => {
    await api.markSavedSearchSeen(id)
    setData(d => ({ ...d, searches: d.searches.map(s => s.id === id ? { ...s, newCount: 0 } : s) }))
    toast.success(t.updated)
  }

  const handleViewSearch = (filters: Record<string, string | number | boolean>) => {
    const params = new URLSearchParams()
    for (const [k, v] of Object.entries(filters)) {
      if (v !== null && v !== undefined && v !== '') params.set(k, String(v))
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

  const newSearchCount = searches.reduce((sum, s) => sum + s.newCount, 0)

  return (
    <div className="p-6 space-y-6">
      <h1 className="text-3xl font-bold">{t.title}</h1>

      <Tabs defaultValue="vacancies">
        <TabsList>
          <TabsTrigger value="vacancies" className="gap-1.5">
            <Heart className="w-4 h-4" />
            {t.tabVacancies}
            {vacancies.length > 0 && (
              <Badge variant="secondary" className="ml-1 text-xs px-1.5 py-0">{vacancies.length}</Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="searches" className="gap-1.5">
            <Bookmark className="w-4 h-4" />
            {t.tabSearches}
            {newSearchCount > 0 && (
              <Badge variant="default" className="ml-1 text-xs px-1.5 py-0">+{newSearchCount}</Badge>
            )}
          </TabsTrigger>
        </TabsList>

        {/* Tab: Vacancies */}
        <TabsContent value="vacancies" className="mt-4">
          {loadingVac ? (
            <div className="space-y-4">
              {['s1', 's2', 's3'].map(k => <Skeleton key={k} className="h-32" />)}
            </div>
          ) : vacancies.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-16 text-center">
                <Heart className="w-12 h-12 text-muted-foreground mb-4" />
                <h3 className="text-lg font-semibold mb-2">{t.emptyVacancies}</h3>
                <p className="text-muted-foreground max-w-md">{t.emptyVacanciesHint}</p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4">
              {vacancies.map(v => (
                <Card
                  key={v.id}
                  className="cursor-pointer hover:shadow-md transition-shadow"
                  onClick={() => setSelected(v)}
                >
                  <CardContent className="p-5">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-semibold text-lg">{v.title}</h3>
                          <Badge variant="secondary" className="text-xs">{v.direction}</Badge>
                          <Badge variant="outline" className="text-xs">
                            {EXP_MAP[v.experience] || v.experience}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-4 text-sm text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Building2 className="w-3.5 h-3.5" />
                            {v.company}
                          </span>
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5" />
                            {v.area}
                          </span>
                          {(v.salary_from || v.salary_to) && (
                            <span className="font-medium text-foreground">
                              {v.salary_from ? `${ru ? 'от' : 'from'} ${v.salary_from.toLocaleString()}` : ''}
                              {v.salary_from && v.salary_to ? ' ' : ''}
                              {v.salary_to ? `${ru ? 'до' : 'to'} ${v.salary_to.toLocaleString()}` : ''} ₽
                            </span>
                          )}
                        </div>
                        {v.key_skills.length > 0 && (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <Briefcase className="w-3.5 h-3.5 text-muted-foreground" />
                            {v.key_skills.slice(0, 5).map(s => (
                              <Badge key={s} variant="secondary" className="text-xs px-2 py-0">{s}</Badge>
                            ))}
                            {v.key_skills.length > 5 && (
                              <span className="text-xs text-muted-foreground">+{v.key_skills.length - 5}</span>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button variant="ghost" size="icon" onClick={(e) => handleRemoveFav(e, v.id)} title={t.removeFromFav}>
                          <Heart className="w-5 h-5 fill-red-500 text-red-500" />
                        </Button>
                        <Button variant="ghost" size="icon" asChild onClick={(e) => e.stopPropagation()}>
                          <a href={v.url} target="_blank" rel="noopener noreferrer" title={t.openOnHH}>
                            <ExternalLink className="w-5 h-5" />
                          </a>
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Tab: Saved Searches */}
        <TabsContent value="searches" className="mt-4">
          {loadingSearch ? (
            <div className="space-y-4">
              <Skeleton className="h-32" />
              <Skeleton className="h-32" />
            </div>
          ) : searches.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-16 text-center">
                <Bookmark className="w-12 h-12 text-muted-foreground mb-4" />
                <h3 className="text-lg font-semibold mb-2">{t.emptySearches}</h3>
                <p className="text-muted-foreground max-w-md mb-4">{t.emptySearchesHint}</p>
                <Button onClick={() => navigate('/vacancies')}>
                  <Search className="w-4 h-4 mr-2" />
                  {t.goToVacancies}
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {searches.map((s) => (
                <Card key={s.id} className={s.newCount > 0 ? 'border-primary' : ''}>
                  <CardContent className="p-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-2">
                        <h3 className="font-semibold truncate">{s.name}</h3>
                        {s.newCount > 0 && (
                          <Badge variant="default" className="shrink-0">+{s.newCount} {t.newVacancies}</Badge>
                        )}
                        <span className="text-sm text-muted-foreground">{s.currentCount} {t.total}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 mb-3">
                        {renderFilterBadges(s.filters).map(({ label, value }) => (
                          <Badge key={label} variant="outline" className="text-xs">{label}: {value}</Badge>
                        ))}
                      </div>
                      <div className="flex items-center gap-3 flex-wrap">
                        <Button size="sm" variant="default" onClick={() => handleViewSearch(s.filters)}>
                          <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
                          {t.view}
                        </Button>
                        {s.newCount > 0 && (
                          <Button size="sm" variant="outline" onClick={() => handleMarkSeen(s.id)}>
                            {t.markSeen}
                          </Button>
                        )}
                        <div className="flex items-center gap-2 ml-auto">
                          {s.notify ? (
                            <Bell className="w-4 h-4 text-primary" />
                          ) : (
                            <BellOff className="w-4 h-4 text-muted-foreground" />
                          )}
                          <Switch checked={s.notify} onCheckedChange={(v) => handleToggleNotify(s.id, v)} />
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive hover:text-destructive"
                          onClick={() => handleDeleteSearch(s.id)}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <VacancyDetailsModal vacancy={selected} onClose={() => setSelected(null)} />
    </div>
  )
}
