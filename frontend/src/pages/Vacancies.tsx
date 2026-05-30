import { useState, useEffect, useEffectEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api, Vacancy } from '@/src/lib/api'
import VacancyTable from '@/src/components/vacancies/VacancyTable'
import VacancyDetailsModal from '@/src/components/vacancies/VacancyDetailsModal'
import { Input } from '@/src/components/ui/input'
import { Button } from '@/src/components/ui/button'
import { Badge } from '@/src/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/src/components/ui/select'
import { Search, Download, Filter, X, SlidersHorizontal, ArrowUpDown, Bookmark, ClipboardList } from 'lucide-react'
import { Skeleton } from '@/src/components/ui/skeleton'
import { cn } from '@/src/lib/utils'
import { useAppStore } from '@/src/lib/store'
import { useSeoMeta } from '@/src/hooks/useSeoMeta'
import { toast } from 'sonner'

const LIMIT = 100

function getExpLabels(ru: boolean): Record<string, string> {
  return {
    noExperience: ru ? 'Без опыта' : 'No experience',
    between1And3: ru ? '1-3 года' : '1–3 years',
    between3And6: ru ? '3-6 лет' : '3–6 years',
    moreThan6: ru ? 'Более 6 лет' : '6+ years',
  }
}

function getSalaryPresets(ru: boolean) {
  return [
    { label: ru ? 'Любая' : 'Any', from: undefined as number | undefined, to: undefined as number | undefined },
    { label: ru ? 'до 100 000 ₽' : 'up to 100 000 ₽', from: undefined as number | undefined, to: 100000 },
    { label: '100 000 — 200 000 ₽', from: 100000, to: 200000 },
    { label: '200 000 — 350 000 ₽', from: 200000, to: 350000 },
    { label: '350 000 — 500 000 ₽', from: 350000, to: 500000 },
    { label: ru ? 'от 500 000 ₽' : 'from 500 000 ₽', from: 500000, to: undefined as number | undefined },
  ]
}

const STATUS_COLORS: Record<string, string> = {
  applied: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  pending: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  accepted: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  declined: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
}

export default function Vacancies() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { language } = useAppStore()
  const ru = language === 'ru'
  const { data: marketStats } = useQuery({
    queryKey: ['landing-stats'],
    queryFn: () => api.getStats(),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  })
  const vacCount = marketStats?.totalVacancies
    ? `${marketStats.totalVacancies.toLocaleString('ru')}+`
    : '500+'
  useSeoMeta({
    title: ru ? `Стажировки и вакансии в строительстве — ${vacCount} позиций | Траектория` : `Construction Internships & Jobs — ${vacCount} Positions | Trajectory`,
    description: ru
      ? `Стажировки и вакансии для студентов: проектировщик ПГС, BIM-моделлер, помощник архитектора, сметчик, инженер ПТО, геодезист, помощник прораба. ${vacCount} позиций со всей России. Фильтры по зарплате, опыту, городу.`
      : `Construction internships and entry-level jobs for students: civil engineering, BIM, architecture, estimation, technical office, geodesy. ${vacCount} positions across Russia.`,
  })

  const EXP_LABELS = getExpLabels(ru)
  const SALARY_PRESETS = getSalaryPresets(ru)

  const t = {
    allVacancies: ru ? 'Все вакансии' : 'All Vacancies',
    activePositions: ru ? 'активных позиций' : 'active positions',
    loading: ru ? 'Загрузка...' : 'Loading...',
    saveSearch: ru ? 'Сохранить поиск' : 'Save Search',
    exportCsv: ru ? 'Экспорт CSV' : 'Export CSV',
    searchPlaceholder: ru ? 'Поиск по названию, компании, навыку...' : 'Search by title, company, skill...',
    filters: ru ? 'Фильтры' : 'Filters',
    reset: ru ? 'Сбросить' : 'Reset',
    direction: ru ? 'Направление' : 'Direction',
    allDirections: ru ? 'Все направления' : 'All directions',
    experienceWork: ru ? 'Опыт работы' : 'Work experience',
    anyExperience: ru ? 'Любой опыт' : 'Any experience',
    city: ru ? 'Город' : 'City',
    allCities: ru ? 'Все города' : 'All cities',
    salary: ru ? 'Зарплата' : 'Salary',
    skill: ru ? 'Навык' : 'Skill',
    allSkills: ru ? 'Все навыки' : 'All skills',
    sort: ru ? 'Сортировка' : 'Sort',
    sortDateNew: ru ? 'По дате (новые)' : 'By date (newest)',
    sortDateOld: ru ? 'По дате (старые)' : 'By date (oldest)',
    sortSalaryDesc: ru ? 'Зарплата (убыв.)' : 'Salary (desc)',
    sortSalaryAsc: ru ? 'Зарплата (возр.)' : 'Salary (asc)',
    sortExpDesc: ru ? 'Опыт (убыв.)' : 'Experience (desc)',
    sortExpAsc: ru ? 'Опыт (возр.)' : 'Experience (asc)',
    onlyWithSalary: ru ? 'Только с зарплатой' : 'With salary only',
    withSalary: ru ? 'С зарплатой' : 'With salary',
    directEmployer: ru ? 'Прямой работодатель' : 'Direct employer',
    searchSaved: ru ? 'Поиск сохранён!' : 'Search saved!',
    tabVacancies: ru ? 'Вакансии' : 'Vacancies',
    tabTracker: ru ? 'Отклики' : 'Applications',
    trackerEmpty: ru ? 'Пока нет откликов. Начните откликаться на вакансии!' : 'No applications yet. Start applying!',
    trackerApplied: ru ? 'Отправлен' : 'Applied',
    trackerPending: ru ? 'На рассмотрении' : 'Pending',
    trackerAccepted: ru ? 'Принят' : 'Accepted',
    trackerDeclined: ru ? 'Отклонён' : 'Declined',
    trackerExternal: ru ? 'Внешний' : 'External',
    trackerInternal: ru ? 'Внутренний' : 'Internal',
    trackerTotal: ru ? 'Всего откликов' : 'Total applications',
  }

  interface TrackerItem {
    vacancy_id: string; title: string; company: string; direction: string
    url: string | null; status: string; source: string; applied_at: string
  }

  const [tab, setTab] = useState<'vacancies' | 'tracker'>('vacancies')
  const [trackerItems, setTrackerItems] = useState<TrackerItem[]>([])
  const [trackerLoading, setTrackerLoading] = useState(false)

  const loadTracker = () => {
    setTrackerLoading(true)
    api.getApplicationTracker()
      .then(setTrackerItems)
      .catch(console.error)
      .finally(() => setTrackerLoading(false))
  }

  // react-doctor-disable-next-line react-doctor/no-chain-state-updates react-doctor/no-event-handler -- intentional effect (data load / livekit / auth / media / mount-only)
  useEffect(() => { if (tab === 'tracker') loadTracker() }, [tab])

  const initialSearch = searchParams.get('q') || searchParams.get('search') || ''
  const [st, setSt] = useState({
    search: initialSearch, debouncedSearch: initialSearch, page: 1,
    selectedVacancy: null as Vacancy | null, filtersOpen: false, savingSearch: false,
    direction: searchParams.get('direction') || '', experience: searchParams.get('experience') || '',
    area: searchParams.get('area') || '', salaryPreset: 0,
    skill: searchParams.get('skill') || '', hasSalary: searchParams.get('has_salary') === 'true',
    directEmployer: searchParams.get('source') === 'employer',
    sortBy: 'date',
  })
  const { search, debouncedSearch, page, selectedVacancy, filtersOpen, savingSearch, direction, experience, area, salaryPreset, skill, hasSalary, directEmployer, sortBy } = st
  const setSearch = (v: string) => setSt(s => ({ ...s, search: v }))
  const setPage = (v: number) => setSt(s => ({ ...s, page: v }))
  const setSelectedVacancy = (v: Vacancy | null) => setSt(s => ({ ...s, selectedVacancy: v }))
  const setFiltersOpen = (v: boolean) => setSt(s => ({ ...s, filtersOpen: v }))
  const setSavingSearch = (v: boolean) => setSt(s => ({ ...s, savingSearch: v }))
  const setDirection = (v: string) => setSt(s => ({ ...s, direction: v }))
  const setExperience = (v: string) => setSt(s => ({ ...s, experience: v }))
  const setArea = (v: string) => setSt(s => ({ ...s, area: v }))
  const setSalaryPreset = (v: number) => setSt(s => ({ ...s, salaryPreset: v }))
  const setSkill = (v: string) => setSt(s => ({ ...s, skill: v }))
  const setHasSalary = (v: boolean) => setSt(s => ({ ...s, hasSalary: v }))
  const setDirectEmployer = (v: boolean) => setSt(s => ({ ...s, directEmployer: v }))
  const setSortBy = (v: string) => setSt(s => ({ ...s, sortBy: v }))

  // Sync from URL ?q= param (e.g. navigated from global search)
  const applyUrlQuery = useEffectEvent((q: string) => {
    if (q && q !== search) {
      setSt(s => ({ ...s, search: q, debouncedSearch: q, page: 1 }))
    }
  })
  useEffect(() => {
    // react-doctor-disable-next-line react-doctor/no-derived-state -- async/derived server data or DOM measurement, not statically initialisable
    applyUrlQuery(searchParams.get('q') || '')
  }, [searchParams])

  // Debounce search
  // react-doctor-disable-next-line react-doctor/no-cascading-set-state
  useEffect(() => {
    const timer = setTimeout(() => {
      setSt(s => ({ ...s, debouncedSearch: search, page: 1 }))
      setSearchParams(search ? { q: search } : {}, { replace: true })
    }, 400)
    return () => clearTimeout(timer)
  }, [search, setSearchParams])

  // Load filter options
  const { data: filterOptions } = useQuery({
    queryKey: ['vacancy-filters'],
    queryFn: () => api.getVacancyFilters(),
    staleTime: 5 * 60 * 1000,
  })

  const salaryRange = SALARY_PRESETS[salaryPreset]

  const { data, isLoading } = useQuery({
    queryKey: ['vacancies', page, debouncedSearch, direction, experience, area, salaryPreset, skill, hasSalary, directEmployer, sortBy],
    queryFn: () => api.getVacancies({
      page,
      search: debouncedSearch,
      limit: LIMIT,
      direction: direction || undefined,
      experience: experience || undefined,
      area: area || undefined,
      salary_from: salaryRange.from,
      salary_to: salaryRange.to,
      skill: skill || undefined,
      has_salary: hasSalary || undefined,
      source: directEmployer ? 'employer' : undefined,
      sort_by: sortBy,
    }),
    staleTime: 2 * 60 * 1000,
    placeholderData: (prev) => prev,
  })

  const activeFilterCount = [direction, experience, area, skill].filter(Boolean).length
    + (salaryPreset > 0 ? 1 : 0)
    + (hasSalary ? 1 : 0)
    + (directEmployer ? 1 : 0)

  const clearFilters = () => {
    setDirection('')
    setExperience('')
    setArea('')
    setSalaryPreset(0)
    setSkill('')
    setHasSalary(false)
    setDirectEmployer(false)
    setSortBy('date')
    setPage(1)
  }

  const handleExport = () => {
    if (!data) return
    const csv = [
      ['Title', 'Company', 'Salary From', 'Salary To', 'Experience', 'Area', 'Direction', 'URL'],
      ...data.data.map(v => [
        `"${v.title}"`, `"${v.company}"`, v.salary_from ?? '', v.salary_to ?? '',
        v.experience, `"${v.area}"`, `"${v.direction}"`, v.url
      ])
    ].map(e => e.join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'vacancies.csv'
    a.click()
  }

  const getCurrentFilters = () => {
    const f: Record<string, unknown> = {}
    if (debouncedSearch) f.search = debouncedSearch
    if (direction) f.direction = direction
    if (experience) f.experience = experience
    if (area) f.area = area
    if (salaryRange.from) f.salary_from = salaryRange.from
    if (salaryRange.to) f.salary_to = salaryRange.to
    if (skill) f.skill = skill
    if (hasSalary) f.has_salary = true
    if (directEmployer) f.source = 'employer'
    return f
  }

  const handleSaveSearch = async () => {
    const filters = getCurrentFilters()
    const parts: string[] = []
    if (filters.search) parts.push(String(filters.search))
    if (filters.direction) parts.push(String(filters.direction))
    if (filters.experience) parts.push(EXP_LABELS[String(filters.experience)] || String(filters.experience))
    if (filters.area) parts.push(String(filters.area))
    if (filters.skill) parts.push(String(filters.skill))
    const name = parts.length > 0 ? parts.join(' · ') : t.allVacancies

    setSavingSearch(true)
    try {
      await api.createSavedSearch(name, filters, false)
      toast.success(t.searchSaved)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : String(err))
    } finally {
      setSavingSearch(false)
    }
  }

  const statusLabel = (status: string) => {
    const map: Record<string, string> = {
      applied: t.trackerApplied, pending: t.trackerPending,
      accepted: t.trackerAccepted, declined: t.trackerDeclined,
    }
    return map[status] || status
  }

  return (
    <div className="space-y-6">
      {/* Tabs */}
      <div className="flex items-center gap-1 border-b">
        <button type="button"
          onClick={() => setTab('vacancies')}
          className={cn(
            "px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px",
            tab === 'vacancies' ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <Search className="size-4 inline mr-2" />
          {t.tabVacancies}
        </button>
        <button type="button"
          onClick={() => setTab('tracker')}
          className={cn(
            "px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px",
            tab === 'tracker' ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <ClipboardList className="size-4 inline mr-2" />
          {t.tabTracker}
          {trackerItems.length > 0 && (
            <Badge variant="secondary" className="ml-2 text-[10px] px-1.5">{trackerItems.length}</Badge>
          )}
        </button>
      </div>

      {tab === 'vacancies' && <>
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{t.allVacancies}</h1>
          <p className="text-muted-foreground">
            {data ? `${data.total.toLocaleString()} ${t.activePositions}` : t.loading}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={handleSaveSearch} disabled={savingSearch}>
            <Bookmark className="size-4 mr-2" />
            {t.saveSearch}
          </Button>
          <Button variant="outline" onClick={handleExport} disabled={!data?.data.length}>
            <Download className="size-4 mr-2" />
            {t.exportCsv}
          </Button>
        </div>
      </div>

      {/* Search + filter toggle */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input
            placeholder={t.searchPlaceholder}
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Button
          variant={filtersOpen ? 'default' : 'outline'}
          onClick={() => setFiltersOpen(!filtersOpen)}
          className="relative"
        >
          <SlidersHorizontal className="size-4 mr-2" />
          {t.filters}
          {activeFilterCount > 0 && (
            <span className="ml-2 size-5 bg-primary-foreground text-primary text-xs font-bold rounded-full flex items-center justify-center">
              {activeFilterCount}
            </span>
          )}
        </Button>
        {activeFilterCount > 0 && (
          <Button variant="ghost" size="sm" onClick={clearFilters} className="text-muted-foreground">
            <X className="size-4 mr-1" />
            {t.reset}
          </Button>
        )}
      </div>

      {/* Filter panel */}
      {filtersOpen && (
        <div className="bg-card border rounded-lg p-4 space-y-4 animate-in slide-in-from-top-2 duration-200">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {/* Direction */}
            <div className="space-y-1.5">
              <label htmlFor="filter-direction" className="text-sm font-medium text-muted-foreground">{t.direction}</label>
              <Select value={direction} onValueChange={(v) => { setDirection(v === '__all__' ? '' : v); setPage(1) }}>
                <SelectTrigger>
                  <SelectValue placeholder={t.allDirections} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">{t.allDirections}</SelectItem>
                  {filterOptions?.directions.flatMap(d => d.value ? [(
                    <SelectItem key={d.value} value={d.value}>
                      {d.value} ({d.count})
                    </SelectItem>
                  )] : [])}
                </SelectContent>
              </Select>
            </div>

            {/* Experience */}
            <div className="space-y-1.5">
              <label htmlFor="filter-experience" className="text-sm font-medium text-muted-foreground">{t.experienceWork}</label>
              <Select value={experience} onValueChange={(v) => { setExperience(v === '__all__' ? '' : v); setPage(1) }}>
                <SelectTrigger>
                  <SelectValue placeholder={t.anyExperience} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">{t.anyExperience}</SelectItem>
                  {filterOptions?.experiences.flatMap(e => e.value ? [(
                    <SelectItem key={e.value} value={e.value}>
                      {EXP_LABELS[e.value] || e.value} ({e.count})
                    </SelectItem>
                  )] : [])}
                </SelectContent>
              </Select>
            </div>

            {/* Area/City */}
            <div className="space-y-1.5">
              <label htmlFor="filter-area" className="text-sm font-medium text-muted-foreground">{t.city}</label>
              <Select value={area} onValueChange={(v) => { setArea(v === '__all__' ? '' : v); setPage(1) }}>
                <SelectTrigger>
                  <SelectValue placeholder={t.allCities} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">{t.allCities}</SelectItem>
                  {filterOptions?.areas.flatMap(a => a.value ? [(
                    <SelectItem key={a.value} value={a.value}>
                      {a.value} ({a.count})
                    </SelectItem>
                  )] : [])}
                </SelectContent>
              </Select>
            </div>

            {/* Salary range */}
            <div className="space-y-1.5">
              <label htmlFor="filter-salary" className="text-sm font-medium text-muted-foreground">{t.salary}</label>
              <Select value={String(salaryPreset)} onValueChange={(v) => { setSalaryPreset(Number(v)); setPage(1) }}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SALARY_PRESETS.map((p, i) => (
                    <SelectItem key={p.label} value={String(i)}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Skill */}
            <div className="space-y-1.5">
              <label htmlFor="filter-skill" className="text-sm font-medium text-muted-foreground">{t.skill}</label>
              <Select value={skill} onValueChange={(v) => { setSkill(v === '__all__' ? '' : v); setPage(1) }}>
                <SelectTrigger>
                  <SelectValue placeholder={t.allSkills} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">{t.allSkills}</SelectItem>
                  {filterOptions?.skills.flatMap(s => s.value ? [(
                    <SelectItem key={s.value} value={s.value}>
                      {s.value} ({s.count})
                    </SelectItem>
                  )] : [])}
                </SelectContent>
              </Select>
            </div>

            {/* Sort */}
            <div className="space-y-1.5">
              <label htmlFor="filter-sort" className="text-sm font-medium text-muted-foreground">{t.sort}</label>
              <Select value={sortBy} onValueChange={(v) => { setSortBy(v); setPage(1) }}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="date">{t.sortDateNew}</SelectItem>
                  <SelectItem value="date_asc">{t.sortDateOld}</SelectItem>
                  <SelectItem value="salary_desc">{t.sortSalaryDesc}</SelectItem>
                  <SelectItem value="salary_asc">{t.sortSalaryAsc}</SelectItem>
                  <SelectItem value="experience_desc">{t.sortExpDesc}</SelectItem>
                  <SelectItem value="experience_asc">{t.sortExpAsc}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Has salary toggle */}
            <div className="gap-y-1.5 flex flex-col justify-end">
              <button type="button"
                onClick={() => { setHasSalary(!hasSalary); setPage(1) }}
                className={cn(
                  "h-9 px-4 rounded-md border text-sm font-medium transition-colors",
                  hasSalary
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-background hover:bg-accent border-input"
                )}
              >
                {t.onlyWithSalary}
              </button>
            </div>

            {/* Direct employer toggle */}
            <div className="gap-y-1.5 flex flex-col justify-end">
              <button type="button"
                onClick={() => { setDirectEmployer(!directEmployer); setPage(1) }}
                className={cn(
                  "h-9 px-4 rounded-md border text-sm font-medium transition-colors",
                  directEmployer
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-background hover:bg-accent border-input"
                )}
              >
                {t.directEmployer}
              </button>
            </div>
          </div>

          {/* Active filters badges */}
          {activeFilterCount > 0 && (
            <div className="flex flex-wrap gap-2 pt-2 border-t">
              {direction && (
                <Badge variant="secondary" className="gap-1 pr-1">
                  {direction}
                  <button type="button" onClick={() => setDirection('')} className="ml-1 hover:text-destructive"><X className="size-3" /></button>
                </Badge>
              )}
              {experience && (
                <Badge variant="secondary" className="gap-1 pr-1">
                  {EXP_LABELS[experience] || experience}
                  <button type="button" onClick={() => setExperience('')} className="ml-1 hover:text-destructive"><X className="size-3" /></button>
                </Badge>
              )}
              {area && (
                <Badge variant="secondary" className="gap-1 pr-1">
                  {area}
                  <button type="button" onClick={() => setArea('')} className="ml-1 hover:text-destructive"><X className="size-3" /></button>
                </Badge>
              )}
              {salaryPreset > 0 && (
                <Badge variant="secondary" className="gap-1 pr-1">
                  {SALARY_PRESETS[salaryPreset].label}
                  <button type="button" onClick={() => setSalaryPreset(0)} className="ml-1 hover:text-destructive"><X className="size-3" /></button>
                </Badge>
              )}
              {skill && (
                <Badge variant="secondary" className="gap-1 pr-1">
                  {skill}
                  <button type="button" onClick={() => setSkill('')} className="ml-1 hover:text-destructive"><X className="size-3" /></button>
                </Badge>
              )}
              {hasSalary && (
                <Badge variant="secondary" className="gap-1 pr-1">
                  {t.withSalary}
                  <button type="button" onClick={() => setHasSalary(false)} className="ml-1 hover:text-destructive"><X className="size-3" /></button>
                </Badge>
              )}
              {directEmployer && (
                <Badge variant="secondary" className="gap-1 pr-1">
                  {t.directEmployer}
                  <button type="button" onClick={() => setDirectEmployer(false)} className="ml-1 hover:text-destructive"><X className="size-3" /></button>
                </Badge>
              )}
            </div>
          )}
        </div>
      )}

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 10 }, (_, k) => <Skeleton key={`sk-${k}`} className="h-12 w-full" />)}
        </div>
      ) : (
        <VacancyTable
          data={data?.data || []}
          total={data?.total || 0}
          page={page}
          limit={LIMIT}
          setPage={setPage}
          onRowClick={setSelectedVacancy}
          sortBy={sortBy}
          onSort={(v) => { setSortBy(v); setPage(1) }}
        />
      )}

      <VacancyDetailsModal
        vacancy={selectedVacancy}
        onClose={() => setSelectedVacancy(null)}
        onApplyTracked={() => { if (tab === 'tracker') loadTracker() }}
      />
      </>}

      {/* Tracker tab */}
      {tab === 'tracker' && (
        trackerLoading ? (
          <div className="space-y-3">
            {['sk-t1', 'sk-t2', 'sk-t3'].map(k => <Skeleton key={k} className="h-20" />)}
          </div>
        ) : trackerItems.length === 0 ? (
          <div className="py-16 text-center text-muted-foreground">
            <ClipboardList className="size-12 mx-auto mb-4 opacity-50" />
            <p className="text-lg">{t.trackerEmpty}</p>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground flex items-center gap-2">
              <ClipboardList className="size-4" />
              {t.trackerTotal}: {trackerItems.length}
            </p>
            {trackerItems.map((item) => (
              <div key={`${item.vacancy_id}-${item.source}-${item.applied_at}`} className="flex items-start justify-between gap-4 p-4 rounded-lg border bg-card">
                <div className="flex-1 min-w-0">
                  <h3 className="font-semibold truncate">{item.title}</h3>
                  <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground mt-1">
                    <span>{item.company}</span>
                    {item.direction && <Badge variant="outline" className="text-xs">{item.direction}</Badge>}
                    {item.applied_at && <span>{new Date(item.applied_at).toLocaleDateString()}</span>}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <span className={`text-xs font-medium px-2 py-1 rounded-full ${STATUS_COLORS[item.status] || 'bg-muted text-muted-foreground'}`}>
                    {statusLabel(item.status)}
                  </span>
                  <Badge variant="secondary" className="text-[10px]">
                    {item.source === 'external' ? t.trackerExternal : t.trackerInternal}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  )
}
