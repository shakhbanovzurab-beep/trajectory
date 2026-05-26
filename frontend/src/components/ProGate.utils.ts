import type { UserProfile } from '@/src/lib/api'

export function isProUser(user: UserProfile | null | undefined): boolean {
  if (!user) return false
  if (user.pro_free === true) return true
  if (user.is_admin === true) return true
  if (user.subscription_plan !== 'pro') return false
  if (user.pro_until && new Date(user.pro_until) < new Date()) return false
  return true
}
