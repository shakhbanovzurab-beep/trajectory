import { clsx, type ClassValue } from "clsx"
import { isValidPhoneNumber } from "react-phone-number-input"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$', EUR: '€', RUR: '₽', RUB: '₽',
  KZT: '₸', UZS: 'сўм', BYR: 'Br', KGS: 'сом', GEL: '₾',
}

const TRUSTED_REDIRECT_DOMAINS = [
  'securepay.tinkoff.ru', 'tbank.ru', 'x-trajectory.ru',
  'hh.ru', 'oauth.telegram.org',
]

function _isSafeUrl(url: string): boolean {
  try {
    const parsed = new URL(url, window.location.origin)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false
    if (parsed.origin === window.location.origin) return true
    const host = parsed.hostname
    return TRUSTED_REDIRECT_DOMAINS.some(d => host === d || host.endsWith('.' + d))
  } catch {
    return false
  }
}

export function safeRedirect(url: string): void {
  if (_isSafeUrl(url)) window.location.href = url
}

export function safeOpenInNewTab(url: string): void {
  if (_isSafeUrl(url)) window.open(url, '_blank', 'noopener,noreferrer')
}

export function isValidPhone(value: string): boolean {
  if (!value) return false
  try {
    return isValidPhoneNumber(value)
  } catch {
    return false
  }
}

export function formatSalary(n: number, currency?: string | null): string {
  const code = currency || 'RUR'
  const sym = CURRENCY_SYMBOLS[code]
  if (code === 'USD' || code === 'EUR') return `${sym}${n.toLocaleString()}`
  return `${n.toLocaleString()} ${sym || code}`
}
