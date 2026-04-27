import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Package, Truck, CreditCard } from 'lucide-react'
import { Card, CardContent } from '@/src/components/ui/card'
import { Input } from '@/src/components/ui/input'
import { Badge } from '@/src/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/src/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/src/components/ui/dialog'
import { formatPrice } from '@/src/components/shop/PriceDisplay'
import { OrderStatusBadge } from '@/src/components/shop/OrderStatusBadge'
import { shopApi, ShopOrder } from '@/src/lib/shopApi'
import { toast } from 'sonner'

const STATUS_OPTIONS = [
  { value: 'pending', label: 'Ожидает' },
  { value: 'paid', label: 'Оплачен' },
  { value: 'processing', label: 'В обработке' },
  { value: 'shipped', label: 'Отправлен' },
  { value: 'delivered', label: 'Доставлен' },
  { value: 'cancelled', label: 'Отменён' },
  { value: 'refunded', label: 'Возврат' },
]

function OrderRow({ order, onManage }: { order: ShopOrder; onManage: (o: ShopOrder) => void }) {
  const date = order.created_at ? new Date(order.created_at).toLocaleDateString('ru') : '—'
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-sm font-medium">{order.order_number}</span>
              <OrderStatusBadge status={order.status} />
              <Badge variant="outline" className="text-xs">
                <CreditCard size={10} className="mr-1" />
                {order.payment_status}
              </Badge>
            </div>
            <div className="flex gap-3 text-sm text-muted-foreground mt-1">
              <span>{date}</span>
              <span>{order.items?.length || 0} поз.</span>
              <span className="font-medium text-foreground">{formatPrice(order.total)}</span>
            </div>
          </div>
          <button onClick={() => onManage(order)} className="px-3 py-1.5 rounded border text-sm hover:bg-muted">
            Управление
          </button>
        </div>
      </CardContent>
    </Card>
  )
}

function OrderManageDialog({ order, open, onClose }: { order: ShopOrder | null; open: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const [status, setStatus] = useState(order?.status || 'pending')
  const [tracking, setTracking] = useState(order?.tracking_number || '')
  const [trackingUrl, setTrackingUrl] = useState(order?.tracking_url || '')

  const updateMut = useMutation({
    mutationFn: () => shopApi.adminUpdateOrder(order!.id, {
      status, tracking_number: tracking || undefined, tracking_url: trackingUrl || undefined,
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'shop', 'orders'] }); onClose(); toast.success('Заказ обновлён') },
  })

  if (!order) return null

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Заказ {order.order_number}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="border rounded p-3 space-y-1">
            {order.items?.map(item => (
              <div key={item.id} className="flex justify-between text-sm">
                <span>{item.product_title} x{item.quantity}</span>
                <span>{formatPrice(item.total_price)}</span>
              </div>
            ))}
            <div className="border-t pt-1 flex justify-between font-medium">
              <span>Итого</span><span>{formatPrice(order.total)}</span>
            </div>
          </div>

          <div>
            <span className="text-sm font-medium">Статус</span>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label htmlFor="ord_track" className="text-sm font-medium">Трек-номер</label>
            <Input id="ord_track" value={tracking} onChange={e => setTracking(e.target.value)} placeholder="RR123456789RU" />
          </div>

          <div>
            <label htmlFor="ord_url" className="text-sm font-medium">Ссылка отслеживания</label>
            <Input id="ord_url" value={trackingUrl} onChange={e => setTrackingUrl(e.target.value)} placeholder="https://..." />
          </div>
        </div>
        <DialogFooter>
          <button onClick={onClose} className="px-4 py-2 rounded border text-sm hover:bg-muted">Отмена</button>
          <button onClick={() => updateMut.mutate()} disabled={updateMut.isPending} className="px-4 py-2 rounded bg-primary text-primary-foreground text-sm disabled:opacity-50">
            Сохранить
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function AdminShopOrders() {
  const [page, setPage] = useState(1)
  const [statusFilter, setStatusFilter] = useState('')
  const [managing, setManaging] = useState<ShopOrder | null>(null)

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'shop', 'orders', page, statusFilter],
    queryFn: () => shopApi.adminGetOrders(page, 20, statusFilter || undefined),
  })

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold">Заказы</h1>
        <Select value={statusFilter} onValueChange={v => { setStatusFilter(v === 'all' ? '' : v); setPage(1) }}>
          <SelectTrigger className="w-44"><SelectValue placeholder="Все статусы" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Все статусы</SelectItem>
            {STATUS_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="space-y-2">{['a', 'b', 'c'].map(k => <div key={k} className="h-20 bg-muted rounded animate-pulse" />)}</div>
      ) : (
        <div className="space-y-2">
          {data?.data?.map(order => <OrderRow key={order.id} order={order} onManage={setManaging} />)}
          {!data?.data?.length && <p className="text-muted-foreground text-center py-8">Нет заказов</p>}

          {data && data.total > 20 && (
            <div className="flex justify-center gap-2 pt-4">
              {Array.from({ length: Math.ceil(data.total / 20) }, (_, idx) => {
                const pageNum = idx + 1
                return (
                  <button key={`page-${pageNum}`} onClick={() => setPage(() => pageNum)} className={`w-8 h-8 rounded text-sm ${page === pageNum ? 'bg-primary text-primary-foreground' : 'border hover:bg-muted'}`}>
                    {pageNum}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      <OrderManageDialog order={managing} open={!!managing} onClose={() => setManaging(null)} />
    </div>
  )
}
