import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { Save, ArrowLeft, Upload, Sparkles, FileText } from 'lucide-react'
import { Input } from '@/src/components/ui/input'
import { Textarea } from '@/src/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Badge } from '@/src/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/src/components/ui/select'
import { Checkbox } from '@/src/components/ui/checkbox'
import { shopApi, ShopProductDetail } from '@/src/lib/shopApi'
import { toast } from 'sonner'
import { Link } from 'react-router-dom'

interface FormState {
  title: string; title_en: string; slug: string; sku: string
  category_id: string; product_type: string; price: string
  pro_price: string
  compare_at_price: string; stock_quantity: string
  short_description: string; description: string; description_en: string
  is_active: boolean; is_featured: boolean; tags: string
  metadata_author: string; metadata_isbn: string
  metadata_publisher: string; metadata_pages: string
  metadata_year: string; metadata_language: string
}

const EMPTY_FORM: FormState = {
  title: '', title_en: '', slug: '', sku: '',
  category_id: '', product_type: 'digital', price: '',
  pro_price: '',
  compare_at_price: '', stock_quantity: '0',
  short_description: '', description: '', description_en: '',
  is_active: true, is_featured: false, tags: '',
  metadata_author: '', metadata_isbn: '',
  metadata_publisher: '', metadata_pages: '',
  metadata_year: '', metadata_language: 'ru',
}

function fillFormFromProduct(p: ShopProductDetail): FormState {
  const meta = (p.metadata_json || {}) as Record<string, string>
  return {
    title: p.title, title_en: p.title_en || '', slug: p.slug, sku: p.sku,
    category_id: p.category_id, product_type: p.product_type,
    price: String(p.price), pro_price: p.pro_price != null ? String(p.pro_price) : '',
    compare_at_price: p.compare_at_price ? String(p.compare_at_price) : '',
    stock_quantity: String(p.stock_quantity),
    short_description: p.short_description || '', description: p.description || '',
    description_en: p.description_en || '',
    is_active: p.is_active, is_featured: p.is_featured,
    tags: (p.tags || []).join(', '),
    metadata_author: meta.author || '', metadata_isbn: meta.isbn || '',
    metadata_publisher: meta.publisher || '', metadata_pages: meta.pages || '',
    metadata_year: meta.year || '', metadata_language: meta.language || 'ru',
  }
}

function buildPayload(form: FormState): Record<string, unknown> {
  const tags = form.tags.split(',').flatMap(t => { const v = t.trim(); return v ? [v] : [] })
  const metadata_json: Record<string, string> = {}
  if (form.metadata_author) metadata_json.author = form.metadata_author
  if (form.metadata_isbn) metadata_json.isbn = form.metadata_isbn
  if (form.metadata_publisher) metadata_json.publisher = form.metadata_publisher
  if (form.metadata_pages) metadata_json.pages = form.metadata_pages
  if (form.metadata_year) metadata_json.year = form.metadata_year
  if (form.metadata_language) metadata_json.language = form.metadata_language
  return {
    title: form.title, title_en: form.title_en || null,
    slug: form.slug, sku: form.sku,
    category_id: form.category_id || null, product_type: form.product_type,
    price: Number(form.price),
    pro_price: form.pro_price ? Number(form.pro_price) : null,
    compare_at_price: form.compare_at_price ? Number(form.compare_at_price) : null,
    stock_quantity: Number(form.stock_quantity),
    short_description: form.short_description || null,
    description: form.description || null, description_en: form.description_en || null,
    is_active: form.is_active, is_featured: form.is_featured,
    tags, metadata_json,
  }
}

function ProPriceCard({ form, setForm }: {
  form: FormState
  setForm: React.Dispatch<React.SetStateAction<FormState>>
}) {
  const priceNum = Number(form.price) || 0
  const proNum = form.pro_price ? Number(form.pro_price) : 0
  const pct = priceNum > 0 && proNum > 0 ? Math.round((1 - proNum / priceNum) * 100) : ''

  const setProByValue = (raw: string) => {
    setForm(f => ({ ...f, pro_price: raw }))
  }
  const setProByPct = (raw: string) => {
    if (!priceNum) return
    if (raw === '') { setForm(f => ({ ...f, pro_price: '' })); return }
    const p = Math.max(0, Math.min(100, Number(raw) || 0))
    const next = Math.max(0, Math.round(priceNum * (1 - p / 100)))
    setForm(f => ({ ...f, pro_price: String(next) }))
  }

  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Цена для Pro-подписчиков</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">
          Цена для Pro должна быть ниже розничной. Можно указать в копейках или в процентах скидки.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Pro-цена (коп.)">
            <Input type="number" value={form.pro_price} onChange={e => setProByValue(e.target.value)} placeholder="напр. 49000" />
          </Field>
          <Field label="Скидка для Pro (%)">
            <Input type="number" min={0} max={100} value={pct} onChange={e => setProByPct(e.target.value)} placeholder="напр. 30" />
          </Field>
        </div>
        {priceNum > 0 && proNum > 0 && (
          <p className="text-xs text-primary">
            Pro платит {(proNum / 100).toLocaleString('ru-RU')} ₽ вместо {(priceNum / 100).toLocaleString('ru-RU')} ₽
            {pct !== '' && ` (-${pct}%)`}
          </p>
        )}
      </CardContent>
    </Card>
  )
}

function FormFields({ form, setForm, categories }: {
  form: FormState
  setForm: React.Dispatch<React.SetStateAction<FormState>>
  categories: { id: string; name: string }[]
}) {
  const set = (k: keyof FormState, v: string | boolean) => setForm(f => ({ ...f, [k]: v }))

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Card>
        <CardHeader><CardTitle className="text-base">Основное</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Field label="Название *"><Input value={form.title} onChange={e => set('title', e.target.value)} /></Field>
          <Field label="Title EN"><Input value={form.title_en} onChange={e => set('title_en', e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Slug *"><Input value={form.slug} onChange={e => set('slug', e.target.value)} /></Field>
            <Field label="SKU *"><Input value={form.sku} onChange={e => set('sku', e.target.value)} /></Field>
          </div>
          <Field label="Краткое описание">
            <Textarea value={form.short_description} onChange={e => set('short_description', e.target.value)} rows={2} />
          </Field>
          <Field label="Описание">
            <Textarea value={form.description} onChange={e => set('description', e.target.value)} rows={5} />
          </Field>
          <Field label="Description EN">
            <Textarea value={form.description_en} onChange={e => set('description_en', e.target.value)} rows={3} />
          </Field>
        </CardContent>
      </Card>

      <div className="space-y-6">
        <Card>
          <CardHeader><CardTitle className="text-base">Параметры</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <Field label="Категория">
              <Select value={form.category_id} onValueChange={v => set('category_id', v)}>
                <SelectTrigger><SelectValue placeholder="Выберите" /></SelectTrigger>
                <SelectContent>
                  {categories.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Тип товара">
              <Select value={form.product_type} onValueChange={v => set('product_type', v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="digital">Digital</SelectItem>
                  <SelectItem value="physical">Physical</SelectItem>
                  <SelectItem value="course">Course</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Цена (коп.) *"><Input type="number" value={form.price} onChange={e => set('price', e.target.value)} /></Field>
              <Field label="Старая цена"><Input type="number" value={form.compare_at_price} onChange={e => set('compare_at_price', e.target.value)} /></Field>
            </div>
            <Field label="Остаток"><Input type="number" value={form.stock_quantity} onChange={e => set('stock_quantity', e.target.value)} /></Field>
            <Field label="Теги (через запятую)"><Input value={form.tags} onChange={e => set('tags', e.target.value)} /></Field>
            <div className="flex gap-4">
              <div className="flex items-center gap-2 text-sm">
                <Checkbox id="is_active" checked={form.is_active} onCheckedChange={v => set('is_active', !!v)} />
                <label htmlFor="is_active">Активен</label>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <Checkbox id="is_featured" checked={form.is_featured} onCheckedChange={v => set('is_featured', !!v)} />
                <label htmlFor="is_featured">Featured</label>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Метаданные (книга)</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <Field label="Автор"><Input value={form.metadata_author} onChange={e => set('metadata_author', e.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="ISBN"><Input value={form.metadata_isbn} onChange={e => set('metadata_isbn', e.target.value)} /></Field>
              <Field label="Издатель"><Input value={form.metadata_publisher} onChange={e => set('metadata_publisher', e.target.value)} /></Field>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Страниц"><Input type="number" value={form.metadata_pages} onChange={e => set('metadata_pages', e.target.value)} /></Field>
              <Field label="Год"><Input value={form.metadata_year} onChange={e => set('metadata_year', e.target.value)} /></Field>
              <Field label="Язык"><Input value={form.metadata_language} onChange={e => set('metadata_language', e.target.value)} /></Field>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><label className="text-sm font-medium text-muted-foreground mb-1 block">{label}</label>{children}</div>
}

function ImageSection({ productId }: { productId: string }) {
  const qc = useQueryClient()
  const { data: product } = useQuery({
    queryKey: ['admin', 'shop', 'product', productId],
    queryFn: () => shopApi.getProduct(productId),
    enabled: !!productId,
  })

  const uploadMut = useMutation({
    mutationFn: (file: File) => shopApi.adminUploadImage(productId, file, !product?.images?.length),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'shop', 'product', productId] }); toast.success('Изображение загружено') },
  })

  const embedMut = useMutation({
    mutationFn: () => shopApi.adminEmbedProduct(productId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'shop', 'product', productId] })
      toast.success('Embedding создан')
    },
  })

  const handleUpload = () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.onchange = () => { if (input.files?.[0]) uploadMut.mutate(input.files[0]) }
    input.click()
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Изображения</CardTitle>
          <div className="flex gap-2">
            <button onClick={() => embedMut.mutate()} className="px-3 py-1.5 rounded border text-xs hover:bg-muted flex items-center gap-1">
              <Sparkles size={12} /> Embed
            </button>
            <button onClick={handleUpload} className="px-3 py-1.5 rounded border text-xs hover:bg-muted flex items-center gap-1">
              <Upload size={12} /> Загрузить
            </button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {product?.images?.length ? (
          <div className="flex gap-2 flex-wrap">
            {product.images.map(img => (
              <div key={img.url} className="relative w-20 h-20 rounded border overflow-hidden">
                <img src={img.url} alt={img.alt_text || ''} className="w-full h-full object-cover" />
                {img.is_primary && <Badge className="absolute top-0.5 left-0.5 text-[10px] px-1 py-0">Main</Badge>}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Нет изображений. Сохраните товар, затем загрузите.</p>
        )}
      </CardContent>
    </Card>
  )
}

function PreviewSection({ productId }: { productId: string }) {
  const qc = useQueryClient()
  const { data: product } = useQuery({
    queryKey: ['admin', 'shop', 'product', productId],
    queryFn: () => shopApi.getProduct(productId),
    enabled: !!productId,
  })

  const uploadMut = useMutation({
    mutationFn: (file: File) => shopApi.adminUploadPreview(productId, file),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'shop', 'product', productId] }); toast.success('Превью загружено') },
  })

  const handleUpload = () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.pdf'
    input.onchange = () => { if (input.files?.[0]) uploadMut.mutate(input.files[0]) }
    input.click()
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Ознакомительный отрывок (PDF)</CardTitle>
          <button onClick={handleUpload} disabled={uploadMut.isPending} className="px-3 py-1.5 rounded border text-xs hover:bg-muted flex items-center gap-1">
            <FileText size={12} /> {uploadMut.isPending ? 'Загрузка...' : 'Загрузить PDF'}
          </button>
        </div>
      </CardHeader>
      <CardContent>
        {product?.preview_file_url ? (
          <a href={product.preview_file_url} target="_blank" rel="noopener noreferrer" className="text-sm text-primary hover:underline flex items-center gap-1">
            <FileText size={14} /> Просмотреть загруженный файл
          </a>
        ) : (
          <p className="text-sm text-muted-foreground">Нет ознакомительного файла. Загрузите PDF с оглавлением и отрывками.</p>
        )}
      </CardContent>
    </Card>
  )
}

export default function AdminShopProductForm() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const isEdit = !!id
  const qc = useQueryClient()
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const loadedProductId = useRef<string | null>(null)

  const { data: product } = useQuery({
    queryKey: ['admin', 'shop', 'product', id],
    queryFn: () => shopApi.getProduct(id!),
    enabled: isEdit,
  })

  const { data: categories } = useQuery({
    queryKey: ['admin', 'shop', 'categories'],
    queryFn: shopApi.adminGetCategories,
  })

  if (product && loadedProductId.current !== product.id) {
    loadedProductId.current = product.id
    setForm(fillFormFromProduct(product))
  }

  const saveMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      isEdit ? shopApi.adminUpdateProduct(id!, payload) : shopApi.adminCreateProduct(payload),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['admin', 'shop'] })
      toast.success(isEdit ? 'Товар обновлён' : 'Товар создан')
      if (!isEdit) navigate(`/admin/shop/products/${data.id}/edit`)
    },
  })

  const handleSave = () => {
    if (!form.title || !form.slug || !form.sku || !form.price) {
      toast.error('Заполните обязательные поля')
      return
    }
    saveMut.mutate(buildPayload(form))
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Link to="/admin/shop/products" className="p-2 rounded hover:bg-muted"><ArrowLeft size={18} /></Link>
          <h1 className="text-2xl font-bold">{isEdit ? 'Редактировать товар' : 'Новый товар'}</h1>
        </div>
        <button
          onClick={handleSave}
          disabled={saveMut.isPending}
          className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm flex items-center gap-1 disabled:opacity-50"
        >
          <Save size={14} /> {saveMut.isPending ? 'Сохранение...' : 'Сохранить'}
        </button>
      </div>

      <FormFields form={form} setForm={setForm} categories={(categories || []).map(c => ({ id: c.id, name: c.name }))} />

      <ProPriceCard form={form} setForm={setForm} />

      {isEdit && <ImageSection productId={id!} />}
      {isEdit && <PreviewSection productId={id!} />}
    </div>
  )
}
