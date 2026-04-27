import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { ShoppingCart, ChevronLeft, FileText, Trash2, ThumbsUp, ThumbsDown } from 'lucide-react'
import { useReducer, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Card, CardContent } from '@/src/components/ui/card'
import { Badge } from '@/src/components/ui/badge'
import { PriceDisplay } from '@/src/components/shop/PriceDisplay'
import { StarRating, StarRatingInput } from '@/src/components/shop/StarRating'
import { ProductCarousel } from '@/src/components/shop/ProductCarousel'
import { SeoHead } from '@/src/components/shop/SeoHead'
import { Breadcrumbs, breadcrumbJsonLd } from '@/src/components/shop/Breadcrumbs'
import { shopApi, effectivePrice, type ProductReview, type Cart } from '@/src/lib/shopApi'
import { useShopStore } from '@/src/lib/shopStore'
import { useAppStore } from '@/src/lib/store'
import { isProUser } from '@/src/components/ProGate'
import { toast } from 'sonner'

export default function ShopProduct() {
  const { t, i18n } = useTranslation()
  const { slug } = useParams<{ slug: string }>()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { setCartOpen } = useShopStore()
  const { user } = useAppStore()
  const isPro = isProUser(user)
  const isLoggedIn = !!user

  const { data: product, isLoading } = useQuery({
    queryKey: ['shop', 'product', slug],
    queryFn: async () => {
      const p = await shopApi.getProduct(slug!)
      qc.invalidateQueries({ queryKey: ['shop', 'recently-viewed'] })
      return p
    },
    enabled: !!slug,
  })

  const { data: related } = useQuery({
    queryKey: ['shop', 'related', slug],
    queryFn: () => shopApi.getRelated(slug!),
    enabled: !!slug,
  })

  const { data: alsoBought } = useQuery({
    queryKey: ['shop', 'also-bought', slug],
    queryFn: () => shopApi.getAlsoBought(slug!),
    enabled: !!slug,
    retry: false,
  })

  const addToCart = useMutation({
    mutationFn: (p: { id: string; title: string; slug: string; price: number; image_url: string | null }) => {
      if (!isLoggedIn) { navigate('/login'); return Promise.reject(new Error('login_required')) }
      return shopApi.addToCart(p.id)
    },
    onMutate: async (p: { id: string; title: string; slug: string; price: number; image_url: string | null }) => {
      if (!isLoggedIn) return { prev: undefined }
      await qc.cancelQueries({ queryKey: ['shop', 'cart'] })
      const prev = qc.getQueryData<Cart>(['shop', 'cart'])
      const item = { id: -Date.now(), product_id: p.id, product_title: p.title, product_slug: p.slug, product_price: p.price, product_image_url: p.image_url, quantity: 1, total: p.price }
      if (prev) {
        const existing = prev.items.find(i => i.product_id === p.id)
        const items = existing
          ? prev.items.map(i => i.product_id === p.id ? { ...i, quantity: i.quantity + 1, total: i.product_price * (i.quantity + 1) } : i)
          : [...prev.items, item]
        qc.setQueryData<Cart>(['shop', 'cart'], { items, subtotal: items.reduce((s, i) => s + i.total, 0), item_count: items.reduce((s, i) => s + i.quantity, 0) })
      } else {
        qc.setQueryData<Cart>(['shop', 'cart'], { items: [item], subtotal: p.price, item_count: 1 })
      }
      setCartOpen(true)
      return { prev }
    },
    onError: (_err, _p, ctx) => { if (ctx?.prev) qc.setQueryData(['shop', 'cart'], ctx.prev) },
    onSettled: () => qc.invalidateQueries({ queryKey: ['shop', 'cart'] }),
  })

  const quickBuy = useMutation({
    mutationFn: (productId: string) => {
      if (!isLoggedIn) { navigate('/login'); return Promise.reject(new Error('login_required')) }
      return shopApi.quickBuy({ product_id: productId })
    },
    onSuccess: (order) => {
      qc.invalidateQueries({ queryKey: ['shop', 'orders'] })
      navigate(`/shop/orders/${order.id}`)
    },
    onError: (e: Error) => toast.error(e.message),
  })

  if (isLoading) return <div className="animate-pulse space-y-4"><div className="h-64 bg-muted rounded-lg" /><div className="h-8 w-1/2 bg-muted rounded" /></div>
  if (!product) return <div className="text-center py-12 text-muted-foreground">{t('shop.productNotFound')}</div>

  const title = (i18n.language === 'en' && product.title_en) ? product.title_en : product.title
  const description = (i18n.language === 'en' && product.description_en) ? product.description_en : product.description
  const meta = product.metadata_json || {}
  const primaryImage = product.images?.find(i => i.is_primary)?.url || product.images?.[0]?.url || undefined
  const seoDesc = product.short_description || (description ? description.slice(0, 160) : t('shop.defaultProductDesc') as string)
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://datrix.tech'
  const crumbs = [
    { label: t('shop.brandHome') as string, href: '/shop' },
    ...(product.category_name ? [{ label: product.category_name }] : []),
    { label: title },
  ]
  const productJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: title,
    description: seoDesc,
    image: primaryImage ? [primaryImage] : undefined,
    sku: product.sku,
    brand: { '@type': 'Brand', name: 'Datrix Shop' },
    aggregateRating: product.review_count > 0 ? {
      '@type': 'AggregateRating',
      ratingValue: product.avg_rating,
      reviewCount: product.review_count,
    } : undefined,
    offers: {
      '@type': 'Offer',
      priceCurrency: product.currency || 'RUB',
      price: (product.price / 100).toFixed(2),
      availability: product.stock_quantity > 0
        ? 'https://schema.org/InStock'
        : 'https://schema.org/OutOfStock',
      url: `${origin}/shop/product/${product.slug}`,
    },
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      <SeoHead
        title={title}
        description={seoDesc}
        canonical={`${origin}/shop/product/${product.slug}`}
        image={primaryImage}
        type="product"
        jsonLd={[productJsonLd, breadcrumbJsonLd(crumbs, origin)]}
      />
      <Breadcrumbs items={crumbs} />
      <Link to="/shop" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft size={16} /> {t('shop.backToCatalog')}
      </Link>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
        <ProductImages images={product.images} title={title} type={product.product_type} />
        <ProductInfo
          product={product}
          title={title}
          meta={meta}
          onAddToCart={() => addToCart.mutate({ id: product.id, title: product.title, slug: product.slug, price: effectivePrice(product, isPro), image_url: product.images?.find(i => i.is_primary)?.url || product.images?.[0]?.url || null })}
          onQuickBuy={() => quickBuy.mutate(product.id)}
          isAdding={addToCart.isPending}
        />
      </div>

      {description && (
        <Card>
          <CardContent className="p-4 sm:p-6 prose dark:prose-invert max-w-none">
            <h3 className="text-lg font-semibold mb-3">{t('shop.description')}</h3>
            <p className="whitespace-pre-wrap">{description}</p>
          </CardContent>
        </Card>
      )}

      {product.preview_file_url && (
        <Card>
          <CardContent className="p-4 sm:p-6">
            <h3 className="text-lg font-semibold mb-3">{t('shop.previewMaterial')}</h3>
            <p className="text-sm text-muted-foreground mb-4">
              {t('shop.previewHint')}
            </p>
            <a
              href={product.preview_file_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border font-medium text-sm hover:bg-muted transition-colors"
            >
              <FileText size={16} /> {t('shop.downloadPreview')}
            </a>
          </CardContent>
        </Card>
      )}

      <ReviewSection slug={slug!} productId={product.id} />

      {alsoBought && alsoBought.length > 0 && (
        <section>
          <h2 className="text-lg sm:text-xl font-semibold mb-4">{t('shop.alsoBought')}</h2>
          <ProductCarousel products={alsoBought} onAddToCart={p => addToCart.mutate({ id: p.id, title: p.title, slug: p.slug, price: effectivePrice(p, isPro), image_url: p.images?.find(i => i.is_primary)?.url || p.images?.[0]?.url || null })} />
        </section>
      )}

      {related && related.length > 0 && (
        <section>
          <h2 className="text-lg sm:text-xl font-semibold mb-4">{t('shop.relatedProducts')}</h2>
          <ProductCarousel products={related} onAddToCart={p => addToCart.mutate({ id: p.id, title: p.title, slug: p.slug, price: effectivePrice(p, isPro), image_url: p.images?.find(i => i.is_primary)?.url || p.images?.[0]?.url || null })} />
        </section>
      )}
    </div>
  )
}

function ProductImages({ images, title, type }: { images: { url: string; is_primary?: boolean }[]; title: string; type: string }) {
  const [selected, setSelected] = useState(0)
  if (!images.length) {
    return (
      <div className="aspect-[3/4] bg-muted rounded-lg flex items-center justify-center text-6xl">
        {type === 'digital' ? '📚' : '📦'}
      </div>
    )
  }
  return (
    <div className="space-y-3">
      <div className="aspect-[3/4] bg-muted rounded-lg overflow-hidden">
        <img src={images[selected]?.url} alt={title} className="w-full h-full object-contain" />
      </div>
      {images.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {images.map((img, idx) => (
            <button key={img.url} onClick={() => setSelected(idx)} className={`w-14 h-18 sm:w-16 sm:h-20 rounded border-2 overflow-hidden flex-shrink-0 ${idx === selected ? 'border-primary' : 'border-transparent'}`}>
              <img src={img.url} alt="" className="w-full h-full object-contain" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function ProductInfo({ product, title, meta, onAddToCart, onQuickBuy, isAdding }: {
  product: { price: number; pro_price: number | null; compare_at_price: number | null; avg_rating: number; review_count: number; stock_quantity: number; product_type: string; tags: string[]; category_name: string | null }
  title: string
  meta: Record<string, unknown>
  onAddToCart: () => void
  onQuickBuy: () => void
  isAdding: boolean
}) {
  const { t } = useTranslation()
  return (
    <div className="space-y-4">
      {product.category_name && <p className="text-sm text-muted-foreground">{product.category_name}</p>}
      <h1 className="text-xl sm:text-2xl font-bold">{title}</h1>
      <StarRating rating={product.avg_rating} count={product.review_count} size={20} />
      <PriceDisplay price={product.price} proPrice={product.pro_price} compareAtPrice={product.compare_at_price} />

      {product.product_type !== 'digital' && (
        <p className={`text-sm ${product.stock_quantity > 0 ? 'text-green-600' : 'text-destructive'}`}>
          {product.stock_quantity > 0 ? t('shop.inStock', { count: product.stock_quantity }) : t('shop.outOfStock')}
        </p>
      )}
      {product.product_type === 'digital' && (
        <Badge variant="secondary">{t('shop.digitalVersion')}</Badge>
      )}

      <div className="flex gap-3 pt-2">
        <button onClick={onAddToCart} disabled={isAdding} className="flex-1 py-3 rounded-lg border font-medium hover:bg-muted transition-colors flex items-center justify-center gap-2 text-sm sm:text-base">
          <ShoppingCart size={18} /> {t('shop.addToCart')}
        </button>
        <button onClick={onQuickBuy} className="flex-1 py-3 rounded-lg bg-primary text-primary-foreground font-medium hover:bg-primary/90 transition-colors text-sm sm:text-base">
          {t('shop.buyNow')}
        </button>
      </div>

      {Object.keys(meta).length > 0 && (
        <div className="border-t pt-4 space-y-2">
          <h3 className="text-sm font-semibold">{t('shop.specs')}</h3>
          {meta.author && <MetaRow label={t('shop.specAuthor')} value={String(meta.author)} />}
          {meta.publisher && <MetaRow label={t('shop.specPublisher')} value={String(meta.publisher)} />}
          {meta.pages && <MetaRow label={t('shop.specPages')} value={String(meta.pages)} />}
          {meta.isbn && <MetaRow label={t('shop.specISBN')} value={String(meta.isbn)} />}
          {meta.year && <MetaRow label={t('shop.specYear')} value={String(meta.year)} />}
          {meta.language && <MetaRow label={t('shop.specLanguage')} value={String(meta.language)} />}
        </div>
      )}

      {product.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-2">
          {product.tags.map(tag => <Badge key={tag} variant="outline" className="text-xs">{tag}</Badge>)}
        </div>
      )}
    </div>
  )
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span>{value}</span>
    </div>
  )
}

type ReviewSort = 'newest' | 'helpful' | 'rating_high' | 'rating_low'

interface ReviewUiState {
  rating: number
  reviewText: string
  sort: ReviewSort
  votes: Map<number, 1 | -1>
}

type ReviewAction =
  | { type: 'SET_RATING'; value: number }
  | { type: 'SET_TEXT'; value: string }
  | { type: 'SET_SORT'; value: ReviewSort }
  | { type: 'SET_VOTE'; id: number; vote: 1 | -1 }

function reviewReducer(state: ReviewUiState, action: ReviewAction): ReviewUiState {
  switch (action.type) {
    case 'SET_RATING': return { ...state, rating: action.value }
    case 'SET_TEXT': return { ...state, reviewText: action.value }
    case 'SET_SORT': return { ...state, sort: action.value }
    case 'SET_VOTE': {
      const next = new Map(state.votes)
      next.set(action.id, action.vote)
      return { ...state, votes: next }
    }
  }
}

const REVIEW_INIT: ReviewUiState = {
  rating: 5, reviewText: '', sort: 'newest',
  votes: new Map(),
}

function ReviewSection({ slug, productId }: {
  slug: string
  productId: string
}) {
  const { t, i18n } = useTranslation()
  const [uiState, uiDispatch] = useReducer(reviewReducer, REVIEW_INIT)
  const { rating, reviewText, sort, votes } = uiState
  const qc = useQueryClient()
  const currentUserId = useAppStore(s => s.user?.id)
  const locale = i18n.language === 'en' ? 'en-US' : 'ru-RU'

  const { data: reviewsData } = useQuery({
    queryKey: ['shop', 'reviews', slug, sort],
    queryFn: () => shopApi.getReviews(slug, 1, sort),
    enabled: !!slug,
  })
  const reviews = reviewsData?.data || []
  const total = reviewsData?.total || 0

  const myReview = reviews.find(r => r.user_id === currentUserId)
  const hasReviewed = !!myReview

  const submitReview = useMutation({
    mutationFn: (vars: { rating: number; text?: string }) =>
      shopApi.createReview(slug, vars),
    onMutate: async (vars) => {
      await qc.cancelQueries({ queryKey: ['shop', 'reviews', slug, sort] })
      const prev = qc.getQueryData(['shop', 'reviews', slug, sort]) as { data: ProductReview[]; total: number } | undefined
      const optimistic: ProductReview = {
        id: -Date.now(),
        product_id: productId,
        user_id: currentUserId || '',
        user_name: null,
        user_avatar: null,
        rating: vars.rating,
        title: null,
        text: vars.text || null,
        is_verified_purchase: false,
        helpful_count: 0,
        unhelpful_count: 0,
        created_at: new Date().toISOString(),
      }
      qc.setQueryData(['shop', 'reviews', slug, sort], {
        data: [optimistic, ...(prev?.data || [])],
        total: (prev?.total || 0) + 1,
        page: 1,
        limit: 10,
      })
      uiDispatch({ type: 'SET_TEXT', value: '' })
      return { prev }
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(['shop', 'reviews', slug, sort], ctx.prev)
      toast.error(t('shop.reviewSubmitError'))
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['shop', 'reviews', slug] }),
  })

  const deleteReview = useMutation({
    mutationFn: (reviewId: number) => shopApi.deleteReview(reviewId),
    onMutate: async (reviewId: number) => {
      await qc.cancelQueries({ queryKey: ['shop', 'reviews', slug, sort] })
      const prev = qc.getQueryData(['shop', 'reviews', slug, sort]) as { data: ProductReview[]; total: number; page: number; limit: number } | undefined
      if (prev) {
        qc.setQueryData(['shop', 'reviews', slug, sort], {
          ...prev,
          data: prev.data.filter(r => r.id !== reviewId),
          total: prev.total - 1,
        })
      }
      return { prev }
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) qc.setQueryData(['shop', 'reviews', slug, sort], ctx.prev)
      toast.error(t('shop.reviewDeleteError'))
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['shop', 'reviews', slug] }),
  })

  const voteMutation = useMutation({
    mutationFn: (vars: { reviewId: number; vote: 1 | -1 }) => {
      const fn = vars.vote === 1 ? shopApi.markHelpful : shopApi.markUnhelpful
      return fn(vars.reviewId)
    },
    onMutate: async (vars) => {
      const { reviewId, vote } = vars
      const prevVote = votes.get(reviewId)
      uiDispatch({ type: 'SET_VOTE', id: reviewId, vote })
      await qc.cancelQueries({ queryKey: ['shop', 'reviews', slug, sort] })
      const prev = qc.getQueryData(['shop', 'reviews', slug, sort]) as { data: ProductReview[]; total: number; page: number; limit: number } | undefined
      if (prev) {
        qc.setQueryData(['shop', 'reviews', slug, sort], {
          ...prev,
          data: prev.data.map(r => {
            if (r.id !== reviewId) return r
            let { helpful_count, unhelpful_count } = r
            if (prevVote === 1) helpful_count--
            if (prevVote === -1) unhelpful_count--
            if (vote === 1) helpful_count++
            if (vote === -1) unhelpful_count++
            return { ...r, helpful_count, unhelpful_count }
          }),
        })
      }
      return { prev, prevVote }
    },
    onError: (_err, vars, ctx) => {
      if (ctx?.prevVote) uiDispatch({ type: 'SET_VOTE', id: vars.reviewId, vote: ctx.prevVote })
      if (ctx?.prev) qc.setQueryData(['shop', 'reviews', slug, sort], ctx.prev)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['shop', 'reviews', slug] }),
  })

  return (
    <Card>
      <CardContent className="p-4 sm:p-6 space-y-6">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h3 className="text-lg font-semibold">{t('shop.reviews', { count: total })}</h3>
          {total > 0 && (
            <select
              value={sort}
              onChange={e => uiDispatch({ type: 'SET_SORT', value: e.target.value as ReviewSort })}
              className="text-xs rounded-md border bg-background px-2 py-1"
            >
              <option value="newest">{t('shop.sortReviewNewest')}</option>
              <option value="helpful">{t('shop.sortHelpful')}</option>
              <option value="rating_high">{t('shop.sortRatingHigh')}</option>
              <option value="rating_low">{t('shop.sortRatingLow')}</option>
            </select>
          )}
        </div>

        {!currentUserId ? (
          <p className="text-sm text-muted-foreground border-b pb-4">
            <Link to="/login" className="text-primary hover:underline">{t('shop.loginToReview')}</Link>
          </p>
        ) : hasReviewed ? (
          <p className="text-sm text-muted-foreground border-b pb-4">{t('shop.alreadyReviewed')}</p>
        ) : (
          <div className="space-y-3 border-b pb-6">
            <StarRatingInput value={rating} onChange={v => uiDispatch({ type: 'SET_RATING', value: v })} />
            <textarea
              value={reviewText}
              onChange={e => uiDispatch({ type: 'SET_TEXT', value: e.target.value })}
              placeholder={t('shop.yourReview')}
              className="w-full rounded-md border bg-background px-3 py-2 text-sm min-h-[80px]"
            />
            <button
              onClick={() => submitReview.mutate({ rating, text: reviewText || undefined })}
              disabled={submitReview.isPending}
              className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90"
            >
              {t('shop.submitReview')}
            </button>
          </div>
        )}

        {reviews.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t('shop.noReviews')}</p>
        ) : (
          <div className="space-y-4">
            {reviews.map(r => (
              <div key={r.id} className="border-b pb-4 last:border-0">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <StarRating rating={r.rating} size={14} />
                    {r.is_verified_purchase && <Badge variant="secondary" className="text-[10px]">{t('shop.verifiedPurchase')}</Badge>}
                  </div>
                  {r.user_id === currentUserId && (
                    <button
                      onClick={() => deleteReview.mutate(r.id)}
                      className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                      title={t('shop.deleteReview')}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
                {r.title && <p className="font-medium mt-1">{r.title}</p>}
                {r.text && <p className="text-sm text-muted-foreground mt-1">{r.text}</p>}
                <div className="flex items-center justify-between mt-2 gap-3">
                  <p className="text-xs text-muted-foreground">
                    {r.created_at ? new Date(r.created_at).toLocaleDateString(locale) : ''}
                  </p>
                  {currentUserId && r.user_id !== currentUserId && (
                    <div className="inline-flex items-center gap-2">
                      <button
                        onClick={() => voteMutation.mutate({ reviewId: r.id, vote: 1 })}
                        aria-label={t('shop.helpful')}
                        title={t('shop.helpful')}
                        className={`inline-flex items-center gap-1 text-xs transition-colors ${votes.get(r.id) === 1 ? 'text-primary' : 'text-muted-foreground hover:text-foreground'}`}
                      >
                        <ThumbsUp size={14} />
                        {r.helpful_count > 0 && <span>{r.helpful_count}</span>}
                      </button>
                      <button
                        onClick={() => voteMutation.mutate({ reviewId: r.id, vote: -1 })}
                        aria-label={t('shop.unhelpful')}
                        title={t('shop.unhelpful')}
                        className={`inline-flex items-center gap-1 text-xs transition-colors ${votes.get(r.id) === -1 ? 'text-destructive' : 'text-muted-foreground hover:text-foreground'}`}
                      >
                        <ThumbsDown size={14} />
                        {r.unhelpful_count > 0 && <span>{r.unhelpful_count}</span>}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
