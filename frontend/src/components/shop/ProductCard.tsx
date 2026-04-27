import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ShoppingCart, Heart } from 'lucide-react'
import { Card, CardContent } from '@/src/components/ui/card'
import { Badge } from '@/src/components/ui/badge'
import { PriceDisplay } from './PriceDisplay'
import { StarRating } from './StarRating'
import type { ShopProduct } from '@/src/lib/shopApi'

interface Props {
  product: ShopProduct
  onAddToCart?: (product: ShopProduct) => void
  onToggleWishlist?: (productId: string) => void
  isInWishlist?: boolean
}

export function ProductCard({ product, onAddToCart, onToggleWishlist, isInWishlist }: Props) {
  const { t, i18n } = useTranslation()
  const imageUrl = product.images?.find(i => i.is_primary)?.url || product.images?.[0]?.url
  const title = (i18n.language === 'en' && product.title_en) ? product.title_en : product.title

  return (
    <Card className="group overflow-hidden hover:shadow-lg transition-shadow h-full flex flex-col">
      <Link to={`/shop/product/${product.slug}`} className="block">
        <div className="aspect-[3/4] bg-muted relative overflow-hidden">
          {imageUrl ? (
            <img src={imageUrl} alt={title} className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300" />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-muted-foreground text-4xl">
              {product.product_type === 'digital' ? '📚' : '📦'}
            </div>
          )}
          {product.is_featured && (
            <Badge className="absolute top-2 left-2">{t('shop.featured')}</Badge>
          )}
          {product.compare_at_price && product.compare_at_price > product.price && (
            <Badge variant="destructive" className="absolute top-2 right-2">
              -{Math.round((1 - product.price / product.compare_at_price) * 100)}%
            </Badge>
          )}
        </div>
      </Link>
      <CardContent className="p-3 sm:p-4 space-y-1.5 sm:space-y-2 flex flex-col flex-1">
        <p className="text-xs text-muted-foreground min-h-4 truncate">{product.category_name || '\u00A0'}</p>
        <Link to={`/shop/product/${product.slug}`} className="block">
          <h3 className="font-medium text-sm sm:text-base line-clamp-2 hover:text-primary transition-colors min-h-[2.5rem] sm:min-h-[3rem]">{title}</h3>
        </Link>
        <StarRating rating={product.avg_rating} count={product.review_count} />
        <div className="flex items-center justify-between mt-auto">
          <PriceDisplay price={product.price} proPrice={product.pro_price} compareAtPrice={product.compare_at_price} />
          <div className="flex gap-1">
            {onToggleWishlist && (
              <button
                onClick={() => onToggleWishlist(product.id)}
                className="p-2 rounded-full hover:bg-muted transition-colors"
              >
                <Heart size={18} className={isInWishlist ? 'fill-red-500 text-red-500' : 'text-muted-foreground'} />
              </button>
            )}
            {onAddToCart && (
              <button
                onClick={() => onAddToCart(product)}
                className="p-2 rounded-full hover:bg-primary hover:text-primary-foreground transition-colors"
              >
                <ShoppingCart size={18} />
              </button>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
