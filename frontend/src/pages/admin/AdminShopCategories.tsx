import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Plus, Pencil, Trash2, GripVertical } from 'lucide-react'
import { Card, CardContent } from '@/src/components/ui/card'
import { Input } from '@/src/components/ui/input'
import { Badge } from '@/src/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/src/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/src/components/ui/select'
import { Checkbox } from '@/src/components/ui/checkbox'
import { shopApi, ShopCategory } from '@/src/lib/shopApi'
import { toast } from 'sonner'

interface FormState {
  name: string; name_en: string; slug: string; description: string
  parent_id: string; sort_order: string; is_active: boolean
}

const EMPTY_FORM: FormState = {
  name: '', name_en: '', slug: '', description: '',
  parent_id: '', sort_order: '0', is_active: true,
}

function fillForm(c: ShopCategory): FormState {
  return {
    name: c.name, name_en: c.name_en || '', slug: c.slug,
    description: c.description || '', parent_id: c.parent_id || '',
    sort_order: String(c.sort_order), is_active: c.is_active,
  }
}

export default function AdminShopCategories() {
  const qc = useQueryClient()
  const [editing, setEditing] = useState<ShopCategory | null>(null)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)

  const { data: categories, isLoading } = useQuery({
    queryKey: ['admin', 'shop', 'categories'],
    queryFn: shopApi.adminGetCategories,
  })

  const createMut = useMutation({
    mutationFn: () => shopApi.adminCreateCategory({
      name: form.name, name_en: form.name_en || undefined,
      slug: form.slug, description: form.description || undefined,
      parent_id: form.parent_id || null, sort_order: Number(form.sort_order),
      is_active: form.is_active,
    } as Partial<ShopCategory>),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'shop', 'categories'] }); setCreating(false); toast.success('Категория создана') },
  })

  const updateMut = useMutation({
    mutationFn: () => shopApi.adminUpdateCategory(editing!.id, {
      name: form.name, name_en: form.name_en || undefined,
      slug: form.slug, description: form.description || undefined,
      parent_id: form.parent_id || null, sort_order: Number(form.sort_order),
      is_active: form.is_active,
    } as Partial<ShopCategory>),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'shop', 'categories'] }); setEditing(null); toast.success('Категория обновлена') },
  })

  const deleteMut = useMutation({
    mutationFn: (id: string) => shopApi.adminDeleteCategory(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'shop', 'categories'] }); toast.success('Удалено') },
  })

  const openCreate = () => { setForm(EMPTY_FORM); setCreating(true) }
  const openEdit = (c: ShopCategory) => { setForm(fillForm(c)); setEditing(c) }
  const set = (k: keyof FormState, v: string | boolean) => setForm(f => ({ ...f, [k]: v }))

  const dialogOpen = creating || !!editing
  const closeDialog = () => { setCreating(false); setEditing(null) }
  const handleSave = () => { editing ? updateMut.mutate() : createMut.mutate() }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Категории</h1>
        <button onClick={openCreate} className="px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm flex items-center gap-1">
          <Plus size={14} /> Добавить
        </button>
      </div>

      {isLoading ? (
        <div className="space-y-2">{['a', 'b', 'c'].map(k => <div key={k} className="h-14 bg-muted rounded animate-pulse" />)}</div>
      ) : (
        <div className="space-y-2">
          {categories?.map(cat => (
            <Card key={cat.id}>
              <CardContent className="p-4 flex items-center gap-3">
                <GripVertical size={16} className="text-muted-foreground" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{cat.name}</span>
                    <Badge variant="outline" className="text-xs">{cat.slug}</Badge>
                    {!cat.is_active && <Badge variant="destructive">Inactive</Badge>}
                  </div>
                  {cat.product_count !== undefined && (
                    <span className="text-xs text-muted-foreground">Товаров: {cat.product_count}</span>
                  )}
                </div>
                <div className="flex gap-1">
                  <button onClick={() => openEdit(cat)} className="p-2 rounded hover:bg-muted"><Pencil size={16} /></button>
                  <button
                    onClick={() => { if (confirm('Удалить категорию?')) deleteMut.mutate(cat.id) }}
                    className="p-2 rounded text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </CardContent>
            </Card>
          ))}
          {!categories?.length && <p className="text-muted-foreground text-center py-8">Нет категорий</p>}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={closeDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Редактировать категорию' : 'Новая категория'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div><label htmlFor="cat_name" className="text-sm font-medium">Название *</label><Input id="cat_name" value={form.name} onChange={e => set('name', e.target.value)} /></div>
            <div><label htmlFor="cat_name_en" className="text-sm font-medium">Name EN</label><Input id="cat_name_en" value={form.name_en} onChange={e => set('name_en', e.target.value)} /></div>
            <div><label htmlFor="cat_slug" className="text-sm font-medium">Slug *</label><Input id="cat_slug" value={form.slug} onChange={e => set('slug', e.target.value)} /></div>
            <div><label htmlFor="cat_desc" className="text-sm font-medium">Описание</label><Input id="cat_desc" value={form.description} onChange={e => set('description', e.target.value)} /></div>
            <div>
              <span className="text-sm font-medium">Родитель</span>
              <Select value={form.parent_id} onValueChange={v => set('parent_id', v === 'none' ? '' : v)}>
                <SelectTrigger><SelectValue placeholder="Без родителя" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Без родителя</SelectItem>
                  {categories?.filter(c => c.id !== editing?.id).map(c => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div><label htmlFor="cat_sort" className="text-sm font-medium">Порядок</label><Input id="cat_sort" type="number" value={form.sort_order} onChange={e => set('sort_order', e.target.value)} /></div>
            <div className="flex items-center gap-2 text-sm">
              <Checkbox id="cat_is_active" checked={form.is_active} onCheckedChange={v => set('is_active', !!v)} />
              <label htmlFor="cat_is_active">Активна</label>
            </div>
          </div>
          <DialogFooter>
            <button onClick={closeDialog} className="px-4 py-2 rounded border text-sm hover:bg-muted">Отмена</button>
            <button onClick={handleSave} className="px-4 py-2 rounded bg-primary text-primary-foreground text-sm">Сохранить</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
