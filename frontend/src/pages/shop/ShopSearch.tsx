import { useSearchParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Input } from '@/src/components/ui/input'
import { ProductGrid } from '@/src/components/shop/ProductGrid'
import { shopApi, effectivePrice, type Cart, type ShopProduct } from '@/src/lib/shopApi'
import { useShopStore } from '@/src/lib/shopStore'
import { useAppStore } from '@/src/lib/store'
import { isProUser } from '@/src/components/ProGate'
export default function ShopSearch() {
  const { t } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  const query = searchParams.get('q') || ''
  const [input, setInput] = useState(query)
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { setCartOpen } = useShopStore()
  const { user } = useAppStore()
  const isLoggedIn = !!user
  const isPro = isProUser(user)

  const { data, isLoading } = useQuery({
    queryKey: ['shop', 'search', query],
    queryFn: () => shopApi.getProducts({ q: query || undefined, limit: 40 }),
  })

  const { data: wishlist } = useQuery({ queryKey: ['shop', 'wishlist'], queryFn: shopApi.getWishlist, enabled: isLoggedIn })
  const wishlistIds = new Set((wishlist || []).map(w => w.product_id))

  const addToCart = useMutation({
    mutationFn: (p: ShopProduct) => {
      if (!isLoggedIn) { navigate('/login'); return Promise.reject(new Error('login_required')) }
      return shopApi.addToCart(p.id)
    },
    onMutate: async (p: ShopProduct) => {
      if (!isLoggedIn) return { prev: undefined }
      await qc.cancelQueries({ queryKey: ['shop', 'cart'] })
      const prev = qc.getQueryData<Cart>(['shop', 'cart'])
      const imgUrl = p.images?.find(i => i.is_primary)?.url || p.images?.[0]?.url || null
      const ep = effectivePrice(p, isPro)
      const item = { id: -Date.now(), product_id: p.id, product_title: p.title, product_slug: p.slug, product_price: ep, product_image_url: imgUrl, quantity: 1, total: ep }
      if (prev) {
        const existing = prev.items.find(i => i.product_id === p.id)
        const items = existing
          ? prev.items.map(i => i.product_id === p.id ? { ...i, quantity: i.quantity + 1, total: i.product_price * (i.quantity + 1) } : i)
          : [...prev.items, item]
        qc.setQueryData<Cart>(['shop', 'cart'], { items, subtotal: items.reduce((s, i) => s + i.total, 0), item_count: items.reduce((s, i) => s + i.quantity, 0) })
      } else {
        qc.setQueryData<Cart>(['shop', 'cart'], { items: [item], subtotal: ep, item_count: 1 })
      }
      setCartOpen(true)
      return { prev }
    },
    onError: (_err, _p, ctx) => { if (ctx?.prev) qc.setQueryData(['shop', 'cart'], ctx.prev) },
    onSettled: () => qc.invalidateQueries({ queryKey: ['shop', 'cart'] }),
  })

  const toggleWishlist = useMutation({
    mutationFn: (id: string) => {
      if (!isLoggedIn) { navigate('/login'); return Promise.reject(new Error('login_required')) }
      return wishlistIds.has(id) ? shopApi.removeFromWishlist(id) : shopApi.addToWishlist(id)
    },
    onMutate: async (id: string) => {
      if (!isLoggedIn) return { prev: undefined }
      await qc.cancelQueries({ queryKey: ['shop', 'wishlist'] })
      const prev = qc.getQueryData(['shop', 'wishlist']) as typeof wishlist
      if (wishlistIds.has(id)) {
        qc.setQueryData(['shop', 'wishlist'], (prev || []).filter(w => w.product_id !== id))
      } else {
        qc.setQueryData(['shop', 'wishlist'], [...(prev || []), { id: 0, product_id: id, product_title: '', product_slug: '', product_price: 0, product_image_url: null, notify_price_drop: false, added_at: null }])
      }
      return { prev }
    },
    onError: (_err, _id, ctx) => { if (ctx?.prev) qc.setQueryData(['shop', 'wishlist'], ctx.prev) },
    onSettled: () => qc.invalidateQueries({ queryKey: ['shop', 'wishlist'] }),
  })

  const handleSearch = () => {
    if (input.trim()) {
      setSearchParams({ q: input.trim() })
    } else {
      setSearchParams({})
    }
  }

  return (
    <div className="space-y-6">
      <div className="relative max-w-lg">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleSearch()}
          placeholder={t('shop.searchProducts')}
          className="pl-9"
        />
      </div>

      <p className="text-muted-foreground">
        {query ? t('shop.searchResults', { query }) : t('shop.allProducts')} ({data?.total || 0})
      </p>

      {isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {['a', 'b', 'c', 'd'].map(k => <div key={k} className="h-72 bg-muted rounded-lg animate-pulse" />)}
        </div>
      ) : (
        <ProductGrid
          products={data?.data || []}
          onAddToCart={p => addToCart.mutate(p)}
          onToggleWishlist={id => toggleWishlist.mutate(id)}
          wishlistIds={wishlistIds}
        />
      )}
    </div>
  )
}
