import i18n from 'i18next'
import { useAppStore } from '@/src/lib/store'
import { isProUser } from '@/src/components/ProGate'

export function formatPrice(kopecks: number): string {
  const locale = i18n.language === 'en' ? 'en-US' : 'ru-RU'
  return `${(kopecks / 100).toLocaleString(locale)} ₽`
}

interface PriceDisplayProps {
  price: number
  proPrice?: number | null
  compareAtPrice?: number | null
}

export function PriceDisplay({ price, proPrice, compareAtPrice }: PriceDisplayProps) {
  const { user, language } = useAppStore()
  const hasProDiscount = proPrice != null && proPrice < price
  const userIsPro = isProUser(user)
  const isRu = language === 'ru'

  if (hasProDiscount && userIsPro) {
    return (
      <div className="flex items-center gap-2">
        <span className="text-base sm:text-lg font-bold text-primary">{formatPrice(proPrice)}</span>
        <span className="text-xs sm:text-sm text-muted-foreground line-through">{formatPrice(price)}</span>
      </div>
    )
  }

  if (hasProDiscount) {
    const savePct = Math.round((1 - proPrice / price) * 100)
    return (
      <div className="flex flex-col">
        <div className="flex items-center gap-2">
          <span className="text-base sm:text-lg font-bold">{formatPrice(price)}</span>
          {compareAtPrice && compareAtPrice > price && (
            <span className="text-xs sm:text-sm text-muted-foreground line-through">{formatPrice(compareAtPrice)}</span>
          )}
        </div>
        <span className="text-[11px] sm:text-xs text-primary font-medium">
          {isRu ? `Pro: ${formatPrice(proPrice)} (-${savePct}%)` : `Pro: ${formatPrice(proPrice)} (-${savePct}%)`}
        </span>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2">
      <span className="text-base sm:text-lg font-bold">{formatPrice(price)}</span>
      {compareAtPrice && compareAtPrice > price && (
        <span className="text-xs sm:text-sm text-muted-foreground line-through">{formatPrice(compareAtPrice)}</span>
      )}
    </div>
  )
}
