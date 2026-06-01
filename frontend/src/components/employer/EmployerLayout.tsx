import { useEffect } from 'react'
import { Outlet } from 'react-router-dom'
import EmployerSidebar from './EmployerSidebar'
import EmployerNavbar from './EmployerNavbar'
import EmployerMobileMenu from './EmployerMobileMenu'
import EmployerMobileHeader from './EmployerMobileHeader'
import { useAppStore } from '@/src/lib/store'
import { cn } from '@/src/lib/utils'
import { useGlobalWs, useWsNotifStore } from '@/src/lib/useWebSocket'
import { useIsMobile } from '@/src/lib/useMediaQuery'
import { api } from '@/src/lib/api'
import AudioEngine from '@/src/components/audio/AudioEngine'
import GlobalAudioPlayer from '@/src/components/audio/GlobalAudioPlayer'

export default function EmployerLayout() {
  const { sidebarOpen } = useAppStore()
  const isMobile = useIsMobile()
  useGlobalWs()

  useEffect(() => {
    api.getSideJobsUnreadCount()
      .then(n => useWsNotifStore.getState().setSideJobsUnread(n))
      .catch(() => {})
  }, [])

  return (
    <div className="h-screen bg-background text-foreground flex overflow-hidden">
      <EmployerSidebar />
      <div className={cn(
        "flex-1 flex flex-col transition-all duration-300 min-w-0 overflow-hidden",
        sidebarOpen ? "lg:pl-64" : "lg:pl-20"
      )}>
        <EmployerNavbar />
        <EmployerMobileHeader />
        <GlobalAudioPlayer variant="bar" />
        <main className="flex-1 overflow-y-auto p-4 md:p-6 pb-20 lg:pb-4">
          <Outlet />
        </main>
      </div>
      {isMobile && <EmployerMobileMenu />}
      <AudioEngine />
    </div>
  )
}
