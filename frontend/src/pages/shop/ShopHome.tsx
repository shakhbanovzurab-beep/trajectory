import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight, TrendingUp, Clock, Sparkles } from 'lucide-react'
import { ProductGrid } from '@/src/components/shop/ProductGrid'
import { ProductCarousel } from '@/src/components/shop/ProductCarousel'
import { SeoHead } from '@/src/components/shop/SeoHead'
import { ProUpsellBanner } from '@/src/components/shop/ProUpsellBanner'
import { shopApi, effectivePrice, type Cart, type ShopProduct } from '@/src/lib/shopApi'
import { useShopStore } from '@/src/lib/shopStore'
import { useAppStore } from '@/src/lib/store'
import { isProUser } from '@/src/components/ProGate'

export default function ShopHome() {
  const { t, i18n } = useTranslation()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { setCartOpen } = useShopStore()
  const { user } = useAppStore()
  const isPro = isProUser(user)
  const isLoggedIn = !!user

  const { data: featured, isLoading: l1 } = useQuery({ queryKey: ['shop', 'featured'], queryFn: shopApi.getFeatured })
  const { data: newProducts, isLoading: l2 } = useQuery({ queryKey: ['shop', 'new'], queryFn: shopApi.getNew })
  const { data: categories, isLoading: l3 } = useQuery({ queryKey: ['shop', 'categories'], queryFn: shopApi.getCategories })
  const { data: wishlist } = useQuery({ queryKey: ['shop', 'wishlist'], queryFn: shopApi.getWishlist, enabled: isLoggedIn })
  const { data: recommended, isLoading: l4 } = useQuery({
    queryKey: ['shop', 'recommendations'],
    queryFn: () => shopApi.getRecommendations(12),
    retry: false,
    enabled: isLoggedIn,
  })
  const { data: trending, isLoading: l5 } = useQuery({
    queryKey: ['shop', 'trending'],
    queryFn: () => shopApi.getTrending(12),
    retry: false,
  })
  const { data: recentlyViewed } = useQuery({
    queryKey: ['shop', 'recently-viewed'],
    queryFn: () => shopApi.getRecentlyViewed(12),
    retry: false,
    enabled: isLoggedIn,
  })

  const loading = l1 || l2 || l3 || l4 || l5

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

  const catName = (cat: { name: string; name_en: string | null }) =>
    (i18n.language === 'en' && cat.name_en) ? cat.name_en : cat.name

  const carouselProps = {
    onAddToCart: (p: ShopProduct) => addToCart.mutate(p),
    onToggleWishlist: (id: string) => toggleWishlist.mutate(id),
    wishlistIds,
  }

  if (loading) {
    return (
      <div className="space-y-6 sm:space-y-8 animate-pulse">
        <div className="flex gap-2">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-9 w-24 rounded-full bg-muted" />)}</div>
        <div className="h-6 w-48 bg-muted rounded" />
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="aspect-[3/5] bg-muted rounded-lg" />)}</div>
      </div>
    )
  }

  const isRu = i18n.language === 'ru'
  const seoTitle = isRu ? 'Магазин Datrix — книги по закупочной цене для Pro' : 'Datrix Shop — books at wholesale for Pro'
  const seoDesc = isRu
    ? 'Книги по IT, дата-сайенсу и продуктовой разработке по закупочной цене — для подписчиков Datrix Pro.'
    : 'IT, data science and product books at wholesale price for Datrix Pro subscribers.'

  return (
    <div className="space-y-6 sm:space-y-8">
      <SeoHead title={seoTitle} description={seoDesc} type="website" />
      <ProUpsellBanner variant="product" />
      {categories && categories.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <Link
            to="/shop/search"
            className="px-3 py-1.5 sm:px-4 sm:py-2 rounded-full border bg-primary text-primary-foreground text-xs sm:text-sm"
          >
            {t('shop.allProducts')}
          </Link>
          {categories.map(cat => (
            <Link
              key={cat.id}
              to={`/shop/category/${cat.slug}`}
              className="px-3 py-1.5 sm:px-4 sm:py-2 rounded-full border hover:bg-muted transition-colors text-xs sm:text-sm"
            >
              {catName(cat)}
            </Link>
          ))}
        </div>
      )}

      {newProducts && newProducts.length > 0 && (
        <section>
          <h2 className="text-lg sm:text-xl font-semibold mb-4">{t('shop.newArrivals')}</h2>
          <ProductGrid
            products={newProducts}
            onAddToCart={p => addToCart.mutate(p)}
            onToggleWishlist={id => toggleWishlist.mutate(id)}
            wishlistIds={wishlistIds}
          />
        </section>
      )}

      {featured && featured.length > 0 && (
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg sm:text-xl font-semibold">{t('shop.featured')}</h2>
            <Link to="/shop/search" className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1">
              {t('shop.allProducts')} <ArrowRight size={14} />
            </Link>
          </div>
          <ProductGrid
            products={featured}
            onAddToCart={p => addToCart.mutate(p)}
            onToggleWishlist={id => toggleWishlist.mutate(id)}
            wishlistIds={wishlistIds}
          />
        </section>
      )}

      {recommended && recommended.length > 0 && (
        <RecommendationSection
          icon={<Sparkles size={20} className="text-amber-500" />}
          title={t('shop.recommendedForYou')}
          products={recommended}
          {...carouselProps}
        />
      )}

      {trending && trending.length > 0 && (
        <RecommendationSection
          icon={<TrendingUp size={20} className="text-rose-500" />}
          title={t('shop.trending')}
          products={trending}
          {...carouselProps}
        />
      )}

      {recentlyViewed && recentlyViewed.length > 0 && (
        <RecommendationSection
          icon={<Clock size={20} className="text-blue-500" />}
          title={t('shop.recentlyViewed')}
          products={recentlyViewed}
          {...carouselProps}
        />
      )}
    </div>
  )
}

function RecommendationSection({ icon, title, products, onAddToCart, onToggleWishlist, wishlistIds }: {
  icon: React.ReactNode
  title: string
  products: ShopProduct[]
  onAddToCart: (p: ShopProduct) => void
  onToggleWishlist: (id: string) => void
  wishlistIds: Set<string>
}) {
  return (
    <section>
      <div className="flex items-center gap-2 mb-4">
        {icon}
        <h2 className="text-lg sm:text-xl font-semibold">{title}</h2>
      </div>
      <ProductCarousel
        products={products}
        onAddToCart={onAddToCart}
        onToggleWishlist={onToggleWishlist}
        wishlistIds={wishlistIds}
      />
    </section>
  )
}
