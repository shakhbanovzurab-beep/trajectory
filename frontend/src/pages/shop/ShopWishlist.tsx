import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Heart, ShoppingCart, Trash2 } from 'lucide-react'
import { Card, CardContent } from '@/src/components/ui/card'
import { formatPrice } from '@/src/components/shop/PriceDisplay'
import { shopApi, type WishlistItem } from '@/src/lib/shopApi'
import { useShopStore } from '@/src/lib/shopStore'
export default function ShopWishlist() {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const { setCartOpen } = useShopStore()
  const { data: items, isLoading } = useQuery<WishlistItem[]>({ queryKey: ['shop', 'wishlist'], queryFn: shopApi.getWishlist })

  const remove = useMutation({
    mutationFn: (id: string) => shopApi.removeFromWishlist(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['shop', 'wishlist'] }),
  })
  const addToCart = useMutation({
    mutationFn: (id: string) => shopApi.addToCart(id),
    onSuccess: (data) => {
      qc.setQueryData(['shop', 'cart'], data)
      qc.invalidateQueries({ queryKey: ['shop', 'cart'] })
      setCartOpen(true)
    },
  })

  if (isLoading) return <div className="animate-pulse h-64 bg-muted rounded-lg" />

  return (
    <div className="space-y-6">
      <h1 className="text-xl sm:text-2xl font-bold">{t('shop.wishlist')}</h1>
      {!items?.length ? (
        <div className="text-center py-16 space-y-4">
          <Heart size={48} className="mx-auto text-muted-foreground" />
          <h2 className="text-xl font-semibold">{t('shop.wishlistEmpty')}</h2>
          <Link to="/shop" className="inline-block px-6 py-2 rounded-lg bg-primary text-primary-foreground font-medium">
            {t('shop.goToCatalog')}
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {items.map(item => (
            <Card key={item.id}>
              <CardContent className="p-3 sm:p-4 flex gap-3">
                <Link to={`/shop/product/${item.product_slug}`} className="flex-shrink-0">
                  {item.product_image_url ? (
                    <img src={item.product_image_url} alt="" className="w-16 h-20 object-cover rounded" />
                  ) : (
                    <div className="w-16 h-20 bg-muted rounded flex items-center justify-center text-xl">📚</div>
                  )}
                </Link>
                <div className="flex-1 min-w-0">
                  <Link to={`/shop/product/${item.product_slug}`} className="text-sm font-medium line-clamp-2 hover:text-primary">
                    {item.product_title}
                  </Link>
                  <p className="font-bold text-sm mt-1">{formatPrice(item.product_price)}</p>
                  <div className="flex gap-2 mt-2">
                    <button onClick={() => addToCart.mutate(item.product_id)} className="p-1.5 rounded hover:bg-muted" title={t('shop.addToCartTitle')}>
                      <ShoppingCart size={16} />
                    </button>
                    <button onClick={() => remove.mutate(item.product_id)} className="p-1.5 rounded text-destructive hover:bg-destructive/10" title={t('shop.removeTitle')}>
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
