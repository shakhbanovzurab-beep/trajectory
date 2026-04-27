import { X, Minus, Plus, ShoppingBag } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useShopStore } from '@/src/lib/shopStore'
import { formatPrice } from './PriceDisplay'
import type { Cart } from '@/src/lib/shopApi'

interface Props {
  cart: Cart | undefined
  onUpdateQuantity: (itemId: number, quantity: number) => void
  onRemoveItem: (itemId: number) => void
}

export function CartDrawer({ cart, onUpdateQuantity, onRemoveItem }: Props) {
  const { t } = useTranslation()
  const { cartOpen, setCartOpen } = useShopStore()
  if (!cartOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button type="button" className="absolute inset-0 bg-black/50" onClick={() => setCartOpen(false)} aria-label={t('shop.closeCart')} />
      <div className="relative w-full max-w-md bg-background shadow-xl flex flex-col">
        <div className="flex items-center justify-between p-4 border-b">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <ShoppingBag size={20} />
            {t('shop.cart')} {cart?.item_count ? `(${cart.item_count})` : ''}
          </h2>
          <button onClick={() => setCartOpen(false)} className="p-1 rounded hover:bg-muted">
            <X size={20} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {!cart?.items?.length ? (
            <p className="text-center text-muted-foreground py-8">{t('shop.cartEmpty')}</p>
          ) : (
            cart.items.map(item => (
              <div key={item.id} className="flex gap-3 p-3 rounded-lg border">
                {item.product_image_url ? (
                  <img src={item.product_image_url} alt="" className="w-16 h-20 object-cover rounded" />
                ) : (
                  <div className="w-16 h-20 bg-muted rounded flex items-center justify-center text-2xl">📚</div>
                )}
                <div className="flex-1 min-w-0">
                  <Link
                    to={`/shop/product/${item.product_slug}`}
                    className="text-sm font-medium line-clamp-2 hover:text-primary"
                    onClick={() => setCartOpen(false)}
                  >
                    {item.product_title}
                  </Link>
                  <p className="text-sm font-bold mt-1">{formatPrice(item.product_price)}</p>
                  <div className="flex items-center gap-2 mt-2">
                    <button
                      onClick={() => onUpdateQuantity(item.id, Math.max(1, item.quantity - 1))}
                      className="p-1 rounded hover:bg-muted"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="text-sm w-6 text-center">{item.quantity}</span>
                    <button
                      onClick={() => onUpdateQuantity(item.id, Math.min(99, item.quantity + 1))}
                      className="p-1 rounded hover:bg-muted"
                    >
                      <Plus size={14} />
                    </button>
                    <button
                      onClick={() => onRemoveItem(item.id)}
                      className="ml-auto text-xs text-destructive hover:underline"
                    >
                      {t('shop.remove')}
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
        {cart && cart.items.length > 0 && (
          <div className="border-t p-4 space-y-3">
            <div className="flex justify-between text-lg font-bold">
              <span>{t('shop.total')}</span>
              <span>{formatPrice(cart.subtotal)}</span>
            </div>
            <Link
              to="/shop/checkout"
              onClick={() => setCartOpen(false)}
              className="block w-full text-center py-3 rounded-lg bg-primary text-primary-foreground font-medium hover:bg-primary/90 transition-colors"
            >
              {t('shop.checkout')}
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}
