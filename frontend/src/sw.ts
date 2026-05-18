/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching'
import { registerRoute } from 'workbox-routing'
import { CacheFirst, NetworkFirst, NetworkOnly } from 'workbox-strategies'
import { CacheableResponsePlugin } from 'workbox-cacheable-response'
import { ExpirationPlugin } from 'workbox-expiration'

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: { url: string; revision: string | null }[]
}

self.skipWaiting()
clientsClaim()

// Корень «/» — это статический лендинг, который отдаёт nginx.
// Регистрируем ДО precacheAndRoute: иначе precache по directoryIndex
// подставляет SPA-shell index.html на «/», SPA-роут «/» (StaticLandingRedirect)
// делает window.location.replace('/') — и страница зацикливается в перезагрузке.
registerRoute(({ url }) => url.pathname === '/', new NetworkOnly())

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

// ─── Runtime caching ─────────────────────────────────────────────────────────

registerRoute(
  ({ url }) => url.hostname === 'fonts.googleapis.com',
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 365 * 24 * 60 * 60 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
)

registerRoute(
  ({ url }) => url.hostname === 'fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 365 * 24 * 60 * 60 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
)

registerRoute(
  ({ url }) => url.pathname.startsWith('/api/auth/'),
  new NetworkOnly(),
)

const PRIVATE_API_PATHS = [
  '/messages',
  '/api/dm/',
  '/api/channels/',
  '/api/employer/candidates',
  '/api/employer/invitations',
  '/api/notifications',
  '/api/interview/sessions',
  '/api/neuro-lawyer',
  '/api/chat',
  '/api/shop/orders',
  '/api/shop/cart',
  '/api/auth/me',
]

registerRoute(
  ({ url }) => PRIVATE_API_PATHS.some(p => url.pathname.includes(p)),
  new NetworkOnly(),
)

registerRoute(
  ({ url }) => url.pathname.startsWith('/api/'),
  new NetworkFirst({
    cacheName: 'api-cache',
    networkTimeoutSeconds: 30,
    plugins: [
      new ExpirationPlugin({ maxEntries: 50, maxAgeSeconds: 5 * 60 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
)

// ─── Push notifications ───────────────────────────────────────────────────────

interface PushPayload {
  title?: string
  body?: string
  url?: string
}

async function isAppInForeground(): Promise<boolean> {
  const windowClients = await self.clients.matchAll({
    type: 'window',
    includeUncontrolled: true,
  })
  return windowClients.some(
    (c) => (c as WindowClient).visibilityState === 'visible',
  )
}

async function handlePush(payload: PushPayload): Promise<void> {
  // The app is open and focused — the in-app handler already plays a sound
  // and updates the badge, so a banner would just duplicate it. Skipping is
  // safe here: browsers don't penalise a silent push while a window is visible.
  if (await isAppInForeground()) return

  const title = payload.title ?? 'Траектория'
  const url = payload.url ?? '/'
  await self.registration.showNotification(title, {
    body: payload.body ?? '',
    icon: '/favicon.svg',
    badge: '/favicon.svg',
    data: { url },
    // Tag per destination so different chats stack, repeats from the same
    // chat collapse into one notification.
    tag: `trajectory-push:${url}`,
    renotify: true,
    requireInteraction: false,
  } as NotificationOptions)
}

self.addEventListener('push', (event: PushEvent) => {
  if (!event.data) return

  let payload: PushPayload = {}
  try {
    payload = event.data.json() as PushPayload
  } catch {
    payload = { body: event.data.text() }
  }

  event.waitUntil(handlePush(payload))
})

// ─── Notification click ───────────────────────────────────────────────────────

function toSafeTarget(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length === 0) return '/'
  // Only allow same-origin relative paths starting with '/'.
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw
  try {
    const parsed = new URL(raw, self.location.origin)
    if (parsed.origin === self.location.origin) return parsed.pathname + parsed.search + parsed.hash
  } catch { /* ignore */ }
  return '/'
}

self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close()
  const target = toSafeTarget(event.notification.data?.url)

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        const existing = windowClients.find((c) => 'focus' in c) as WindowClient | undefined
        if (existing) return existing.focus()
        return self.clients.openWindow(target)
      }),
  )
})

export {}
