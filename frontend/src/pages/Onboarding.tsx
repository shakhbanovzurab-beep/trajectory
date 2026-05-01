/**
 * Onboarding dispatcher.
 *
 * Domain default for new accounts: construction (Phase 0 decision —
 * full domain replacement). Legacy DS users see the old form via
 * `OnboardingLegacy.tsx` until/unless they migrate.
 */
import { lazy, Suspense } from 'react'
import { useAppStore } from '@/src/lib/store'
import { Skeleton } from '@/src/components/ui/skeleton'

const ConstructionStudent = lazy(
  () => import('@/src/pages/onboarding/ConstructionStudentOnboarding'),
)
const ConstructionEmployer = lazy(
  () => import('@/src/pages/onboarding/ConstructionEmployerOnboarding'),
)
const LegacyDS = lazy(() => import('@/src/pages/OnboardingLegacy'))

interface Props {
  isRetake?: boolean
  onComplete?: () => void
}

export default function Onboarding({ isRetake, onComplete }: Props = {}) {
  const { user } = useAppStore()

  if (!user) return <Loading />

  const domain = (user as unknown as { onboarding_domain?: string } | null)?.onboarding_domain

  return (
    <Suspense fallback={<Loading />}>
      {pickFlow(domain, !!user.is_employer, isRetake, onComplete)}
    </Suspense>
  )
}

function pickFlow(
  domain: string | undefined,
  isEmployer: boolean,
  isRetake?: boolean,
  onComplete?: () => void,
) {
  if (domain === 'ds') return <LegacyDS isRetake={isRetake} onComplete={onComplete} />
  if (isEmployer) return <ConstructionEmployer />
  return <ConstructionStudent />
}

function Loading() {
  return (
    <div className="p-6 space-y-4">
      <Skeleton className="h-10 w-48" />
      <Skeleton className="h-[300px]" />
    </div>
  )
}
