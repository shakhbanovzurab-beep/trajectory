import { Outlet } from 'react-router-dom'
import AdminSidebar from './AdminSidebar'
import AdminMobileMenu from './AdminMobileMenu'
import { useAppStore } from '@/src/lib/store'
import { cn } from '@/src/lib/utils'
import { useIsMobile } from '@/src/lib/useMediaQuery'
import Logo from '../layout/Logo'
import { Button } from '@/src/components/ui/button'
import { Sun, Moon } from 'lucide-react'
import GlobalAudioPlayer from '@/src/components/audio/GlobalAudioPlayer'
import AudioEngine from '@/src/components/audio/AudioEngine'

export default function AdminLayout() {
  const { sidebarOpen, theme, setTheme } = useAppStore()
  const isMobile = useIsMobile()

  return (
    <div className="h-screen bg-background text-foreground flex overflow-hidden">
      <AdminSidebar />
      <div className={cn(
        "flex-1 flex flex-col transition-all duration-300 min-w-0 overflow-hidden",
        sidebarOpen ? "lg:pl-64" : "lg:pl-20"
      )}>
        {/* Mobile top header */}
        <header className="lg:hidden sticky top-0 z-40 bg-card border-b h-14 flex items-center justify-between px-4 shrink-0 gap-2">
          <Logo className="h-5" />
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </Button>
        </header>
        <GlobalAudioPlayer variant="bar" />

        <main className="flex-1 p-4 md:p-6 overflow-y-auto min-h-0 pb-20 lg:pb-6">
          <Outlet />
        </main>
      </div>
      {isMobile && <AdminMobileMenu />}
      <AudioEngine />
    </div>
  )
}
