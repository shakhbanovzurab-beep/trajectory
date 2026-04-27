/** Singleton loader for Yandex Maps JS API v2.1. */

const YMAPS_API_KEY = import.meta.env.VITE_YMAPS_API_KEY
if (!YMAPS_API_KEY) {
  console.warn('VITE_YMAPS_API_KEY is not set — Yandex Maps will not load')
}
const YMAPS_URL = `https://api-maps.yandex.ru/2.1/?apikey=${YMAPS_API_KEY}&lang=ru_RU`

let promise: Promise<void> | null = null

export function loadYmaps(): Promise<void> {
  if (promise) return promise
  promise = new Promise<void>((resolve, reject) => {
    const w = window as Record<string, unknown>
    if (w.ymaps) { resolve(); return }
    const script = document.createElement('script')
    script.src = YMAPS_URL
    script.async = true
    script.onload = () => {
      const ymaps = (window as Record<string, any>).ymaps // eslint-disable-line @typescript-eslint/no-explicit-any
      if (ymaps?.ready) {
        ymaps.ready(resolve)
      } else {
        reject(new Error('ymaps not available after script load'))
      }
    }
    script.onerror = () => reject(new Error('Failed to load Yandex Maps'))
    document.head.appendChild(script)
  })
  return promise
}
