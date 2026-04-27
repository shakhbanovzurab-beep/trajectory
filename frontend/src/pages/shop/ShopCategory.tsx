import { useParams, useSearchParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ProductGrid } from '@/src/components/shop/ProductGrid'
import { ShopFilters } from '@/src/components/shop/ShopFilters'
import { SeoHead } from '@/src/components/shop/SeoHead'
import { Breadcrumbs, breadcrumbJsonLd } from '@/src/components/shop/Breadcrumbs'
import { shopApi } from '@/src/lib/shopApi'
import { useShopStore } from '@/src/lib/shopStore'
import { useAppStore } from '@/src/lib/store'
export default function ShopCategory() {
  const { t, i18n } = useTranslation()
  const { slug } = useParams<{ slug: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { setCartOpen } = useShopStore()
  const { user } = useAppStore()

  const filters = {
    category_slug: slug !== 'all' ? slug : undefined,
    min_price: searchParams.get('min_price') || undefined,
    max_price: searchParams.get('max_price') || undefined,
    rating_min: searchParams.get('rating_min') || undefined,
    sort: searchParams.get('sort') || 'newest',
  }

  const page = Number(searchParams.get('page')) || 1

  const { data: categories } = useQuery({ queryKey: ['shop', 'categories'], queryFn: shopApi.getCategories })
  const { data: products, isLoading } = useQuery({
    queryKey: ['shop', 'products', filters, page],
    queryFn: () => shopApi.getProducts({ ...filters, page, limit: 20 }),
  })

  const addToCart = useMutation({
    mutationFn: (id: string) => {
      if (!user) { navigate('/login'); return Promise.reject(new Error('login_required')) }
      return shopApi.addToCart(id)
    },
    onSuccess: (data) => {
      qc.setQueryData(['shop', 'cart'], data)
      qc.invalidateQueries({ queryKey: ['shop', 'cart'] })
      setCartOpen(true)
    },
  })

  const handleFilterChange = (f: Record<string, string | undefined>) => {
    const params = new URLSearchParams()
    Object.entries(f).forEach(([k, v]) => { if (v) params.set(k, v) })
    setSearchParams(params)
  }

  const getCategoryName = () => {
    if (slug === 'all') return t('shop.allProducts')
    const cat = categories?.find(c => c.slug === slug)
    if (!cat) return slug
    return (i18n.language === 'en' && cat.name_en) ? cat.name_en : cat.name
  }

  const catName = getCategoryName()
  const isRu = i18n.language === 'ru'
  const seoTitle = `${catName} — ${isRu ? 'Магазин Datrix' : 'Datrix Shop'}`
  const seoDesc = isRu
    ? `${catName}: книги по закупочной цене для подписчиков Datrix Pro.`
    : `${catName}: books at wholesale for Datrix Pro subscribers.`
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://datrix.tech'
  const crumbs = [
    { label: t('shop.brandHome') as string, href: '/shop' },
    { label: catName as string },
  ]

  return (
    <div className="space-y-6">
      <SeoHead
        title={seoTitle}
        description={seoDesc}
        type="website"
        jsonLd={breadcrumbJsonLd(crumbs, origin)}
      />
      <Breadcrumbs items={crumbs} />
      <Link to="/shop" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft size={16} /> {t('shop.title')}
      </Link>
      <h1 className="text-xl sm:text-2xl font-bold">{catName}</h1>

      <ShopFilters filters={filters} onChange={handleFilterChange} categories={categories || []} />

      {isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {['s1','s2','s3','s4','s5','s6','s7','s8'].map(k => <div key={k} className="aspect-[3/5] bg-muted rounded-lg animate-pulse" />)}
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {t('shop.productsFound', { count: products?.total || 0 })}
          </p>
          <ProductGrid products={products?.data || []} onAddToCart={p => addToCart.mutate(p.id)} />
          {products && products.total > 20 && (
            <div className="flex justify-center gap-2 mt-6">
              {Array.from({ length: Math.ceil(products.total / 20) }, (_, idx) => {
                const pageNum = idx + 1
                return (
                  <button
                    key={`page-${pageNum}`}
                    onClick={() => setSearchParams(p => { p.set('page', String(pageNum)); return p })}
                    className={`w-10 h-10 rounded ${page === pageNum ? 'bg-primary text-primary-foreground' : 'border hover:bg-muted'}`}
                  >
                    {pageNum}
                  </button>
                )
              })}
            </div>
          )}
        </>
      )}
    </div>
  )
}
