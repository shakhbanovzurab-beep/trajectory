/**
 * Analytics tracker — collects browser/device data and sends page views to the backend.
 */

const SESSION_KEY = 'trajectory-session-id'

function getSessionId(): string {
  let sid = sessionStorage.getItem(SESSION_KEY)
  if (!sid) {
    sid = crypto.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36)
    sessionStorage.setItem(SESSION_KEY, sid)
  }
  return sid
}

function getUTM(): { utm_source?: string; utm_medium?: string; utm_campaign?: string } {
  const params = new URLSearchParams(window.location.search)
  return {
    utm_source: params.get('utm_source') || undefined,
    utm_medium: params.get('utm_medium') || undefined,
    utm_campaign: params.get('utm_campaign') || undefined,
  }
}

function getConnectionType(): string | undefined {
  const nav = navigator as any
  return nav.connection?.effectiveType || nav.connection?.type || undefined
}

function isPWA(): string {
  if (window.matchMedia('(display-mode: standalone)').matches) return 'standalone'
  if ((navigator as any).standalone) return 'standalone'
  return 'browser'
}

function getTheme(): string {
  try {
    const stored = JSON.parse(localStorage.getItem('hh-ds-analytics-storage') || '{}')
    return stored?.state?.theme || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
  } catch {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
}

function collectPayload(path: string, duration?: number) {
  const utm = getUTM()
  return {
    session_id: getSessionId(),
    path,
    referrer: document.referrer || undefined,
    duration,
    // screen
    screen_width: screen.width,
    screen_height: screen.height,
    viewport_width: window.innerWidth,
    viewport_height: window.innerHeight,
    pixel_ratio: window.devicePixelRatio,
    // locale
    language: navigator.language,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    // network
    connection_type: getConnectionType(),
    // context
    is_pwa: isPWA(),
    theme: getTheme(),
    touch_support: String('ontouchstart' in window || navigator.maxTouchPoints > 0),
    cookies_enabled: String(navigator.cookieEnabled),
    do_not_track: navigator.doNotTrack || 'unset',
    // utm
    ...utm,
  }
}

let pageEnterTime = Date.now()
let currentPath = ''

function sendBeacon(path: string, duration?: number) {
  const payload = collectPayload(path, duration)
  const token = (() => {
    try {
      return JSON.parse(localStorage.getItem('hh-ds-analytics-storage') || '{}')?.state?.token
    } catch { return null }
  })()

  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers['Authorization'] = `Bearer ${token}`

  // Use sendBeacon for reliability on page unload, fetch otherwise
  if (duration !== undefined && navigator.sendBeacon && navigator.onLine) {
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' })
    navigator.sendBeacon('/api/collect', blob)
  } else {
    fetch('/api/collect', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {})
  }
}

/** Call on each route change */
export function trackPageView(path: string) {
  // Send duration for previous page
  if (currentPath) {
    const duration = (Date.now() - pageEnterTime) / 1000
    if (duration > 0.5) {
      sendBeacon(currentPath, duration)
    }
  }

  currentPath = path
  pageEnterTime = Date.now()

  // Send new page view
  sendBeacon(path)
}

/** Initialize tracker — call once at app startup */
export function initTracker() {
  // Track initial page
  trackPageView(window.location.pathname)

  // Send duration on page unload
  window.addEventListener('beforeunload', () => {
    if (!currentPath || !navigator.onLine) return
    const duration = (Date.now() - pageEnterTime) / 1000
    if (duration > 0.5) {
      const blob = new Blob([JSON.stringify(collectPayload(currentPath, duration))], { type: 'application/json' })
      navigator.sendBeacon('/api/collect', blob)
    }
  })

  // Track visibility changes (tab switch)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden' || !currentPath || !navigator.onLine) return
    const duration = (Date.now() - pageEnterTime) / 1000
    if (duration > 0.5) {
      const blob = new Blob([JSON.stringify(collectPayload(currentPath, duration))], { type: 'application/json' })
      navigator.sendBeacon('/api/collect', blob)
    }
  })
}
