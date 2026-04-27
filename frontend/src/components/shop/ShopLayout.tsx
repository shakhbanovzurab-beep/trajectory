import { Outlet } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ShopNav } from './ShopNav'
import { CartDrawer } from './CartDrawer'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { shopApi, type Cart } from '@/src/lib/shopApi'
import { useAppStore } from '@/src/lib/store'
import { isProUser } from '@/src/components/ProGate'

export default function ShopLayout() {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const { user } = useAppStore()
  const isPro = isProUser(user)
  const { data: cart } = useQuery({ queryKey: ['shop', 'cart'], queryFn: shopApi.getCart, enabled: isPro })

  const updateQty = useMutation({
    mutationFn: ({ id, qty }: { id: number; qty: number }) => shopApi.updateCartItem(id, qty),
    onMutate: async ({ id, qty }) => {
      await qc.cancelQueries({ queryKey: ['shop', 'cart'] })
      const prev = qc.getQueryData<Cart>(['shop', 'cart'])
      if (prev) {
        const items = prev.items.map(i => i.id === id ? { ...i, quantity: qty, total: i.product_price * qty } : i)
        qc.setQueryData<Cart>(['shop', 'cart'], {
          items,
          subtotal: items.reduce((s, i) => s + i.total, 0),
          item_count: items.reduce((s, i) => s + i.quantity, 0),
        })
      }
      return { prev }
    },
    onError: (_err, _vars, ctx) => { if (ctx?.prev) qc.setQueryData(['shop', 'cart'], ctx.prev) },
    onSettled: () => qc.invalidateQueries({ queryKey: ['shop', 'cart'] }),
  })

  const removeItem = useMutation({
    mutationFn: (id: number) => shopApi.removeCartItem(id),
    onMutate: async (id: number) => {
      await qc.cancelQueries({ queryKey: ['shop', 'cart'] })
      const prev = qc.getQueryData<Cart>(['shop', 'cart'])
      if (prev) {
        const items = prev.items.filter(i => i.id !== id)
        qc.setQueryData<Cart>(['shop', 'cart'], {
          items,
          subtotal: items.reduce((s, i) => s + i.total, 0),
          item_count: items.reduce((s, i) => s + i.quantity, 0),
        })
      }
      return { prev }
    },
    onError: (_err, _id, ctx) => { if (ctx?.prev) qc.setQueryData(['shop', 'cart'], ctx.prev) },
    onSettled: () => qc.invalidateQueries({ queryKey: ['shop', 'cart'] }),
  })

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t('shop.title')}</h1>
        <div className="hidden lg:block">
          <ShopNav />
        </div>
      </div>
      <Outlet />
      {isPro && (
        <CartDrawer
          cart={cart}
          onUpdateQuantity={(id, qty) => updateQty.mutate({ id, qty })}
          onRemoveItem={id => removeItem.mutate(id)}
        />
      )}
    </div>
  )
}
