import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { UserProfile } from './api'
import { clearChatDb } from './chatDbSync'
import i18n from 'i18next'

const THEME_KEY = 'trajectoria-theme'

function readSharedTheme(): 'light' | 'dark' | null {
  if (typeof localStorage === 'undefined') return null
  const v = localStorage.getItem(THEME_KEY)
  return v === 'light' || v === 'dark' ? v : null
}

function writeSharedTheme(theme: 'light' | 'dark') {
  if (typeof localStorage !== 'undefined') localStorage.setItem(THEME_KEY, theme)
}

interface AppState {
  theme: 'light' | 'dark'
  setTheme: (theme: 'light' | 'dark') => void
  language: 'ru' | 'en'
  setLanguage: (lang: 'ru' | 'en') => void
  sidebarOpen: boolean
  setSidebarOpen: (open: boolean) => void
  mobileMenuOpen: boolean
  setMobileMenuOpen: (open: boolean) => void
  token: string | null
  user: UserProfile | null
  setAuth: (token: string, user: UserProfile, refresh?: string | null) => void
  setUser: (user: UserProfile) => void
  logout: () => void
  favoriteIds: string[]
  setFavoriteIds: (ids: string[]) => void
  addFavoriteId: (id: string) => void
  removeFavoriteId: (id: string) => void
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      theme: readSharedTheme() ?? 'light',
      setTheme: (theme) => {
        writeSharedTheme(theme)
        set({ theme })
      },
      language: 'ru',
      setLanguage: (language) => { i18n.changeLanguage(language); set({ language }) },
      sidebarOpen: true,
      setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
      mobileMenuOpen: false,
      setMobileMenuOpen: (mobileMenuOpen) => set({ mobileMenuOpen }),
      token: typeof localStorage !== 'undefined' ? localStorage.getItem('auth_token') : null,
      user: null,
      setAuth: (token, user, refresh) => {
        localStorage.setItem('auth_token', token)
        if (refresh) localStorage.setItem('refresh_token', refresh)
        set({ token, user })
      },
      setUser: (user) => set({ user }),
      logout: () => {
        const refresh = localStorage.getItem('refresh_token')
        localStorage.removeItem('auth_token')
        localStorage.removeItem('refresh_token')
        if (refresh) {
          fetch('/api/auth/logout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refresh_token: refresh }),
          }).catch(() => { /* best effort */ })
        }
        set({ token: null, user: null, favoriteIds: [] })
        clearChatDb()
        if ('caches' in self) {
          caches.delete('api-cache').catch(() => { /* ignore */ })
        }
      },
      favoriteIds: [],
      setFavoriteIds: (ids) => set({ favoriteIds: ids }),
      addFavoriteId: (id) => set((state) => ({
        favoriteIds: state.favoriteIds.includes(id) ? state.favoriteIds : [...state.favoriteIds, id]
      })),
      removeFavoriteId: (id) => set((state) => ({
        favoriteIds: state.favoriteIds.filter(fid => fid !== id)
      })),
    }),
    {
      name: 'hh-ds-analytics-storage',
      partialize: (state) => ({
        theme: state.theme,
        language: state.language,
        sidebarOpen: state.sidebarOpen,
      }),
      onRehydrateStorage: () => (state) => {
        if (state?.language) i18n.changeLanguage(state.language)
        const shared = readSharedTheme()
        if (state && shared && state.theme !== shared) state.theme = shared
        if (state) writeSharedTheme(state.theme)
      },
    }
  )
)
