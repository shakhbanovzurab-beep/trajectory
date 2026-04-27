import { useTranslation } from 'react-i18next'
import { ProductCard } from './ProductCard'
import type { ShopProduct } from '@/src/lib/shopApi'

interface Props {
  products: ShopProduct[]
  onAddToCart?: (product: ShopProduct) => void
  onToggleWishlist?: (productId: string) => void
  wishlistIds?: Set<string>
}

export function ProductGrid({ products, onAddToCart, onToggleWishlist, wishlistIds }: Props) {
  const { t } = useTranslation()
  if (!products.length) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        {t('shop.noProducts')}
      </div>
    )
  }
  return (
    <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
      {products.map(product => (
        <ProductCard
          key={product.id}
          product={product}
          onAddToCart={onAddToCart}
          onToggleWishlist={onToggleWishlist}
          isInWishlist={wishlistIds?.has(product.id)}
        />
      ))}
    </div>
  )
}
