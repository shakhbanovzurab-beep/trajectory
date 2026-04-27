import { useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Package, Trash2 } from 'lucide-react'
import { Card, CardContent } from '@/src/components/ui/card'
import { OrderStatusBadge } from '@/src/components/shop/OrderStatusBadge'
import { formatPrice } from '@/src/components/shop/PriceDisplay'
import { shopApi } from '@/src/lib/shopApi'
import { useWsNotifStore } from '@/src/lib/useWebSocket'
import { toast } from 'sonner'

const DELETABLE = new Set(['pending', 'cancelled'])

export default function ShopOrders() {
  const { t, i18n } = useTranslation()
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['shop', 'orders'], queryFn: () => shopApi.getOrders() })

  useEffect(() => {
    useWsNotifStore.getState().resetShop()
    shopApi.markOrdersViewed().catch(() => {})
  }, [])
  const locale = i18n.language === 'en' ? 'en-US' : 'ru-RU'

  const deleteOrder = useMutation({
    mutationFn: (id: string) => shopApi.deleteOrder(id),
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: ['shop', 'orders'] })
      const prev = qc.getQueryData(['shop', 'orders']) as { data: typeof data extends { data: infer T } ? T : never } | undefined
      if (prev) {
        qc.setQueryData(['shop', 'orders'], { ...prev, data: prev.data.filter((o: { id: string }) => o.id !== id) })
      }
      return { prev }
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) qc.setQueryData(['shop', 'orders'], ctx.prev)
      toast.error(t('shop.orderDeleteError'))
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['shop', 'orders'] }),
  })

  if (isLoading) return <div className="animate-pulse space-y-3">{['a', 'b', 'c'].map(k => <div key={k} className="h-24 bg-muted rounded-lg" />)}</div>

  return (
    <div className="space-y-6">
      <h1 className="text-xl sm:text-2xl font-bold">{t('shop.myOrders')}</h1>

      {!data?.data?.length ? (
        <div className="text-center py-16 space-y-4">
          <Package size={48} className="mx-auto text-muted-foreground" />
          <h2 className="text-xl font-semibold">{t('shop.noOrders')}</h2>
          <Link to="/shop" className="inline-block px-6 py-2 rounded-lg bg-primary text-primary-foreground font-medium">
            {t('shop.goToCatalog')}
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {data.data.map(order => (
            <Card key={order.id} className="hover:shadow-md transition-shadow">
              <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                <Link to={`/shop/orders/${order.id}`} className="flex-1 min-w-0">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="font-mono text-sm font-medium">{order.order_number}</span>
                      <OrderStatusBadge status={order.status} />
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {t('shop.product', { count: order.items.length })}
                      {' · '}
                      {order.created_at ? new Date(order.created_at).toLocaleDateString(locale) : ''}
                    </p>
                  </div>
                </Link>
                <div className="flex items-center gap-3 flex-shrink-0">
                  <span className="font-bold">{formatPrice(order.total)}</span>
                  {DELETABLE.has(order.status) && (
                    <button
                      onClick={() => deleteOrder.mutate(order.id)}
                      className="p-2 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                      title={t('shop.deleteOrder')}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
