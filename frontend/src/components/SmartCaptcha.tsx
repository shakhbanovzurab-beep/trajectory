import { useEffect, useRef, type CSSProperties } from 'react'
import { useAppStore } from '@/src/lib/store'

const SCRIPT_URL = 'https://smartcaptcha.yandexcloud.net/captcha.js'
const SITE_KEY = 'ysc1_KFKuNcWLlqHqL3gc2MbWeQ8HVxkaunyQQeC4fdgld75dbfed'

declare global {
  interface Window {
    smartCaptcha?: {
      render: (container: HTMLElement | string, params: Record<string, unknown>) => number
      reset: (widgetId: number) => void
      destroy: (widgetId: number) => void
      getResponse: (widgetId: number) => string
    }
  }
}

let scriptPromise: Promise<void> | null = null

function loadScript(): Promise<void> {
  if (window.smartCaptcha) return Promise.resolve()
  if (scriptPromise) return scriptPromise
  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${SCRIPT_URL}"]`) as HTMLScriptElement | null
    if (existing) {
      if (window.smartCaptcha) { resolve(); return }
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error('captcha load failed')), { once: true })
      return
    }
    const s = document.createElement('script')
    s.src = SCRIPT_URL; s.async = true
    s.onload = () => resolve()
    s.onerror = () => reject(new Error('captcha load failed'))
    document.head.appendChild(s)
  })
  return scriptPromise
}

interface Props {
  onToken: (token: string | null) => void
  resetSignal?: number
}

// Yandex SmartCaptcha renders inside a cross-origin iframe, so we cannot
// restyle it. The vendor's `theme: 'dark'` paints a white slider handle with
// a white chevron (invisible). We pin the widget to `light` and, in dark
// mode, invert the wrapper with a CSS filter — the white card turns the
// same near-black as the page background (seamless), and the dark slider
// handle with white chevron flips into a white handle with a black chevron.
export function SmartCaptcha({ onToken, resetSignal = 0 }: Props) {
  const theme = useAppStore(s => s.theme)
  const ref = useRef<HTMLDivElement>(null)
  const widgetIdRef = useRef<number | null>(null)
  const aliveRef = useRef(true)
  const onTokenRef = useRef(onToken)
  onTokenRef.current = onToken

  useEffect(() => {
    aliveRef.current = true
    const host = ref.current
    if (!host) return

    let localId: number | null = null
    loadScript().then(() => {
      if (!aliveRef.current || !host || !window.smartCaptcha) return
      host.setAttribute('data-theme', 'light')
      localId = window.smartCaptcha.render(host, {
        sitekey: SITE_KEY,
        hl: 'ru',
        theme: 'light',
        invisible: false,
        shieldPosition: 'center-right',
        callback: (token: string) => { if (aliveRef.current) onTokenRef.current(token || null) },
        'error-callback': () => { if (aliveRef.current) onTokenRef.current(null) },
      })
      widgetIdRef.current = localId
    }).catch(() => {})

    return () => {
      aliveRef.current = false
      const id = widgetIdRef.current ?? localId
      widgetIdRef.current = null
      if (id !== null && window.smartCaptcha) {
        try { window.smartCaptcha.destroy(id) } catch { /* noop */ }
      }
    }
  }, [])

  useEffect(() => {
    if (resetSignal === 0) return
    const id = widgetIdRef.current
    if (id !== null && window.smartCaptcha) {
      try { window.smartCaptcha.reset(id) } catch { /* noop */ }
      onTokenRef.current(null)
    }
  }, [resetSignal])

  const wrapperStyle: CSSProperties = theme === 'dark'
    ? { filter: 'invert(1) hue-rotate(180deg) brightness(0.96)' }
    : {}

  return (
    <div className="smart-captcha flex justify-center" style={wrapperStyle}>
      <div ref={ref} data-theme="light" style={{ minHeight: 92 }} />
    </div>
  )
}
