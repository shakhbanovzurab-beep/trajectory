import { useQuery } from '@tanstack/react-query'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Skeleton } from '@/src/components/ui/skeleton'
import { Package, ShoppingCart, DollarSign, Clock, Download, Crown, TrendingUp, Users } from 'lucide-react'
import { shopApi, type ShopDashboardData, type ShopAnalyticsData } from '@/src/lib/shopApi'
import { formatPrice } from '@/src/components/shop/PriceDisplay'
import { Link } from 'react-router-dom'

export default function AdminShopDashboard() {
  const { data, isLoading } = useQuery<ShopDashboardData>({
    queryKey: ['admin', 'shop', 'dashboard'],
    queryFn: shopApi.adminDashboard,
    refetchInterval: 30_000,
  })

  const { data: analytics } = useQuery<ShopAnalyticsData>({
    queryKey: ['admin', 'shop', 'analytics', 30],
    queryFn: () => shopApi.adminAnalytics(30),
    refetchInterval: 60_000,
  })

  if (isLoading || !data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map(k => <Skeleton key={k} className="h-32" />)}
        </div>
      </div>
    )
  }

  const cards = [
    { title: 'Товары', value: `${data.active_products} / ${data.total_products}`, icon: Package, sub: 'активных / всего' },
    { title: 'Заказы', value: String(data.total_orders), icon: ShoppingCart, sub: `сегодня: ${data.orders_today}` },
    { title: 'Выручка', value: formatPrice(data.total_revenue), icon: DollarSign, sub: `сегодня: ${formatPrice(data.revenue_today)}` },
    { title: 'Средний чек', value: formatPrice(data.avg_order_value), icon: Clock, sub: `ожидают: ${data.pending_orders}` },
  ]

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Магазин — Дашборд</h1>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map(card => (
          <Card key={card.title}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{card.title}</CardTitle>
              <card.icon size={18} className="text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{card.value}</div>
              <p className="text-xs text-muted-foreground mt-1">{card.sub}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link to="/admin/shop/products">
          <Card className="hover:shadow-md transition-shadow cursor-pointer">
            <CardContent className="p-6 text-center">
              <Package size={32} className="mx-auto mb-2 text-muted-foreground" />
              <p className="font-medium">Управление товарами</p>
            </CardContent>
          </Card>
        </Link>
        <Link to="/admin/shop/orders">
          <Card className="hover:shadow-md transition-shadow cursor-pointer">
            <CardContent className="p-6 text-center">
              <ShoppingCart size={32} className="mx-auto mb-2 text-muted-foreground" />
              <p className="font-medium">Заказы</p>
            </CardContent>
          </Card>
        </Link>
        <Link to="/admin/shop/categories">
          <Card className="hover:shadow-md transition-shadow cursor-pointer">
            <CardContent className="p-6 text-center">
              <Package size={32} className="mx-auto mb-2 text-muted-foreground" />
              <p className="font-medium">Категории</p>
            </CardContent>
          </Card>
        </Link>
        <Link to="/admin/shop/parser">
          <Card className="hover:shadow-md transition-shadow cursor-pointer">
            <CardContent className="p-6 text-center">
              <Download size={32} className="mx-auto mb-2 text-muted-foreground" />
              <p className="font-medium">Парсер книг</p>
            </CardContent>
          </Card>
        </Link>
      </div>

      {analytics && <AnalyticsSection analytics={analytics} />}
    </div>
  )
}

function AnalyticsSection({ analytics }: { analytics: ShopAnalyticsData }) {
  const f = analytics.funnel
  const p = analytics.pro_conversion
  const l = analytics.ltv
  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold">Аналитика магазина (30 дней)</h2>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Воронка view→cart→paid</CardTitle>
            <TrendingUp size={18} className="text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{f.views} / {f.carts} / {f.paid}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {f.view_to_cart_pct}% → {f.cart_to_paid_pct}% (всего {f.view_to_paid_pct}%)
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Pro-конверсия</CardTitle>
            <Crown size={18} className="text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{p.pro_share_pct}%</div>
            <p className="text-xs text-muted-foreground mt-1">
              {p.pro_visitors} из {p.shop_visitors} посетителей — Pro
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">LTV покупателя</CardTitle>
            <Users size={18} className="text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatPrice(l.avg_ltv)}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {l.paying_users} покупателей · итого {formatPrice(l.total_revenue)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Брошенные корзины (7д)</CardTitle>
            <ShoppingCart size={18} className="text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{analytics.abandoned_carts_7d}</div>
            <p className="text-xs text-muted-foreground mt-1">кандидатов на email-ремайндер</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Топ товаров (30 дней)</CardTitle>
        </CardHeader>
        <CardContent>
          {analytics.top_products.length === 0 ? (
            <p className="text-sm text-muted-foreground">Нет продаж за период</p>
          ) : (
            <div className="space-y-2">
              {analytics.top_products.map(p2 => (
                <div key={p2.id} className="flex items-center justify-between py-2 border-b last:border-0 gap-3">
                  <Link to={`/shop/product/${p2.slug}`} className="text-sm font-medium hover:text-primary line-clamp-1 flex-1 min-w-0">
                    {p2.title}
                  </Link>
                  <div className="flex items-center gap-4 text-xs text-muted-foreground whitespace-nowrap">
                    <span>{p2.views} просм.</span>
                    <span>{p2.units} шт.</span>
                    <span className="font-semibold text-foreground">{formatPrice(p2.revenue)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
