import { useEffect } from 'react'
import { Outlet } from 'react-router-dom'
import Sidebar from './Sidebar'
import Navbar from './Navbar'
import MobileMenu from './MobileMenu'
import AudioEngine from '@/src/components/audio/AudioEngine'
import GlobalAudioPlayer from '@/src/components/audio/GlobalAudioPlayer'
import { useAppStore } from '@/src/lib/store'
import { cn } from '@/src/lib/utils'
import { useGlobalWs, useWsNotifStore } from '@/src/lib/useWebSocket'
import { api } from '@/src/lib/api'
import { isProUser } from '@/src/components/ProGate.utils'

export default function Layout() {
  const { sidebarOpen, user } = useAppStore()
  useGlobalWs()

  // Prefetch unread counts for sidebar badges on mount
  useEffect(() => {
    if (!user) return
    api.getInvitationsUnreadCount().then(({ pending, new_messages }) => {
      const s = useWsNotifStore.getState()
      s.setInvitationsUnread(pending)
      s.setMessagesUnread(new_messages)
    }).catch(() => {})
    api.getSideJobsUnreadCount().then((n) => {
      useWsNotifStore.getState().setSideJobsUnread(n)
    }).catch(() => {})
    if (!isProUser(user)) return
    api.getDMConversations().then((convos) => {
      const counts: Record<string, number> = {}
      for (const c of convos) {
        if (c.unread_count > 0) counts[c.user_id] = c.unread_count
      }
      useWsNotifStore.getState().setDMUnread(counts)
    }).catch(() => {})
    api.getChannels().then((channels) => {
      const counts: Record<string, number> = {}
      for (const c of channels) {
        if ((c.unread_count || 0) > 0) counts[c.slug] = c.unread_count as number
      }
      useWsNotifStore.getState().setChannelUnread(counts)
    }).catch(() => {})
  }, [user])

  return (
    <div className="h-screen bg-background text-foreground flex overflow-hidden">
      <Sidebar />
      <MobileMenu />
      <div className={cn(
        "flex-1 flex flex-col transition-all duration-300 min-w-0 overflow-hidden",
        sidebarOpen ? "lg:pl-64" : "lg:pl-20"
      )}>
        <Navbar />
        <GlobalAudioPlayer variant="bar" />
        <main className="flex-1 overflow-y-auto p-4 md:p-6 pb-20 lg:pb-4">
          <Outlet />
        </main>
      </div>
      <AudioEngine />
    </div>
  )
}
