import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminApi, AdminVacancy, CreateVacancyRequest } from '@/src/lib/adminApi'
import { Card, CardContent } from '@/src/components/ui/card'
import { Input } from '@/src/components/ui/input'
import { Button } from '@/src/components/ui/button'
import { Badge } from '@/src/components/ui/badge'
import { Skeleton } from '@/src/components/ui/skeleton'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/src/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/src/components/ui/dialog'
import { Search, Archive, ArchiveRestore, Pencil, ExternalLink, Plus, MessageCircle } from 'lucide-react'
import { Textarea } from '@/src/components/ui/textarea'
import { useAppStore } from '@/src/lib/store'
import { toast } from 'sonner'
import { Checkbox } from '@/src/components/ui/checkbox'
import PendingVacanciesPanel from '@/src/components/vacancies/PendingVacanciesPanel'

const EXP_LABELS: Record<string, string> = {
  noExperience: 'Без опыта',
  between1And3: '1–3 года',
  between3And6: '3–6 лет',
  moreThan6: '6+ лет',
}

export default function AdminVacancies() {
  const { language } = useAppStore()
  const qc = useQueryClient()
  const [st, setSt] = useState({
    search: '', direction: '', archivedFilter: '' as string, page: 1,
    selected: new Set<string>(), editTarget: null as AdminVacancy | null,
    editForm: { title: '', company: '', direction: '', hr_contact_url: '' },
    showCreate: false,
    tab: 'all' as 'all' | 'pending',
  })
  const { search, direction, archivedFilter, page, selected, editTarget, editForm, showCreate, tab } = st
  const setTab = (v: 'all' | 'pending') => setSt(s => ({ ...s, tab: v }))
  const setSearch = (v: string) => setSt(s => ({ ...s, search: v }))
  const setDirection = (v: string) => setSt(s => ({ ...s, direction: v }))
  const setArchivedFilter = (v: string) => setSt(s => ({ ...s, archivedFilter: v }))
  const setPage = (v: number | ((p: number) => number)) => setSt(s => ({ ...s, page: typeof v === 'function' ? v(s.page) : v }))
  const setSelected = (v: Set<string>) => setSt(s => ({ ...s, selected: v }))
  const setEditTarget = (v: AdminVacancy | null) => setSt(s => ({ ...s, editTarget: v }))
  type EditForm = { title: string; company: string; direction: string; hr_contact_url: string }
  const setEditForm = (v: EditForm | ((p: EditForm) => EditForm)) => setSt(s => ({ ...s, editForm: typeof v === 'function' ? v(s.editForm) : v }))
  const setShowCreate = (v: boolean) => setSt(s => ({ ...s, showCreate: v }))
  const LIMIT = 50

  const archived = archivedFilter === 'true' ? true : archivedFilter === 'false' ? false : undefined

  const { data, isLoading } = useQuery({
    queryKey: ['admin-vacancies', search, direction, archivedFilter, page],
    queryFn: () => adminApi.getVacancies({ page, limit: LIMIT, search, direction: direction || undefined, archived }),
    placeholderData: (prev) => prev,
  })

  const archiveMutation = useMutation({
    mutationFn: ({ ids, archive }: { ids: string[]; archive: boolean }) =>
      adminApi.bulkArchive(ids, archive),
    onSuccess: (_, vars) => {
      toast.success(vars.archive
        ? (language === 'ru' ? `${vars.ids.length} заархивировано` : `${vars.ids.length} archived`)
        : (language === 'ru' ? `${vars.ids.length} разархивировано` : `${vars.ids.length} unarchived`))
      setSelected(new Set())
      qc.invalidateQueries({ queryKey: ['admin-vacancies'] })
    },
  })

  const updateMutation = useMutation({
    mutationFn: () => adminApi.updateVacancy(editTarget!.id, editForm),
    onSuccess: () => {
      toast.success(language === 'ru' ? 'Вакансия обновлена' : 'Vacancy updated')
      setEditTarget(null)
      qc.invalidateQueries({ queryKey: ['admin-vacancies'] })
    },
  })

  const emptyCreate: CreateVacancyRequest = {
    title: '', company: '', description: '', salary_from: null, salary_to: null,
    experience: 'noExperience', area: '', direction: 'Data Analyst',
    key_skills: [], hr_contact_url: '',
  }
  const [createForm, setCreateForm] = useState<CreateVacancyRequest>(emptyCreate)

  const createMutation = useMutation({
    mutationFn: () => adminApi.createVacancy(createForm),
    onSuccess: () => {
      toast.success('Вакансия создана')
      setShowCreate(false)
      setCreateForm(emptyCreate)
      qc.invalidateQueries({ queryKey: ['admin-vacancies'] })
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const toggleSelect = (id: string) => {
    const next = new Set(selected)
    next.has(id) ? next.delete(id) : next.add(id)
    setSelected(next)
  }

  const toggleAll = () => {
    if (!data) return
    if (selected.size === data.data.length) {
      setSelected(new Set())
    } else {
      setSelected(new Set<string>(data.data.map(v => v.id)))
    }
  }

  const totalPages = data ? Math.ceil(data.total / LIMIT) : 0

  const fmtSalary = (v: AdminVacancy) => {
    if (!v.salary_from && !v.salary_to) return '—'
    const parts = []
    if (v.salary_from) parts.push(`от ${v.salary_from.toLocaleString()}`)
    if (v.salary_to) parts.push(`до ${v.salary_to.toLocaleString()}`)
    return parts.join(' ') + ' ₽'
  }

  return (
    <div className="space-y-6 h-full overflow-y-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Вакансии</h1>
          <p className="text-muted-foreground">Управление базой вакансий</p>
        </div>
        <Button onClick={() => setShowCreate(true)}>
          <Plus className="w-4 h-4 mr-2" />Добавить вакансию
        </Button>
      </div>

      <div className="flex gap-2 border-b">
        <button
          type="button"
          onClick={() => setTab('all')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            tab === 'all' ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          Все
        </button>
        <button
          type="button"
          onClick={() => setTab('pending')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            tab === 'pending' ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          На модерации
        </button>
      </div>

      {tab === 'pending' ? <PendingVacanciesPanel /> : null}
      {tab === 'all' && <>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Поиск по названию, компании..."
            className="pl-9"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1) }}
          />
        </div>
        <Select value={direction} onValueChange={(v) => { setDirection(v); setPage(1) }}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="Направление" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Все</SelectItem>
            <SelectItem value="Data Scientist">Data Scientist</SelectItem>
            <SelectItem value="ML Engineer">ML Engineer</SelectItem>
            <SelectItem value="Data Analyst">Data Analyst</SelectItem>
            <SelectItem value="Data Engineer">Data Engineer</SelectItem>
          </SelectContent>
        </Select>
        <Select value={archivedFilter} onValueChange={(v) => { setArchivedFilter(v); setPage(1) }}>
          <SelectTrigger className="w-[160px]">
            <SelectValue placeholder="Архив" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Все</SelectItem>
            <SelectItem value="false">Активные</SelectItem>
            <SelectItem value="true">В архиве</SelectItem>
          </SelectContent>
        </Select>
        {data && <span className="text-sm text-muted-foreground">Всего: {data.total}</span>}
      </div>

      {selected.size > 0 && (
        <div className="flex items-center gap-3 p-3 bg-muted rounded-lg">
          <span className="text-sm font-medium">Выбрано: {selected.size}</span>
          <Button size="sm" variant="outline" onClick={() => archiveMutation.mutate({ ids: [...selected], archive: true })}>
            <Archive className="w-4 h-4 mr-1" /> Архивировать
          </Button>
          <Button size="sm" variant="outline" onClick={() => archiveMutation.mutate({ ids: [...selected], archive: false })}>
            <ArchiveRestore className="w-4 h-4 mr-1" /> Разархивировать
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Снять выделение</Button>
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6 space-y-3">
              {['s1', 's2', 's3', 's4', 's5'].map(k => <Skeleton key={k} className="h-12" />)}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="p-3 w-10">
                      <Checkbox
                        checked={data?.data.length ? selected.size === data.data.length : false}
                        onCheckedChange={toggleAll}
                      />
                    </th>
                    <th className="text-left p-3 font-medium">Название</th>
                    <th className="text-left p-3 font-medium">Компания</th>
                    <th className="text-left p-3 font-medium">Направление</th>
                    <th className="text-left p-3 font-medium">Зарплата</th>
                    <th className="text-left p-3 font-medium">Статус</th>
                    <th className="text-right p-3 font-medium">Действия</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.data.map((v) => (
                    <tr key={v.id} className="border-b hover:bg-muted/30 transition-colors">
                      <td className="p-3">
                        <Checkbox
                          checked={selected.has(v.id)}
                          onCheckedChange={() => toggleSelect(v.id)}
                        />
                      </td>
                      <td className="p-3">
                        <p className="font-medium truncate max-w-[250px]">{v.title}</p>
                        <p className="text-xs text-muted-foreground">{v.area} · {EXP_LABELS[v.experience] || v.experience}</p>
                      </td>
                      <td className="p-3 text-muted-foreground">{v.company}</td>
                      <td className="p-3"><Badge variant="secondary">{v.direction}</Badge></td>
                      <td className="p-3 text-muted-foreground">{fmtSalary(v)}</td>
                      <td className="p-3">
                        <div className="flex items-center gap-1">
                          {v.archived
                            ? <Badge variant="outline" className="text-orange-500 border-orange-200">Архив</Badge>
                            : <Badge className="bg-green-500/10 text-green-600 border-green-200">Активна</Badge>
                          }
                          {v.source === 'manual' && (
                            <Badge className="bg-purple-500/10 text-purple-600 border-purple-200">Ручная</Badge>
                          )}
                        </div>
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => {
                            setEditTarget(v)
                            setEditForm({ title: v.title, company: v.company, direction: v.direction, hr_contact_url: v.hr_contact_url || '' })
                          }}>
                            <Pencil className="w-4 h-4" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
                            <a href={v.url} target="_blank" rel="noopener noreferrer">
                              <ExternalLink className="w-4 h-4" />
                            </a>
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => archiveMutation.mutate({ ids: [v.id], archive: !v.archived })}
                          >
                            {v.archived ? <ArchiveRestore className="w-4 h-4" /> : <Archive className="w-4 h-4" />}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {data?.data.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-muted-foreground">
                        Вакансии не найдены
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <Button variant="outline" size="sm" onClick={() => setPage(p => p - 1)} disabled={page === 1}>
            Назад
          </Button>
          <span className="text-sm text-muted-foreground">{page} / {totalPages}</span>
          <Button variant="outline" size="sm" onClick={() => setPage(p => p + 1)} disabled={page >= totalPages}>
            Далее
          </Button>
        </div>
      )}
      </>}

      <Dialog open={!!editTarget} onOpenChange={() => setEditTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Редактировать вакансию</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              placeholder="Название"
              value={editForm.title}
              onChange={(e) => setEditForm(f => ({ ...f, title: e.target.value }))}
            />
            <Input
              placeholder="Компания"
              value={editForm.company}
              onChange={(e) => setEditForm(f => ({ ...f, company: e.target.value }))}
            />
            <Input
              placeholder="Направление"
              value={editForm.direction}
              onChange={(e) => setEditForm(f => ({ ...f, direction: e.target.value }))}
            />
            <Input
              placeholder="Ссылка на HR (Telegram, email, и т.д.)"
              value={editForm.hr_contact_url}
              onChange={(e) => setEditForm(f => ({ ...f, hr_contact_url: e.target.value }))}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditTarget(null)}>Отмена</Button>
            <Button onClick={() => updateMutation.mutate()}>Сохранить</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showCreate} onOpenChange={() => setShowCreate(false)}>
        <DialogContent className="sm:max-w-[550px]">
          <DialogHeader>
            <DialogTitle>Добавить вакансию вручную</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
            <Input
              placeholder="Название вакансии *"
              value={createForm.title}
              onChange={(e) => setCreateForm(f => ({ ...f, title: e.target.value }))}
            />
            <Input
              placeholder="Компания *"
              value={createForm.company}
              onChange={(e) => setCreateForm(f => ({ ...f, company: e.target.value }))}
            />
            <div className="flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-muted-foreground shrink-0" />
              <Input
                placeholder="Ссылка на HR (t.me/..., email, и т.д.)"
                value={createForm.hr_contact_url}
                onChange={(e) => setCreateForm(f => ({ ...f, hr_contact_url: e.target.value }))}
              />
            </div>
            <Textarea
              placeholder="Описание вакансии"
              rows={4}
              value={createForm.description}
              onChange={(e) => setCreateForm(f => ({ ...f, description: e.target.value }))}
            />
            <div className="grid grid-cols-2 gap-3">
              <Input
                type="number"
                placeholder="Зарплата от"
                value={createForm.salary_from ?? ''}
                onChange={(e) => setCreateForm(f => ({ ...f, salary_from: e.target.value ? Number(e.target.value) : null }))}
              />
              <Input
                type="number"
                placeholder="Зарплата до"
                value={createForm.salary_to ?? ''}
                onChange={(e) => setCreateForm(f => ({ ...f, salary_to: e.target.value ? Number(e.target.value) : null }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Select value={createForm.experience} onValueChange={(v) => setCreateForm(f => ({ ...f, experience: v }))}>
                <SelectTrigger><SelectValue placeholder="Опыт" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="noExperience">Без опыта</SelectItem>
                  <SelectItem value="between1And3">1-3 года</SelectItem>
                  <SelectItem value="between3And6">3-6 лет</SelectItem>
                  <SelectItem value="moreThan6">6+ лет</SelectItem>
                </SelectContent>
              </Select>
              <Select value={createForm.direction} onValueChange={(v) => setCreateForm(f => ({ ...f, direction: v }))}>
                <SelectTrigger><SelectValue placeholder="Направление" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Data Scientist">Data Scientist</SelectItem>
                  <SelectItem value="ML Engineer">ML Engineer</SelectItem>
                  <SelectItem value="Data Analyst">Data Analyst</SelectItem>
                  <SelectItem value="Data Engineer">Data Engineer</SelectItem>
                  <SelectItem value="Other">Другое</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Input
              placeholder="Город / локация"
              value={createForm.area}
              onChange={(e) => setCreateForm(f => ({ ...f, area: e.target.value }))}
            />
            <Input
              placeholder="Навыки через запятую (Python, SQL, ...)"
              onChange={(e) => setCreateForm(f => ({ ...f, key_skills: e.target.value.split(',').flatMap(s => { const v = s.trim(); return v ? [v] : [] }) }))}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)}>Отмена</Button>
            <Button
              onClick={() => createMutation.mutate()}
              disabled={!createForm.title || !createForm.company || createMutation.isPending}
            >
              {createMutation.isPending ? 'Создание...' : 'Создать'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
