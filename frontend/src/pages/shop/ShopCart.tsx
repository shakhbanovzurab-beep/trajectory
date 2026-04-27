import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Trash2, Minus, Plus, ShoppingBag } from 'lucide-react'
import { Card, CardContent } from '@/src/components/ui/card'
import { formatPrice } from '@/src/components/shop/PriceDisplay'
import { useAppStore } from '@/src/lib/store'
import { shopApi } from '@/src/lib/shopApi'

export default function ShopCart() {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const { user } = useAppStore()
  const { data: cart, isLoading } = useQuery({ queryKey: ['shop', 'cart'], queryFn: shopApi.getCart, enabled: !!user })

  const updateQty = useMutation({
    mutationFn: ({ id, qty }: { id: number; qty: number }) => shopApi.updateCartItem(id, qty),
    onSuccess: (data) => {
      qc.setQueryData(['shop', 'cart'], data)
      qc.invalidateQueries({ queryKey: ['shop', 'cart'] })
    },
  })
  const removeItem = useMutation({
    mutationFn: (id: number) => shopApi.removeCartItem(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['shop', 'cart'] }),
  })
  const clearAll = useMutation({
    mutationFn: () => shopApi.clearCart(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['shop', 'cart'] }),
  })

  if (isLoading) return <div className="animate-pulse h-64 bg-muted rounded-lg" />

  if (!cart?.items?.length) {
    return (
      <div className="text-center py-16 space-y-4">
        <ShoppingBag size={48} className="mx-auto text-muted-foreground" />
        <h2 className="text-xl font-semibold">{t('shop.cartEmpty')}</h2>
        <Link to="/shop" className="inline-block px-6 py-2 rounded-lg bg-primary text-primary-foreground font-medium">
          {t('shop.goToCatalog')}
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl sm:text-2xl font-bold">{t('shop.cart')} ({cart.item_count})</h1>
        <button onClick={() => clearAll.mutate()} className="text-sm text-destructive hover:underline">
          {t('shop.clearCart')}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-3">
          {cart.items.map(item => (
            <Card key={item.id}>
              <CardContent className="p-3 sm:p-4 flex gap-3 sm:gap-4">
                <Link to={`/shop/product/${item.product_slug}`} className="flex-shrink-0">
                  {item.product_image_url ? (
                    <img src={item.product_image_url} alt="" className="w-16 h-20 sm:w-20 sm:h-24 object-cover rounded" />
                  ) : (
                    <div className="w-16 h-20 sm:w-20 sm:h-24 bg-muted rounded flex items-center justify-center text-2xl">📚</div>
                  )}
                </Link>
                <div className="flex-1 min-w-0">
                  <Link to={`/shop/product/${item.product_slug}`} className="font-medium hover:text-primary line-clamp-2 text-sm sm:text-base">
                    {item.product_title}
                  </Link>
                  <p className="font-bold mt-1 text-sm sm:text-base">{formatPrice(item.product_price)}</p>
                  <div className="flex items-center gap-2 sm:gap-3 mt-2">
                    <div className="flex items-center border rounded">
                      <button onClick={() => updateQty.mutate({ id: item.id, qty: Math.max(1, item.quantity - 1) })} className="p-1 sm:p-1.5 hover:bg-muted"><Minus size={14} /></button>
                      <span className="px-2 sm:px-3 text-sm">{item.quantity}</span>
                      <button onClick={() => updateQty.mutate({ id: item.id, qty: Math.min(99, item.quantity + 1) })} className="p-1 sm:p-1.5 hover:bg-muted"><Plus size={14} /></button>
                    </div>
                    <span className="text-sm font-medium">{formatPrice(item.total)}</span>
                    <button onClick={() => removeItem.mutate(item.id)} className="ml-auto p-1.5 text-destructive hover:bg-destructive/10 rounded">
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card className="h-fit lg:sticky lg:top-4">
          <CardContent className="p-4 sm:p-6 space-y-4">
            <h3 className="font-semibold">{t('shop.total')}</h3>
            <div className="flex justify-between text-lg font-bold">
              <span>{t('shop.toPay')}</span>
              <span>{formatPrice(cart.subtotal)}</span>
            </div>
            <Link
              to="/shop/checkout"
              className="block w-full text-center py-3 rounded-lg bg-primary text-primary-foreground font-medium hover:bg-primary/90 transition-colors"
            >
              {t('shop.checkout')}
            </Link>
            <Link to="/shop" className="block text-center text-sm text-muted-foreground hover:text-foreground">
              {t('shop.continueShopping')}
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
