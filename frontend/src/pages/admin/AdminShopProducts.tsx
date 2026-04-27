import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Pencil, Trash2, Sparkles, Search, Download, LayoutList, Table2, Check, X } from 'lucide-react'
import { Card, CardContent } from '@/src/components/ui/card'
import { Input } from '@/src/components/ui/input'
import { Badge } from '@/src/components/ui/badge'
import { Checkbox } from '@/src/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/src/components/ui/select'
import { formatPrice } from '@/src/components/shop/PriceDisplay'
import { shopApi } from '@/src/lib/shopApi'
import { toast } from 'sonner'

type Product = {
  id: string; title: string; sku: string; price: number
  pro_price: number | null; compare_at_price: number | null
  purchase_count: number; is_featured: boolean; is_active: boolean; product_type: string
  stock_quantity: number; category_id: string | null
}

const PRODUCT_TYPES = [
  { value: 'digital', label: 'Цифровой' },
  { value: 'physical', label: 'Физический' },
  { value: 'subscription', label: 'Подписка' },
  { value: 'bundle', label: 'Набор' },
]

// ── Bulk action bar ──────────────────────────────────────────

function BulkBar({ selected, onDone }: { selected: string[]; onDone: () => void }) {
  const [action, setAction] = useState('')
  const [typeVal, setTypeVal] = useState('')
  const [catVal, setCatVal] = useState('')
  const qc = useQueryClient()

  const { data: categories } = useQuery({
    queryKey: ['admin', 'shop', 'categories'],
    queryFn: () => shopApi.adminGetCategories(),
    enabled: action === 'move_category',
  })

  const bulkMut = useMutation({
    mutationFn: ({ a, v }: { a: string; v?: string }) => shopApi.adminBulkAction(selected, a, v),
    onSuccess: (data) => {
      toast.success(`Готово: ${data.affected} товаров`)
      qc.invalidateQueries({ queryKey: ['admin', 'shop', 'products'] })
      onDone()
    },
    onError: () => toast.error('Ошибка выполнения'),
  })

  const run = () => {
    if (action === 'delete' && !confirm(`Удалить ${selected.length} товаров?`)) return
    const value = action === 'set_type' ? typeVal : action === 'move_category' ? catVal : undefined
    if ((action === 'set_type' && !value) || (action === 'move_category' && !value)) {
      return toast.error('Выберите значение')
    }
    bulkMut.mutate({ a: action, v: value })
  }

  return (
    <Card>
      <CardContent className="p-3 flex items-center gap-3 flex-wrap">
        <span className="text-sm font-medium">Выбрано: {selected.length}</span>
        <Select value={action} onValueChange={setAction}>
          <SelectTrigger className="w-[180px] h-8 text-sm">
            <SelectValue placeholder="Действие..." />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="delete">Удалить</SelectItem>
            <SelectItem value="set_type">Изменить тип</SelectItem>
            <SelectItem value="move_category">Переместить</SelectItem>
            <SelectItem value="activate">Активировать</SelectItem>
            <SelectItem value="deactivate">Деактивировать</SelectItem>
          </SelectContent>
        </Select>

        {action === 'set_type' && (
          <Select value={typeVal} onValueChange={setTypeVal}>
            <SelectTrigger className="w-[160px] h-8 text-sm">
              <SelectValue placeholder="Тип..." />
            </SelectTrigger>
            <SelectContent>
              {PRODUCT_TYPES.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
            </SelectContent>
          </Select>
        )}

        {action === 'move_category' && (
          <Select value={catVal} onValueChange={setCatVal}>
            <SelectTrigger className="w-[200px] h-8 text-sm">
              <SelectValue placeholder="Категория..." />
            </SelectTrigger>
            <SelectContent>
              {categories?.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        )}

        <button
          onClick={run}
          disabled={!action || bulkMut.isPending}
          className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-sm disabled:opacity-50"
        >
          {bulkMut.isPending ? 'Выполняется...' : 'Применить'}
        </button>
      </CardContent>
    </Card>
  )
}

// ── Inline editable cell ─────────────────────────────────────

function EditablePrice({ productId, field, value }: { productId: string; field: string; value: number }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const qc = useQueryClient()

  const saveMut = useMutation({
    mutationFn: (newVal: number) => shopApi.adminUpdateProduct(productId, { [field]: newVal }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'shop', 'products'] })
      setEditing(false)
      toast.success('Сохранено')
    },
    onError: () => toast.error('Ошибка сохранения'),
  })

  const focusRef = useCallback((el: HTMLInputElement | null) => { el?.focus() }, [])

  const startEdit = useCallback(() => {
    setDraft(field === 'stock_quantity' ? String(value) : String(value / 100))
    setEditing(true)
  }, [value, field])

  const save = () => {
    const num = parseFloat(draft.replace(/\s/g, '').replace(',', '.'))
    if (isNaN(num) || num < 0) { toast.error('Некорректное значение'); return }
    const final = field === 'stock_quantity' ? Math.round(num) : Math.round(num * 100)
    if (final === value) { setEditing(false); return }
    saveMut.mutate(final)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') save()
    if (e.key === 'Escape') setEditing(false)
  }

  if (editing) {
    return (
      <div className="flex items-center gap-1">
        <input
          ref={focusRef}
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={save}
          className="w-20 px-1.5 py-0.5 text-sm border rounded bg-background"
        />
        <button onClick={save} className="p-0.5 text-green-600 hover:bg-green-50 rounded" type="button">
          <Check size={14} />
        </button>
        <button onClick={() => setEditing(false)} className="p-0.5 text-muted-foreground hover:bg-muted rounded" type="button">
          <X size={14} />
        </button>
      </div>
    )
  }

  return (
    <button onClick={startEdit} className="text-sm hover:underline cursor-pointer tabular-nums" type="button">
      {field === 'stock_quantity' ? value : formatPrice(value)}
    </button>
  )
}

// ── Card view row ────────────────────────────────────────────

function ProductRow({ product, selected, onToggle }: { product: Product; selected: boolean; onToggle: () => void }) {
  const qc = useQueryClient()
  const deleteMut = useMutation({
    mutationFn: (id: string) => shopApi.adminDeleteProduct(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'shop', 'products'] }),
  })

  return (
    <Card>
      <CardContent className="p-4 flex items-center gap-4">
        <Checkbox checked={selected} onCheckedChange={onToggle} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-medium truncate">{product.title}</span>
            {product.is_featured && <Badge variant="secondary">Featured</Badge>}
            {!product.is_active && <Badge variant="destructive">Inactive</Badge>}
          </div>
          <div className="flex gap-3 text-sm text-muted-foreground mt-1">
            <span>SKU: {product.sku}</span>
            <span>{formatPrice(product.price)}</span>
            <span>{product.product_type}</span>
            <span>Продано: {product.purchase_count}</span>
          </div>
        </div>
        <div className="flex gap-1">
          <Link to={`/admin/shop/products/${product.id}/edit`} className="p-2 rounded hover:bg-muted">
            <Pencil size={16} />
          </Link>
          <button onClick={() => { if (confirm('Удалить товар?')) deleteMut.mutate(product.id) }} className="p-2 rounded text-destructive hover:bg-destructive/10">
            <Trash2 size={16} />
          </button>
        </div>
      </CardContent>
    </Card>
  )
}

// ── Table view ───────────────────────────────────────────────

function ProductTable({ products, selectedIds, onToggle, onToggleAll, allSelected }: {
  products: Product[]; selectedIds: Set<string>
  onToggle: (id: string) => void; onToggleAll: () => void; allSelected: boolean
}) {
  const qc = useQueryClient()
  const deleteMut = useMutation({
    mutationFn: (id: string) => shopApi.adminDeleteProduct(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'shop', 'products'] }),
  })

  return (
    <div className="border rounded-lg overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-muted/50">
            <th className="p-3 w-10">
              <Checkbox checked={allSelected} onCheckedChange={onToggleAll} />
            </th>
            <th className="p-3 text-left font-medium">Название</th>
            <th className="p-3 text-left font-medium w-28">SKU</th>
            <th className="p-3 text-left font-medium w-24">Цена</th>
            <th className="p-3 text-left font-medium w-24">Pro-цена</th>
            <th className="p-3 text-left font-medium w-24">Старая цена</th>
            <th className="p-3 text-left font-medium w-20">Остаток</th>
            <th className="p-3 text-left font-medium w-24">Тип</th>
            <th className="p-3 text-left font-medium w-24">Статус</th>
            <th className="p-3 text-left font-medium w-20">Продажи</th>
            <th className="p-3 w-20" />
          </tr>
        </thead>
        <tbody>
          {products.map(p => (
            <tr key={p.id} className="border-b last:border-0 hover:bg-muted/30">
              <td className="p-3">
                <Checkbox checked={selectedIds.has(p.id)} onCheckedChange={() => onToggle(p.id)} />
              </td>
              <td className="p-3">
                <span className="font-medium line-clamp-1">{p.title}</span>
              </td>
              <td className="p-3 text-muted-foreground tabular-nums">{p.sku}</td>
              <td className="p-3">
                <EditablePrice productId={p.id} field="price" value={p.price} />
              </td>
              <td className="p-3">
                <EditablePrice productId={p.id} field="pro_price" value={p.pro_price ?? 0} />
              </td>
              <td className="p-3">
                <EditablePrice productId={p.id} field="compare_at_price" value={p.compare_at_price ?? 0} />
              </td>
              <td className="p-3">
                <EditablePrice productId={p.id} field="stock_quantity" value={p.stock_quantity} />
              </td>
              <td className="p-3 text-muted-foreground">{p.product_type}</td>
              <td className="p-3">
                {p.is_active
                  ? <Badge variant="secondary" className="text-xs">Active</Badge>
                  : <Badge variant="destructive" className="text-xs">Inactive</Badge>}
              </td>
              <td className="p-3 tabular-nums text-muted-foreground">{p.purchase_count}</td>
              <td className="p-3">
                <div className="flex gap-1">
                  <Link to={`/admin/shop/products/${p.id}/edit`} className="p-1.5 rounded hover:bg-muted">
                    <Pencil size={14} />
                  </Link>
                  <button onClick={() => { if (confirm('Удалить?')) deleteMut.mutate(p.id) }} className="p-1.5 rounded text-destructive hover:bg-destructive/10">
                    <Trash2 size={14} />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ── Pagination ───────────────────────────────────────────────

function Pagination({ total, page, onPage }: { total: number; page: number; onPage: (p: number) => void }) {
  if (total <= 20) return null
  const pages = Math.ceil(total / 20)
  return (
    <div className="flex justify-center gap-2 pt-4">
      {Array.from({ length: pages }, (_, idx) => {
        const p = idx + 1
        return (
          <button key={`page-${p}`} onClick={() => onPage(p)} className={`w-8 h-8 rounded text-sm ${page === p ? 'bg-primary text-primary-foreground' : 'border hover:bg-muted'}`}>
            {p}
          </button>
        )
      })}
    </div>
  )
}

// ── Main page ────────────────────────────────────────────────

export default function AdminShopProducts() {
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards')
  const productsQc = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'shop', 'products', page, search],
    queryFn: () => shopApi.adminGetProducts(page, 20, search || undefined),
  })

  const bulkEmbed = useMutation({
    mutationFn: () => shopApi.adminBulkEmbed(),
    onSuccess: (d) => {
      productsQc.invalidateQueries({ queryKey: ['admin', 'shop', 'products'] })
      toast.success(`Embedded: ${d.embedded} products`)
    },
  })

  const allIds = data?.data?.map(p => p.id) ?? []
  const allSelected = allIds.length > 0 && allIds.every(id => selectedIds.has(id))

  const toggleOne = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  const toggleAll = () => {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (allSelected) allIds.forEach(id => next.delete(id))
      else allIds.forEach(id => next.add(id))
      return next
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold">Товары</h1>
        <div className="flex gap-2">
          <div className="flex border rounded-lg overflow-hidden">
            <button
              onClick={() => setViewMode('cards')}
              className={`p-2 ${viewMode === 'cards' ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
              title="Карточки"
            >
              <LayoutList size={16} />
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`p-2 ${viewMode === 'table' ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
              title="Таблица"
            >
              <Table2 size={16} />
            </button>
          </div>
          <button onClick={() => bulkEmbed.mutate()} className="px-3 py-2 rounded-lg border text-sm hover:bg-muted flex items-center gap-1">
            <Sparkles size={14} /> Embed all
          </button>
          <Link to="/admin/shop/parser" className="px-3 py-2 rounded-lg border text-sm hover:bg-muted flex items-center gap-1">
            <Download size={14} /> Парсер
          </Link>
          <Link to="/admin/shop/products/new" className="px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm flex items-center gap-1">
            <Plus size={14} /> Добавить
          </Link>
        </div>
      </div>

      <div className="flex items-center gap-4">
        <div className="relative max-w-sm flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Поиск товаров..." className="pl-9" />
        </div>
        {viewMode === 'cards' && allIds.length > 0 && (
          <label htmlFor="select-all-products" className="flex items-center gap-2 text-sm cursor-pointer">
            <Checkbox id="select-all-products" checked={allSelected} onCheckedChange={toggleAll} />
            Выбрать все
          </label>
        )}
      </div>

      {selectedIds.size > 0 && (
        <BulkBar selected={[...selectedIds]} onDone={() => setSelectedIds(new Set())} />
      )}

      {isLoading ? (
        <div className="space-y-2">{['a', 'b', 'c'].map(k => <div key={k} className="h-16 bg-muted rounded animate-pulse" />)}</div>
      ) : viewMode === 'table' ? (
        <>
          <ProductTable
            products={(data?.data ?? []) as Product[]}
            selectedIds={selectedIds}
            onToggle={toggleOne}
            onToggleAll={toggleAll}
            allSelected={allSelected}
          />
          <Pagination total={data?.total ?? 0} page={page} onPage={setPage} />
        </>
      ) : (
        <div className="space-y-2">
          {data?.data?.map(product => (
            <ProductRow
              key={product.id}
              product={product as Product}
              selected={selectedIds.has(product.id)}
              onToggle={() => toggleOne(product.id)}
            />
          ))}
          <Pagination total={data?.total ?? 0} page={page} onPage={setPage} />
        </div>
      )}
    </div>
  )
}
