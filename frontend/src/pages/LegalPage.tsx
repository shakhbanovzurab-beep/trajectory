import { useState, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { ArrowLeft, Sun, Moon } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { useAppStore } from '@/src/lib/store'
import { useSeoMeta } from '@/src/hooks/useSeoMeta'

type Locale = 'ru' | 'en'
type Slug = 'privacy' | 'terms' | 'consent' | 'consent-marketing' | 'cookies' | 'recommendations'

interface LegalPageProps {
  slug: Slug
}

const TITLES: Record<Slug, Record<Locale, string>> = {
  privacy: { ru: 'Политика конфиденциальности', en: 'Privacy Policy' },
  terms: { ru: 'Пользовательское соглашение', en: 'Terms of Use' },
  consent: { ru: 'Согласие на обработку ПДн', en: 'Consent to Processing of Personal Data' },
  'consent-marketing': { ru: 'Согласие на рассылки', en: 'Marketing Communications' },
  cookies: { ru: 'Политика cookies', en: 'Cookie Policy' },
  recommendations: {
    ru: 'Правила применения рекомендательных технологий',
    en: 'Recommendation Technologies Policy',
  },
}

const LABELS = {
  ru: { back: 'На главную', unavailable: 'Документ временно недоступен.', other: 'English', loading: 'Загрузка…' },
  en: { back: 'Home', unavailable: 'The document is temporarily unavailable.', other: 'Русский', loading: 'Loading…' },
}

const CURRENT_YEAR = new Date().getFullYear()

function detectLocale(): Locale {
  try {
    const stored = localStorage.getItem('trajectory-lang')
    if (stored === 'en' || stored === 'ru') return stored
    return navigator.language?.toLowerCase().startsWith('en') ? 'en' : 'ru'
  } catch {
    return 'ru'
  }
}

async function fetchLegal(slug: Slug, locale: Locale): Promise<string> {
  const res = await fetch(`/legal/${locale}/${slug}.md`)
  if (!res.ok) throw new Error('not_found')
  return res.text()
}

export default function LegalPage({ slug }: LegalPageProps) {
  const { theme, setTheme } = useAppStore()
  const [locale, setLocale] = useState<Locale>(detectLocale)

  useEffect(() => {
    try { localStorage.setItem('trajectory-lang', locale) } catch { /* ignore */ }
  }, [locale])

  const { data: markdown, isError, isLoading } = useQuery({
    queryKey: ['legal-doc', slug, locale],
    queryFn: () => fetchLegal(slug, locale),
    staleTime: 1000 * 60 * 60,
  })

  const t = LABELS[locale]
  const title = TITLES[slug][locale]
  const brand = locale === 'en' ? 'Trajectory' : 'Траектория'
  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark')
  const toggleLocale = () => setLocale(locale === 'ru' ? 'en' : 'ru')

  useSeoMeta({
    title: `${title} — ${brand}`,
    description: locale === 'en'
      ? `${title} — official legal document of the Trajectory platform (x-trajectory.ru).`
      : `${title} — официальный юридический документ платформы «Траектория» (x-trajectory.ru).`,
    canonical: `https://x-trajectory.ru/legal/${slug}`,
  })

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b border-border/50 bg-background/80 backdrop-blur-sm">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2">
            <img src="/logo-black.svg" alt={brand} className="h-6 dark:hidden" />
            <img src="/logo-white.svg" alt={brand} className="h-6 hidden dark:block" />
          </Link>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={toggleLocale} aria-label="Switch language">
              <span className="text-xs font-bold">{t.other}</span>
            </Button>
            <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle theme" className="size-9">
              {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link to="/"><ArrowLeft className="size-4 mr-1" /> {t.back}</Link>
            </Button>
          </div>
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-4 py-10 sm:py-14">
        <h1 className="sr-only">{title}</h1>
        {isLoading && (
          <p className="text-muted-foreground text-sm">{t.loading}</p>
        )}
        {isError && (
          <p className="text-muted-foreground">{t.unavailable}</p>
        )}
        {!isError && markdown && (
          <article className="legal-prose">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{markdown}</ReactMarkdown>
          </article>
        )}
      </main>
      <footer className="border-t border-border/30 py-6 text-center text-xs text-muted-foreground">
        &copy; {CURRENT_YEAR} {brand} · info@x-trajectory.ru
      </footer>
    </div>
  )
}
