import { useCallback, useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { sideJobApi, SideJobNotifSummary, SideJobNotifJobCount } from '@/src/lib/sideJobApi'
import { useWsNotifStore } from '@/src/lib/useWebSocket'

const EMPTY: SideJobNotifSummary = { total: 0, per_job: {}, recent: [] }
const ZERO: SideJobNotifJobCount = { total: 0, chat: 0, submissions: 0, other: 0 }
const KEY = ['side-job-notif-summary']

/**
 * Shared source of truth for side-job notification counters.
 * Drives the nav badge, per-card badges, per-tab badges and the dropdown.
 * Refetches whenever a live `side_job_notification` bumps the WS store.
 */
export function useSideJobNotifications() {
  const qc = useQueryClient()
  const liveCount = useWsNotifStore(s => s.unreadSideJobs)
  const setSideJobsUnread = useWsNotifStore(s => s.setSideJobsUnread)

  const { data } = useQuery({
    queryKey: KEY,
    queryFn: sideJobApi.notifSummary,
    staleTime: 10_000,
  })

  // A live WS notification increments the store — pull the fresh breakdown.
  useEffect(() => {
    qc.invalidateQueries({ queryKey: KEY })
  }, [liveCount, qc])

  // Keep the nav badge in sync with the authoritative unread total.
  useEffect(() => {
    if (data) setSideJobsUnread(data.total)
  }, [data, setSideJobsUnread])

  const summary = data ?? EMPTY

  const forJob = (jobId: string): SideJobNotifJobCount => summary.per_job[jobId] ?? ZERO

  const markJobRead = useCallback(async (jobId: string, tab?: string) => {
    const res = await sideJobApi.markJobNotifRead(jobId, tab)
    if (res.marked > 0) qc.invalidateQueries({ queryKey: KEY })
  }, [qc])

  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: KEY }), [qc])

  return { summary, forJob, markJobRead, refresh }
}
