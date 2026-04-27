import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Plus, Trash2, Tag } from 'lucide-react'
import { Card, CardContent } from '@/src/components/ui/card'
import { Input } from '@/src/components/ui/input'
import { Badge } from '@/src/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/src/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/src/components/ui/select'
import { Checkbox } from '@/src/components/ui/checkbox'
import { shopApi } from '@/src/lib/shopApi'
import { formatPrice } from '@/src/components/shop/PriceDisplay'
import { toast } from 'sonner'

interface PromoForm {
  code: string; discount_type: string; discount_value: string
  min_order_amount: string; max_uses: string
  valid_from: string; valid_until: string; is_active: boolean
}

const EMPTY_FORM: PromoForm = {
  code: '', discount_type: 'percent', discount_value: '',
  min_order_amount: '', max_uses: '',
  valid_from: '', valid_until: '', is_active: true,
}

export default function AdminShopPromos() {
  const qc = useQueryClient()
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState<PromoForm>(EMPTY_FORM)

  const { data: promos, isLoading } = useQuery({
    queryKey: ['admin', 'shop', 'promos'],
    queryFn: shopApi.adminGetPromos,
  })

  const createMut = useMutation({
    mutationFn: () => shopApi.adminCreatePromo({
      code: form.code.toUpperCase(),
      discount_type: form.discount_type,
      discount_value: Number(form.discount_value),
      min_order_amount: form.min_order_amount ? Number(form.min_order_amount) : null,
      max_uses: form.max_uses ? Number(form.max_uses) : null,
      valid_from: form.valid_from || null,
      valid_until: form.valid_until || null,
      is_active: form.is_active,
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'shop', 'promos'] }); setCreating(false); toast.success('Промокод создан') },
  })

  const deleteMut = useMutation({
    mutationFn: (id: number) => shopApi.adminDeletePromo(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'shop', 'promos'] }); toast.success('Удалено') },
  })

  const set = (k: keyof PromoForm, v: string | boolean) => setForm(f => ({ ...f, [k]: v }))

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Промокоды</h1>
        <button onClick={() => { setForm(EMPTY_FORM); setCreating(true) }} className="px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm flex items-center gap-1">
          <Plus size={14} /> Добавить
        </button>
      </div>

      {isLoading ? (
        <div className="space-y-2">{['a', 'b', 'c'].map(k => <div key={k} className="h-14 bg-muted rounded animate-pulse" />)}</div>
      ) : (
        <div className="space-y-2">
          {promos?.map(promo => (
            <Card key={promo.id}>
              <CardContent className="p-4 flex items-center gap-4">
                <Tag size={16} className="text-muted-foreground" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-medium">{promo.code}</span>
                    <Badge variant={promo.is_active ? 'default' : 'destructive'}>
                      {promo.is_active ? 'Активен' : 'Неактивен'}
                    </Badge>
                  </div>
                  <div className="text-sm text-muted-foreground mt-0.5">
                    {promo.discount_type === 'percent' ? `${promo.discount_value}%` : formatPrice(promo.discount_value)}
                    {' · '}Использований: {promo.used_count}
                  </div>
                </div>
                <button
                  onClick={() => { if (confirm('Удалить промокод?')) deleteMut.mutate(promo.id) }}
                  className="p-2 rounded text-destructive hover:bg-destructive/10"
                >
                  <Trash2 size={16} />
                </button>
              </CardContent>
            </Card>
          ))}
          {!promos?.length && <p className="text-muted-foreground text-center py-8">Нет промокодов</p>}
        </div>
      )}

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader><DialogTitle>Новый промокод</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div><label htmlFor="promo_code" className="text-sm font-medium">Код *</label><Input id="promo_code" value={form.code} onChange={e => set('code', e.target.value)} placeholder="WELCOME10" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="text-sm font-medium">Тип скидки</span>
                <Select value={form.discount_type} onValueChange={v => set('discount_type', v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="percent">Процент</SelectItem>
                    <SelectItem value="fixed">Фиксированная (коп.)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div><label htmlFor="promo_val" className="text-sm font-medium">Значение *</label><Input id="promo_val" type="number" value={form.discount_value} onChange={e => set('discount_value', e.target.value)} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label htmlFor="promo_min" className="text-sm font-medium">Мин. сумма (коп.)</label><Input id="promo_min" type="number" value={form.min_order_amount} onChange={e => set('min_order_amount', e.target.value)} /></div>
              <div><label htmlFor="promo_max" className="text-sm font-medium">Макс. использований</label><Input id="promo_max" type="number" value={form.max_uses} onChange={e => set('max_uses', e.target.value)} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label htmlFor="promo_from" className="text-sm font-medium">Действует с</label><Input id="promo_from" type="date" value={form.valid_from} onChange={e => set('valid_from', e.target.value)} /></div>
              <div><label htmlFor="promo_until" className="text-sm font-medium">Действует до</label><Input id="promo_until" type="date" value={form.valid_until} onChange={e => set('valid_until', e.target.value)} /></div>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <Checkbox id="promo_active" checked={form.is_active} onCheckedChange={v => set('is_active', !!v)} />
              <label htmlFor="promo_active">Активен</label>
            </div>
          </div>
          <DialogFooter>
            <button onClick={() => setCreating(false)} className="px-4 py-2 rounded border text-sm hover:bg-muted">Отмена</button>
            <button onClick={() => createMut.mutate()} disabled={createMut.isPending} className="px-4 py-2 rounded bg-primary text-primary-foreground text-sm disabled:opacity-50">
              Создать
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
