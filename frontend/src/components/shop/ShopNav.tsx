import { Link, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Heart, ShoppingBag, Package } from 'lucide-react'
import { shopApi } from '@/src/lib/shopApi'
import { useAppStore } from '@/src/lib/store'

const NAV_ITEMS = [
  { path: '/shop/wishlist', labelKey: 'shop.wishlist', icon: Heart, countKey: 'wishlist' as const },
  { path: '/shop/cart', labelKey: 'shop.cart', icon: ShoppingBag, countKey: 'cart' as const },
  { path: '/shop/orders', labelKey: 'shop.orders', icon: Package, countKey: null },
]

export function ShopNav() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const { user } = useAppStore()
  const { data: wishlist } = useQuery({ queryKey: ['shop', 'wishlist'], queryFn: shopApi.getWishlist, enabled: !!user })
  const { data: cart } = useQuery({ queryKey: ['shop', 'cart'], queryFn: shopApi.getCart, enabled: !!user })

  const counts = {
    wishlist: wishlist?.length || 0,
    cart: cart?.item_count || 0,
  }

  return (
    <div className="flex items-center gap-1">
      {NAV_ITEMS.map(item => {
        const active = pathname === item.path
        const count = item.countKey ? counts[item.countKey] : 0
        const Icon = item.icon
        return (
          <Link
            key={item.path}
            to={item.path}
            className={`relative flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm transition-colors ${active ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground hover:text-foreground hover:bg-muted'}`}
          >
            <Icon size={16} />
            <span className="hidden sm:inline">{t(item.labelKey)}</span>
            {count > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] flex items-center justify-center rounded-full bg-primary text-primary-foreground text-[10px] font-bold px-1">
                {count}
              </span>
            )}
          </Link>
        )
      })}
    </div>
  )
}
