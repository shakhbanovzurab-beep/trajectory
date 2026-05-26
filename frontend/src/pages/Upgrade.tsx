import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, Zap } from 'lucide-react'
import { useAppStore } from '@/src/lib/store'
import { Button } from '@/src/components/ui/button'
import { useSeoMeta } from '@/src/hooks/useSeoMeta'
import { isProUser } from '@/src/components/ProGate.utils'

function formatPrice(n: number): string {
  return n.toLocaleString('ru-RU') + ' ₽'
}

type UpgradeLang = 'ru' | 'en'

const UPGRADE_T = {
  ru: {
    heroTag: 'Апгрейд до Pro',
    title: 'Простые тарифы',
    subtitle: 'Базовый доступ — бесплатно навсегда. Pro — для серьёзных карьерных шагов.',
    alreadyPro: 'У вас уже Pro!',
    alreadyProDesc: 'Все функции платформы открыты.',
    toHome: 'На главную',
    paying: 'Переход к оплате…',
    payError: 'Ошибка оплаты',
    payFail: 'Не удалось инициировать оплату',
    seoTitle: 'Перейти на Pro | Траектория',
    seoDesc: 'Разблокируйте тренажёр собеседований, сообщества и безлимитный AI.',
    plans: {
      free: {
        name: 'Бесплатно', price: '₽0', per: 'навсегда',
        features: ['Актуальные вакансии DS / ML', 'Аналитика рынка (зарплаты, тренды)', 'Рекомендации', 'AI-Ассистент'],
        cta: 'Ваш текущий план',
      },
      pro: {
        name: 'Pro', per: '/мес', badge: 'Популярный',
        features: ['Всё из бесплатной версии', 'Закрытое профессиональное сообщество', 'Тренажёр собеседований', 'Уведомления по сохранённым поискам', 'Доступ к закрытым вакансиям', 'Книги по закупочным ценам от издательства'],
        cta: 'Перейти на Pro',
      },
      annual: {
        name: 'Pro Годовой', per: '/год',
        saveLabel: (s: string) => `Экономия ${s}`,
        features: (m: string, p: string) => ['Всё из Pro', `${m} в месяц вместо ${p}`, 'Приоритетная поддержка', 'Ранний доступ к новым функциям'],
        cta: 'Выбрать годовой',
      },
    },
  },
  en: {
    heroTag: 'Upgrade to Pro',
    title: 'Simple pricing',
    subtitle: 'Basic access — free forever. Pro — for serious career moves.',
    alreadyPro: 'You already have Pro!',
    alreadyProDesc: 'All platform features are unlocked.',
    toHome: 'Go home',
    paying: 'Redirecting to payment…',
    payError: 'Payment error',
    payFail: 'Failed to initiate payment',
    seoTitle: 'Upgrade to Pro | Trajectory',
    seoDesc: 'Unlock interview trainer, communities, and unlimited AI.',
    plans: {
      free: {
        name: 'Free', price: '$0', per: 'forever',
        features: ['Latest DS / ML jobs', 'Market analytics (salaries, trends)', 'Recommendations', 'AI Assistant'],
        cta: 'Your current plan',
      },
      pro: {
        name: 'Pro', per: '/mo', badge: 'Popular',
        features: ['Everything in Free', 'Private professional community', 'Interview trainer', 'Alerts for saved searches', 'Access to private jobs', 'Books at publisher wholesale prices'],
        cta: 'Upgrade to Pro',
      },
      annual: {
        name: 'Pro Annual', per: '/yr',
        saveLabel: (s: string) => `Save ${s}`,
        features: (m: string, p: string) => ['Everything in Pro', `${m} per month instead of ${p}`, 'Priority support', 'Early access to new features'],
        cta: 'Choose annual',
      },
    },
  },
} as const

function buildPlans(proPrice: number, annualPrice: number, lang: UpgradeLang) {
  const monthlyFromAnnual = Math.round(annualPrice / 12)
  const saving = proPrice * 12 - annualPrice
  const t = UPGRADE_T[lang].plans
  return [
    {
      key: 'free',
      name: t.free.name,
      price: t.free.price,
      per: t.free.per,
      highlight: false,
      badge: null as string | null,
      save: null as string | null,
      features: t.free.features as readonly string[],
      cta: t.free.cta,
    },
    {
      key: 'pro',
      name: t.pro.name,
      price: formatPrice(proPrice),
      per: t.pro.per,
      highlight: true,
      badge: t.pro.badge as string | null,
      save: null,
      features: t.pro.features as readonly string[],
      cta: t.pro.cta,
    },
    {
      key: 'annual',
      name: t.annual.name,
      price: formatPrice(annualPrice),
      per: t.annual.per,
      highlight: false,
      badge: null,
      save: saving > 0 ? t.annual.saveLabel(formatPrice(saving)) : null,
      features: t.annual.features(formatPrice(monthlyFromAnnual), formatPrice(proPrice)),
      cta: t.annual.cta,
    },
  ]
}

export default function Upgrade() {
  const { user, token, language } = useAppStore()
  const lang: UpgradeLang = language === 'en' ? 'en' : 'ru'
  const tr = UPGRADE_T[lang]
  const navigate = useNavigate()
  const [paying, setPaying] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const isPro = isProUser(user)

  const { data: planData } = useQuery({
    queryKey: ['payment-plans'],
    queryFn: () => fetch('/api/payments/plans').then((r) => r.json()),
    staleTime: 60_000,
  })

  const plans = planData?.pro && planData?.annual
    ? buildPlans(planData.pro.price, planData.annual.price, lang)
    : buildPlans(990, 7900, lang)

  useSeoMeta({ title: tr.seoTitle, description: tr.seoDesc })

  const handleClick = async (planKey: string) => {
    if (planKey === 'free') return
    setError(null)
    setPaying(planKey)
    try {
      const r = await fetch('/api/payments/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ plan: planKey }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data?.detail?.message || data?.detail || tr.payError)
      const { safeRedirect } = await import('@/src/lib/utils')
      safeRedirect(data.payment_url)
    } catch (e: unknown) {
      setPaying(null)
      setError(e instanceof Error ? e.message : tr.payFail)
    }
  }

  if (isPro) {
    return (
      <div className="max-w-lg mx-auto py-20 text-center space-y-4">
        <CheckCircle2 className="size-12 text-emerald-500 mx-auto" />
        <h1 className="text-2xl font-bold">{tr.alreadyPro}</h1>
        <p className="text-muted-foreground">{tr.alreadyProDesc}</p>
        <Button onClick={() => navigate('/dashboard')}>{tr.toHome}</Button>
      </div>
    )
  }

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <div className="text-center space-y-2">
        <div className="inline-flex items-center gap-2 text-blue-500 font-medium text-sm mb-2">
          <Zap className="size-4" /> {tr.heroTag}
        </div>
        <h1 className="text-3xl font-bold">{tr.title}</h1>
        <p className="text-muted-foreground">{tr.subtitle}</p>
      </div>

      {error && (
        <div className="rounded-lg bg-red-500/10 border border-red-500/20 text-red-500 text-sm px-4 py-3 text-center">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
        {plans.map((plan) => (
          <div
            key={plan.key}
            className={`rounded-2xl border p-7 flex flex-col gap-5 relative ${
              plan.highlight
                ? 'border-blue-500 bg-blue-500/5 shadow-xl shadow-blue-500/10'
                : 'border-border/60 bg-card/40'
            }`}
          >
            {plan.badge && (
              <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-blue-500 text-white text-xs font-semibold">
                {plan.badge}
              </span>
            )}
            <div>
              <p className="text-sm font-medium text-muted-foreground mb-1">{plan.name}</p>
              <div className="flex items-end gap-1">
                <span className="text-4xl font-extrabold">{plan.price}</span>
                <span className="text-muted-foreground text-sm mb-1">{plan.per}</span>
              </div>
              {plan.save && (
                <span className="inline-block mt-1 text-xs font-medium text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                  {plan.save}
                </span>
              )}
            </div>
            <ul className="space-y-2.5 flex-1">
              {plan.features.map((f) => (
                <li key={f} className="flex items-start gap-2 text-sm">
                  <span className="text-emerald-500 mt-0.5 shrink-0">✓</span>
                  <span className="text-muted-foreground">{f}</span>
                </li>
              ))}
            </ul>
            <Button
              className="w-full"
              variant={plan.highlight ? 'default' : 'outline'}
              disabled={plan.key === 'free' || paying === plan.key}
              onClick={() => handleClick(plan.key)}
            >
              {paying === plan.key ? tr.paying : plan.cta}
            </Button>
          </div>
        ))}
      </div>
    </div>
  )
}
