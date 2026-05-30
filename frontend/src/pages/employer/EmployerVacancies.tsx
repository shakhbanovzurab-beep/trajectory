import { useEffect, useRef, useState, useEffectEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { Badge } from '@/src/components/ui/badge'
import { Input } from '@/src/components/ui/input'
import { Plus, Search, Archive, ChevronLeft, ChevronRight, Upload, CheckSquare, Square, Trash2, ArchiveRestore, X } from 'lucide-react'
import { employerApi, EmployerVacancy } from '@/src/lib/employerApi'
import { format } from 'date-fns'
import { toast } from 'sonner'
import { cn } from '@/src/lib/utils'
import { useAppStore } from '@/src/lib/store'

export default function EmployerVacancies() {
  const navigate = useNavigate()
  const { language } = useAppStore()
  const ru = language === 'ru'

  const t = {
    ru: {
      myVacancies: 'Мои вакансии',
      select: 'Выбрать',
      importing: 'Импорт...',
      import: 'Импорт',
      createVacancy: 'Создать вакансию',
      cancel: 'Отмена',
      deselectAll: 'Снять все',
      selectAll: 'Выбрать все',
      selected: 'Выбрано',
      archiveBtn: 'Архивировать',
      restoreBtn: 'Восстановить',
      deleteBtn: 'Удалить',
      searchPlaceholder: 'Поиск по названию...',
      importHint: 'Импорт поддерживает CSV, XLSX, XML. Колонки: title, company, salary_from, salary_to, experience, key_skills, description, area, direction',
      noVacancies: 'У вас пока нет вакансий. Создайте первую!',
      total: 'Всего',
      archiveBadge: 'Архив',
      importedMsg: (n: number) => `Импортировано ${n} вакансий`,
      importError: 'Ошибка импорта',
      bulkArchived: 'Архивировано',
      bulkRestored: 'Восстановлено',
      bulkDeleted: 'Удалено',
      bulkError: 'Ошибка выполнения',
      deleteConfirm: (n: number) => `Удалить ${n} вакансий? Это действие необратимо.`,
      vacanciesWord: 'вакансий',
    },
    en: {
      myVacancies: 'My Vacancies',
      select: 'Select',
      importing: 'Importing...',
      import: 'Import',
      createVacancy: 'Create Vacancy',
      cancel: 'Cancel',
      deselectAll: 'Deselect All',
      selectAll: 'Select All',
      selected: 'Selected',
      archiveBtn: 'Archive',
      restoreBtn: 'Restore',
      deleteBtn: 'Delete',
      searchPlaceholder: 'Search by title...',
      importHint: 'Import supports CSV, XLSX, XML. Columns: title, company, salary_from, salary_to, experience, key_skills, description, area, direction',
      noVacancies: 'You have no vacancies yet. Create your first one!',
      total: 'Total',
      archiveBadge: 'Archived',
      importedMsg: (n: number) => `Imported ${n} ${n === 1 ? 'vacancy' : 'vacancies'}`,
      importError: 'Import error',
      bulkArchived: 'Archived',
      bulkRestored: 'Restored',
      bulkDeleted: 'Deleted',
      bulkError: 'Action failed',
      deleteConfirm: (n: number) => `Delete ${n} ${n === 1 ? 'vacancy' : 'vacancies'}? This action is irreversible.`,
      vacanciesWord: 'vacancies',
    },
  }[language] ?? {
    myVacancies: 'My Vacancies',
    select: 'Select',
    importing: 'Importing...',
    import: 'Import',
    createVacancy: 'Create Vacancy',
    cancel: 'Cancel',
    deselectAll: 'Deselect All',
    selectAll: 'Select All',
    selected: 'Selected',
    archiveBtn: 'Archive',
    restoreBtn: 'Restore',
    deleteBtn: 'Delete',
    searchPlaceholder: 'Search by title...',
    importHint: 'Import supports CSV, XLSX, XML. Columns: title, company, salary_from, salary_to, experience, key_skills, description, area, direction',
    noVacancies: 'You have no vacancies yet. Create your first one!',
    total: 'Total',
    archiveBadge: 'Archived',
    importedMsg: (n: number) => `Imported ${n} ${n === 1 ? 'vacancy' : 'vacancies'}`,
    importError: 'Import error',
    bulkArchived: 'Archived',
    bulkRestored: 'Restored',
    bulkDeleted: 'Deleted',
    bulkError: 'Action failed',
    deleteConfirm: (n: number) => `Delete ${n} ${n === 1 ? 'vacancy' : 'vacancies'}? This action is irreversible.`,
    vacanciesWord: 'vacancies',
  }

  const expMap: Record<string, string> = ru
    ? {
        noExperience: 'Без опыта',
        between1And3: '1-3 года',
        between3And6: '3-6 лет',
        moreThan6: '6+ лет',
      }
    : {
        noExperience: 'No experience',
        between1And3: '1–3 years',
        between3And6: '3–6 years',
        moreThan6: '6+ years',
      }

  const [st, setSt] = useState({
    vacancies: [] as EmployerVacancy[], total: 0, loading: true,
    page: 1, search: '', importing: false,
    selectMode: false, selected: new Set<string>(), bulkLoading: false,
  })
  const fileInputRef = useRef<HTMLInputElement>(null)
  const limit = 20

  const { vacancies, total, loading, page, search, importing, selectMode, selected, bulkLoading } = st
  const setPage = (v: number) => setSt(s => ({ ...s, page: v }))
  const setSearch = (v: string) => setSt(s => ({ ...s, search: v }))
  const setImporting = (v: boolean) => setSt(s => ({ ...s, importing: v }))

  const totalPages = Math.ceil(total / limit)

  const setSelected = (s: Set<string> | ((prev: Set<string>) => Set<string>)) => setSt(b => ({ ...b, selected: typeof s === 'function' ? s(b.selected) : s }))
  const setSelectMode = (v: boolean) => setSt(s => ({ ...s, selectMode: v }))
  const setBulkLoading = (v: boolean) => setSt(s => ({ ...s, bulkLoading: v }))

  const loadVacancies = async () => {
    setSt(s => ({ ...s, loading: true }))
    try {
      const result = await employerApi.getVacancies({ page, limit, search: search || undefined })
      setSt(s => ({ ...s, vacancies: result.data, total: result.total, loading: false }))
    } catch {
      setSt(s => ({ ...s, loading: false }))
    }
  }

  const loadForPage = useEffectEvent((_page: number) => { loadVacancies() })
  // react-doctor-disable-next-line react-doctor/no-derived-state -- async/derived server data or DOM measurement, not statically initialisable
  useEffect(() => { loadForPage(page) }, [page])

  const handleSearch = () => {
    setPage(1)
    loadVacancies()
  }

  const handleArchive = async (id: string) => {
    await employerApi.archiveVacancy(id)
    loadVacancies()
  }

  const handleUnarchive = async (id: string) => {
    await employerApi.bulkVacancyAction([id], 'unarchive')
    loadVacancies()
  }

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setImporting(true)
    try {
      const result = await employerApi.importVacancies(file)
      toast.success(t.importedMsg(result.imported))
      loadVacancies()
    } catch (err: any) {
      toast.error(err.message || t.importError)
    }
    setImporting(false)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  // Bulk actions
  const toggleSelect = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAll = () => {
    if (selected.size === vacancies.length) {
      setSelected(new Set())
    } else {
      setSelected(new Set(vacancies.map(v => v.id)))
    }
  }

  const exitSelectMode = () => {
    setSelectMode(false)
    setSelected(new Set())
  }

  const handleBulkAction = async (action: 'archive' | 'unarchive' | 'delete') => {
    if (selected.size === 0) return
    if (action === 'delete' && !confirm(t.deleteConfirm(selected.size))) return

    setBulkLoading(true)
    try {
      const result = await employerApi.bulkVacancyAction(Array.from(selected), action)
      const labels = { archive: t.bulkArchived, unarchive: t.bulkRestored, delete: t.bulkDeleted }
      toast.success(`${labels[action]} ${result.affected} ${t.vacanciesWord}`)
      exitSelectMode()
      loadVacancies()
    } catch {
      toast.error(t.bulkError)
    }
    setBulkLoading(false)
  }

  const allSelected = vacancies.length > 0 && selected.size === vacancies.length
  const someArchived = Array.from(selected).some(id => vacancies.find(v => v.id === id)?.archived)
  const someActive = Array.from(selected).some(id => !vacancies.find(v => v.id === id)?.archived)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t.myVacancies}</h1>
        <div className="flex items-center gap-2">
          {!selectMode ? (
            <>
              <Button variant="outline" size="sm" onClick={() => setSelectMode(true)} disabled={vacancies.length === 0}>
                <CheckSquare className="size-4 mr-2" />
                {t.select}
              </Button>
              <input aria-label="Выбор файла"
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,.xls,.xml"
                className="hidden"
                onChange={handleImport}
              />
              <Button
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                disabled={importing}
              >
                <Upload className="size-4 mr-2" />
                {importing ? t.importing : t.import}
              </Button>
              <Button onClick={() => navigate('/employer/vacancies/new')}>
                <Plus className="size-4 mr-2" />
                {t.createVacancy}
              </Button>
            </>
          ) : (
            <Button variant="ghost" size="sm" onClick={exitSelectMode}>
              <X className="size-4 mr-2" />
              {t.cancel}
            </Button>
          )}
        </div>
      </div>

      {/* Bulk action bar */}
      {selectMode && (
        <div className="flex items-center gap-3 p-3 rounded-lg border bg-muted/50">
          <Button variant="ghost" size="sm" onClick={toggleSelectAll}>
            {allSelected ? <CheckSquare className="size-4 mr-2" /> : <Square className="size-4 mr-2" />}
            {allSelected ? t.deselectAll : t.selectAll}
          </Button>
          <span className="text-sm text-muted-foreground">
            {t.selected}: {selected.size}
          </span>
          <div className="flex-1" />
          {someActive && (
            <Button variant="outline" size="sm" onClick={() => handleBulkAction('archive')} disabled={bulkLoading || selected.size === 0}>
              <Archive className="size-4 mr-2" />
              {t.archiveBtn}
            </Button>
          )}
          {someArchived && (
            <Button variant="outline" size="sm" onClick={() => handleBulkAction('unarchive')} disabled={bulkLoading || selected.size === 0}>
              <ArchiveRestore className="size-4 mr-2" />
              {t.restoreBtn}
            </Button>
          )}
          <Button variant="outline" size="sm" className="text-red-500 hover:text-red-600" onClick={() => handleBulkAction('delete')} disabled={bulkLoading || selected.size === 0}>
            <Trash2 className="size-4 mr-2" />
            {t.deleteBtn}
          </Button>
        </div>
      )}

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

      <p className="text-xs text-muted-foreground">
        {t.importHint}
      </p>

      {loading ? (
        <div className="flex items-center justify-center h-32">
          <div className="animate-spin rounded-full size-8 border-b-2 border-primary" />
        </div>
      ) : vacancies.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            {t.noVacancies}
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4">
            {vacancies.map((vacancy) => (
              <Card
                key={vacancy.id}
                className={cn(
                  "transition-colors",
                  selectMode ? "cursor-pointer" : "cursor-pointer hover:border-primary/50",
                  selected.has(vacancy.id) && "border-primary bg-primary/5"
                )}
                onClick={() => {
                  if (selectMode) {
                    toggleSelect(vacancy.id)
                  } else {
                    navigate(`/employer/vacancies/${vacancy.id}/edit`)
                  }
                }}
              >
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      {selectMode && (
                        <div className="shrink-0">
                          {selected.has(vacancy.id) ? (
                            <CheckSquare className="size-5 text-primary" />
                          ) : (
                            <Square className="size-5 text-muted-foreground" />
                          )}
                        </div>
                      )}
                      <CardTitle className="text-lg">{vacancy.title}</CardTitle>
                    </div>
                    <div className="flex items-center gap-2">
                      {vacancy.archived && <Badge variant="destructive">{t.archiveBadge}</Badge>}
                      <Badge variant="secondary">{vacancy.direction}</Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
                    <span>{vacancy.company}</span>
                    {vacancy.area && <span>{vacancy.area}</span>}
                    <span>{expMap[vacancy.experience] || vacancy.experience}</span>
                    {vacancy.salary_from && (
                      <span>
                        {vacancy.salary_from?.toLocaleString()}
                        {vacancy.salary_to ? ` - ${vacancy.salary_to.toLocaleString()}` : '+'} ₽
                      </span>
                    )}
                    {vacancy.published_at && (
                      <span>{format(new Date(vacancy.published_at), 'dd.MM.yy')}</span>
                    )}
                  </div>
                  {vacancy.key_skills.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {vacancy.key_skills.slice(0, 5).map((skill) => (
                        <Badge key={skill} variant="outline" className="text-xs">{skill}</Badge>
                      ))}
                      {vacancy.key_skills.length > 5 && (
                        <Badge variant="outline" className="text-xs">+{vacancy.key_skills.length - 5}</Badge>
                      )}
                    </div>
                  )}
                  {!selectMode && (
                    <div className="flex gap-2 mt-2">
                      {!vacancy.archived ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={(e) => { e.stopPropagation(); handleArchive(vacancy.id) }}
                        >
                          <Archive className="size-4 mr-1" />
                          {t.archiveBtn}
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={(e) => { e.stopPropagation(); handleUnarchive(vacancy.id) }}
                        >
                          <ArchiveRestore className="size-4 mr-1" />
                          {t.restoreBtn}
                        </Button>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-4">
              <Button variant="outline" size="sm" disabled={page <= 1}
                onClick={() => setPage(Math.max(1, page - 1))}>
                <ChevronLeft className="size-4" />
              </Button>
              <span className="text-sm text-muted-foreground">{page} / {totalPages}</span>
              <Button variant="outline" size="sm" disabled={page >= totalPages}
                onClick={() => setPage(Math.min(totalPages, page + 1))}>
                <ChevronRight className="size-4" />
              </Button>
            </div>
          )}
        </>
      )}

      <p className="text-sm text-muted-foreground">{t.total}: {total}</p>
    </div>
  )
}
