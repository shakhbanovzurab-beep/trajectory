import { Link, Outlet } from 'react-router-dom'
import { useAppStore } from '@/src/lib/store'

export default function ShopPublicShell() {
  const { language } = useAppStore()
  const isRu = language === 'ru'
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="border-b">
        <div className="container mx-auto flex items-center justify-between px-4 h-14">
          <Link to="/" className="font-bold text-lg">Datrix</Link>
          <nav className="flex items-center gap-3 text-sm">
            <Link to="/shop" className="hover:text-primary">{isRu ? 'Магазин' : 'Shop'}</Link>
            <Link to="/upgrade" className="hover:text-primary">Pro</Link>
            <Link to="/login" className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90">
              {isRu ? 'Войти' : 'Sign in'}
            </Link>
          </nav>
        </div>
      </header>
      <main className="flex-1 container mx-auto px-4 py-4 md:py-6">
        <Outlet />
      </main>
    </div>
  )
}
