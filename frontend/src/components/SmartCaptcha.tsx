import { useEffect, useRef, type CSSProperties } from 'react'
import { useAppStore } from '@/src/lib/store'

const SITE_KEY = 'ysc1_KFKuNcWLlqHqL3gc2MbWeQ8HVxkaunyQQeC4fdgld75dbfed'

declare global {
  interface Window {
    smartCaptcha?: {
      render: (container: HTMLElement | string, params: Record<string, unknown>) => number
      reset: (widgetId: number) => void
      destroy: (widgetId: number) => void
      getResponse: (widgetId: number) => string
    }
    __smartCaptchaReady?: () => void
    __smartCaptchaReadyPromise?: Promise<void>
  }
}

// The SDK is loaded via <script src=".../captcha.js?render=onload&onload=__smartCaptchaReady">
// in index.html; `__smartCaptchaReadyPromise` resolves only when the SDK's
// lazy backend bundle is fully initialised. Calling render() before that
// produces a misleading "Invalid key" error on cold visits.
function waitForCaptcha(): Promise<void> {
  if (window.smartCaptcha && !window.__smartCaptchaReadyPromise) return Promise.resolve()
  return window.__smartCaptchaReadyPromise ?? Promise.resolve()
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
    waitForCaptcha().then(() => {
      if (!aliveRef.current || !host || !window.smartCaptcha) return
      if (widgetIdRef.current !== null) return
      host.setAttribute('data-theme', 'light')
      host.innerHTML = ''
      localId = window.smartCaptcha.render(host, {
        sitekey: SITE_KEY,
        hl: 'ru',
        theme: 'light',
        invisible: false,
        shieldPosition: 'center-right',
        callback: (token: string) => { if (aliveRef.current) onTokenRef.current(token || null) },
        'error-callback': (err?: unknown) => {
          // Yandex passes an error object/code here. Surface it so we can
          // tell apart key/host/network problems from token expiry.
          // eslint_disable-next-line no-console
          console.warn('[SmartCaptcha] error-callback:', err, 'host=', window.location.hostname)
          if (aliveRef.current) onTokenRef.current(null)
        },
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
