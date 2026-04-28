import { useNavigate } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { useAppStore } from '@/src/lib/store'
import type { UserProfile } from '@/src/lib/api'

export function isProUser(user: UserProfile | null | undefined): boolean {
  if (!user) return false
  if (user.pro_free === true) return true
  if (user.is_admin === true) return true
  if (user.subscription_plan !== 'pro') return false
  if (user.pro_until && new Date(user.pro_until) < new Date()) return false
  return true
}

export function ProLockedView() {
  const navigate = useNavigate()
  const { language } = useAppStore()
  const isRu = language === 'ru'
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] px-4 text-center gap-6">
      <div className="flex items-center justify-center w-16 h-16 rounded-full bg-blue-500/10 border border-blue-500/20">
        <Lock className="w-7 h-7 text-blue-500" />
      </div>
      <div className="max-w-sm">
        <h2 className="text-xl font-semibold mb-2">{isRu ? 'Только для Pro' : 'Pro only'}</h2>
        <p className="text-muted-foreground text-sm">
          {isRu
            ? 'Эта функция доступна на тарифе Pro. Перейдите на Pro, чтобы получить доступ.'
            : 'This feature is available on the Pro plan. Upgrade to Pro to get access.'}
        </p>
      </div>
      <div className="flex gap-3">
        <Button onClick={() => navigate('/upgrade')}>{isRu ? 'Перейти на Pro' : 'Upgrade to Pro'}</Button>
        <Button variant="ghost" onClick={() => navigate(-1)}>{isRu ? 'Назад' : 'Back'}</Button>
      </div>
    </div>
  )
}
