import { Link } from 'react-router-dom'
import { Sparkles, Lock } from 'lucide-react'
import { useAppStore } from '@/src/lib/store'
import { isProUser } from '@/src/components/ProGate'

interface ProUpsellBannerProps {
  variant?: 'product' | 'cart'
}

export function ProUpsellBanner({ variant = 'product' }: ProUpsellBannerProps) {
  const { user, language } = useAppStore()
  if (isProUser(user)) return null
  const isRu = language === 'ru'
  const isCart = variant === 'cart'

  return (
    <div className="rounded-xl border-2 border-primary/30 bg-gradient-to-br from-primary/5 to-primary/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
      <div className="flex-shrink-0 w-12 h-12 rounded-full bg-primary/15 flex items-center justify-center">
        {isCart ? <Lock className="text-primary" size={22} /> : <Sparkles className="text-primary" size={22} />}
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-semibold">
          {isCart
            ? (isRu ? 'Покупка доступна только Pro-подписчикам' : 'Checkout is Pro-only')
            : (isRu ? 'Книги по закупочной цене — с подпиской Pro' : 'Books at wholesale — with Pro subscription')}
        </p>
        <p className="text-sm text-muted-foreground mt-0.5">
          {isRu
            ? 'Datrix Pro даёт доступ к книгам по закупке, тренажёру собеседований, сообществам и безлимитному AI-чату.'
            : 'Datrix Pro unlocks books at cost, interview trainer, communities, and unlimited AI chat.'}
        </p>
      </div>
      <Link
        to="/upgrade"
        className="flex-shrink-0 px-5 py-2.5 rounded-lg bg-primary text-primary-foreground font-medium hover:bg-primary/90 text-sm whitespace-nowrap"
      >
        {isRu ? 'Подключить Pro' : 'Get Pro'}
      </Link>
    </div>
  )
}
