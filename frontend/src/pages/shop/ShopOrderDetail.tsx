import { useReducer } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, CreditCard, Download, FileText, Trash2, XCircle, Truck } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent } from '@/src/components/ui/card'
import { Input } from '@/src/components/ui/input'
import { PhoneInput } from '@/src/components/ui/phone-input'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
  DialogDescription, DialogFooter,
} from '@/src/components/ui/dialog'
import { OrderStatusBadge } from '@/src/components/shop/OrderStatusBadge'
import { PvzMapPicker } from '@/src/components/shop/PvzMapPicker'
import { formatPrice } from '@/src/components/shop/PriceDisplay'
import { shopApi, type PickupPoint } from '@/src/lib/shopApi'
import { useAppStore } from '@/src/lib/store'
import { isValidPhone } from '@/src/lib/utils'

const CANCELLABLE = new Set(['pending', 'paid'])
const DELETABLE = new Set(['pending', 'cancelled'])

interface UiState {
  confirmCancel: boolean
  confirmDelete: boolean
  selectedPoint: PickupPoint | null
  recipientName: string
  recipientPhone: string
}

type UiAction =
  | { type: 'SET_CONFIRM_CANCEL'; value: boolean }
  | { type: 'SET_CONFIRM_DELETE'; value: boolean }
  | { type: 'SET_POINT'; value: PickupPoint | null }
  | { type: 'SET_NAME'; value: string }
  | { type: 'SET_PHONE'; value: string }

function uiReducer(state: UiState, action: UiAction): UiState {
  switch (action.type) {
    case 'SET_CONFIRM_CANCEL': return { ...state, confirmCancel: action.value }
    case 'SET_CONFIRM_DELETE': return { ...state, confirmDelete: action.value }
    case 'SET_POINT': return { ...state, selectedPoint: action.value }
    case 'SET_NAME': return { ...state, recipientName: action.value }
    case 'SET_PHONE': return { ...state, recipientPhone: action.value }
  }
}

export default function ShopOrderDetail() {
  const { t, i18n } = useTranslation()
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { user } = useAppStore()
  const locale = i18n.language === 'en' ? 'en-US' : 'ru-RU'
  const [ui, dispatch] = useReducer(uiReducer, {
    confirmCancel: false, confirmDelete: false,
    selectedPoint: null, recipientName: user?.name || '', recipientPhone: '',
  })
  const { confirmCancel, confirmDelete, selectedPoint, recipientName, recipientPhone } = ui

  const { data: order, isLoading } = useQuery({
    queryKey: ['shop', 'order', id],
    queryFn: () => shopApi.getOrder(id!),
    enabled: !!id,
  })

  const { data: geo } = useQuery({
    queryKey: ['delivery', 'geo'],
    queryFn: shopApi.geolocateIp,
    staleTime: 30 * 60 * 1000,
  })

  const updateOrder = useMutation({
    mutationFn: (data: { notes: string; shipping_method: string }) =>
      shopApi.updateOrder(id!, data),
    onSuccess: (updated) => {
      qc.setQueryData(['shop', 'order', id], updated)
      qc.invalidateQueries({ queryKey: ['shop', 'orders'] })
    },
  })

  const payOrder = useMutation({
    mutationFn: async () => {
      if (needsDelivery && selectedPoint) {
        const notes = `ПВЗ: ${selectedPoint.name} | ${selectedPoint.address} | Получатель: ${recipientName}, ${recipientPhone}`
        await shopApi.updateOrder(id!, { notes, shipping_method: selectedPoint.provider })
      }
      return shopApi.payOrder(id!)
    },
    onSuccess: async (data) => {
      qc.invalidateQueries({ queryKey: ['shop', 'order', id] })
      const { safeRedirect } = await import('@/src/lib/utils')
      safeRedirect(data.payment_url)
    },
    onError: () => toast.error(t('shop.paymentError')),
  })

  const cancelOrder = useMutation({
    mutationFn: () => shopApi.cancelOrder(id!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['shop', 'order', id] })
      qc.invalidateQueries({ queryKey: ['shop', 'orders'] })
      dispatch({ type: 'SET_CONFIRM_CANCEL', value: false })
      toast.success(t('shop.orderCancelled'))
    },
    onError: () => {
      dispatch({ type: 'SET_CONFIRM_CANCEL', value: false })
      toast.error(t('shop.orderCancelError'))
    },
  })

  const deleteOrder = useMutation({
    mutationFn: () => shopApi.deleteOrder(id!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['shop', 'orders'] })
      toast.success(t('shop.orderDeleted'))
      navigate('/shop/orders')
    },
    onError: () => {
      dispatch({ type: 'SET_CONFIRM_DELETE', value: false })
      toast.error(t('shop.orderDeleteError'))
    },
  })

  const downloadInvoice = async () => {
    try {
      const blob = await shopApi.downloadInvoice(id!)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `invoice-${order?.order_number}.pdf`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch {
      toast.error(t('shop.invoiceError'))
    }
  }

  const downloadItem = async (itemId: number) => {
    try {
      const res = await shopApi.downloadOrderItem(id!, itemId)
      window.open(res.url, '_blank', 'noopener,noreferrer')
    } catch {
      toast.error(t('shop.downloadError'))
    }
  }

  if (isLoading) return <div className="animate-pulse h-64 bg-muted rounded-lg" />
  if (!order) return <div className="text-center py-12 text-muted-foreground">{t('shop.orderNotFound')}</div>

  const canCancel = CANCELLABLE.has(order.status)
  const canDelete = DELETABLE.has(order.status)
  const isCancelled = order.status === 'cancelled'
  const needsDelivery = order.status === 'pending' && order.payment_status === 'pending' && !order.notes
  const city = geo?.city || 'Москва'
  const lat = geo?.lat || 55.7558
  const lng = geo?.lng || 37.6173
  const phoneValid = isValidPhone(recipientPhone)
  const showPhoneError = needsDelivery && recipientPhone.length > 0 && !phoneValid
  const deliveryReady = !needsDelivery || (!!selectedPoint && !!recipientName.trim() && phoneValid)

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <Link to="/shop/orders" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft size={16} /> {t('shop.myOrders')}
      </Link>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold">{t('shop.orderTitle', { number: order.order_number })}</h1>
          <p className="text-sm text-muted-foreground">
            {order.created_at ? new Date(order.created_at).toLocaleString(locale) : ''}
          </p>
        </div>
        <OrderStatusBadge status={order.status} />
      </div>

      {isCancelled && (
        <Card className="border-destructive/50 bg-destructive/5">
          <CardContent className="p-4 sm:p-5 flex items-start gap-3">
            <XCircle className="text-destructive flex-shrink-0 mt-0.5" size={20} />
            <div className="text-sm">
              <p className="font-medium">{t('shop.orderCancelledTitle')}</p>
              <p className="text-muted-foreground mt-0.5">{t('shop.orderCancelledDesc')}</p>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-4 sm:p-6 space-y-3">
          <h3 className="font-semibold">{t('shop.items')}</h3>
          {order.items.map(item => (
            <div key={item.id} className="flex items-center justify-between gap-3 text-sm py-2 border-b last:border-0">
              <div className="min-w-0 flex-1">
                <span>{item.product_title}</span>
                <span className="text-muted-foreground"> x{item.quantity}</span>
              </div>
              {order.payment_status === 'paid' && item.has_download && (
                <button
                  onClick={() => downloadItem(item.id)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border text-xs hover:bg-muted"
                  title={t('shop.download')}
                >
                  <Download size={14} /> {t('shop.download')}
                </button>
              )}
              <span className="font-medium">{formatPrice(item.total_price)}</span>
            </div>
          ))}
        </CardContent>
      </Card>

      {needsDelivery && (
        <Card>
          <CardContent className="p-4 sm:p-6 space-y-4">
            <h3 className="font-semibold">{t('shop.recipient')}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="rcpt-name" className="text-sm font-medium">{t('shop.fullName')}</label>
                <Input id="rcpt-name" value={recipientName} onChange={e => dispatch({ type: 'SET_NAME', value: e.target.value })} placeholder={t('shop.namePlaceholder')} />
              </div>
              <div>
                <label htmlFor="rcpt-phone" className="text-sm font-medium">{t('shop.phone')}</label>
                <PhoneInput
                  id="rcpt-phone"
                  value={recipientPhone}
                  onChange={v => dispatch({ type: 'SET_PHONE', value: v })}
                  placeholder={t('shop.phonePlaceholder')}
                  invalid={showPhoneError}
                />
                {showPhoneError && (
                  <p className="text-xs text-destructive mt-1">{t('shop.phoneInvalid')}</p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {needsDelivery && (
        <Card>
          <CardContent className="p-4 sm:p-6 space-y-4">
            <h3 className="font-semibold flex items-center gap-2">
              <Truck size={16} /> {t('shop.pickupPoint', { city })}
            </h3>
            <PvzMapPicker
              onSelect={p => dispatch({ type: 'SET_POINT', value: p })}
              selected={selectedPoint}
              city={city}
              lat={lat}
              lng={lng}
            />
            {selectedPoint && (
              <div className="p-3 rounded-lg border-2 border-primary bg-primary/5 space-y-1">
                <p className="text-sm font-medium">{selectedPoint.name}</p>
                <p className="text-xs text-muted-foreground">{selectedPoint.address}</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {order.notes && (
        <Card>
          <CardContent className="p-4 sm:p-6">
            <h3 className="font-semibold mb-2">{t('shop.deliveryInfo')}</h3>
            <p className="text-sm text-muted-foreground whitespace-pre-wrap">{order.notes}</p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-4 sm:p-6 space-y-2">
          <div className="flex justify-between text-sm">
            <span>{t('shop.subtotal')}</span><span>{formatPrice(order.subtotal)}</span>
          </div>
          {order.discount_amount > 0 && (
            <div className="flex justify-between text-sm text-green-600">
              <span>{t('shop.discount')}</span><span>-{formatPrice(order.discount_amount)}</span>
            </div>
          )}
          {order.shipping_cost > 0 && (
            <div className="flex justify-between text-sm">
              <span>{t('shop.shipping')}</span><span>{formatPrice(order.shipping_cost)}</span>
            </div>
          )}
          <div className="flex justify-between text-lg font-bold border-t pt-2">
            <span>{t('shop.total')}</span><span>{formatPrice(order.total)}</span>
          </div>
        </CardContent>
      </Card>

      {order.tracking_number && (
        <Card>
          <CardContent className="p-4 sm:p-6">
            <h3 className="font-semibold mb-2">{t('shop.delivery')}</h3>
            <p className="text-sm">{t('shop.trackingNumber')} <span className="font-mono">{order.tracking_number}</span></p>
            {order.tracking_url && (
              <a href={order.tracking_url} target="_blank" rel="noopener noreferrer" className="text-sm text-primary hover:underline">
                {t('shop.track')}
              </a>
            )}
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap gap-3">
        {order.payment_status === 'paid' && (
          <button
            onClick={downloadInvoice}
            className="px-5 py-3 rounded-lg border font-medium hover:bg-muted inline-flex items-center gap-2"
          >
            <FileText size={16} /> {t('shop.downloadInvoice')}
          </button>
        )}
        {order.payment_status === 'pending' && !isCancelled && (
          <button
            onClick={() => payOrder.mutate()}
            disabled={payOrder.isPending || !deliveryReady}
            className="flex-1 py-3 rounded-lg bg-primary text-primary-foreground font-medium hover:bg-primary/90 flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <CreditCard size={18} /> {deliveryReady ? t('shop.pay') : t('shop.selectPvzAndFill')}
          </button>
        )}
        {canCancel && (
          <button
            onClick={() => dispatch({ type: 'SET_CONFIRM_CANCEL', value: true })}
            disabled={cancelOrder.isPending}
            className="px-6 py-3 rounded-lg border text-destructive font-medium hover:bg-destructive/10"
          >
            {t('shop.cancel')}
          </button>
        )}
        {canDelete && !canCancel && (
          <button
            onClick={() => dispatch({ type: 'SET_CONFIRM_DELETE', value: true })}
            disabled={deleteOrder.isPending}
            className="px-6 py-3 rounded-lg border text-muted-foreground font-medium hover:bg-destructive/10 hover:text-destructive flex items-center gap-2"
          >
            <Trash2 size={16} /> {t('shop.deleteOrder')}
          </button>
        )}
      </div>

      <Dialog open={confirmCancel} onOpenChange={v => dispatch({ type: 'SET_CONFIRM_CANCEL', value: v })}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('shop.cancelOrderTitle')}</DialogTitle>
            <DialogDescription>{t('shop.cancelOrderDesc')}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <button
              onClick={() => dispatch({ type: 'SET_CONFIRM_CANCEL', value: false })}
              className="px-4 py-2 rounded-lg border font-medium hover:bg-muted"
            >
              {t('shop.keepOrder')}
            </button>
            <button
              onClick={() => cancelOrder.mutate()}
              disabled={cancelOrder.isPending}
              className="px-4 py-2 rounded-lg bg-destructive text-destructive-foreground font-medium hover:bg-destructive/90 disabled:opacity-60"
            >
              {t('shop.confirmCancel')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmDelete} onOpenChange={v => dispatch({ type: 'SET_CONFIRM_DELETE', value: v })}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('shop.deleteOrderTitle')}</DialogTitle>
            <DialogDescription>{t('shop.deleteOrderDesc')}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <button
              onClick={() => dispatch({ type: 'SET_CONFIRM_DELETE', value: false })}
              className="px-4 py-2 rounded-lg border font-medium hover:bg-muted"
            >
              {t('shop.keepOrder')}
            </button>
            <button
              onClick={() => deleteOrder.mutate()}
              disabled={deleteOrder.isPending}
              className="px-4 py-2 rounded-lg bg-destructive text-destructive-foreground font-medium hover:bg-destructive/90 disabled:opacity-60"
            >
              {t('shop.confirmDelete')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
