/**
 * Singleton HTMLAudioElement.
 *
 * Зачем модуль вне React: Safari блокирует audio.play(), если он вызван не
 * в user-gesture контексте. React useEffect → setState → re-render — между
 * кликом и play() Safari теряет связь с user-gesture. Поэтому play()
 * должен вызываться синхронно из onClick handler'а.
 */

let audio: HTMLAudioElement | null = null
let currentSrc: string | null = null

function ensureAudio(): HTMLAudioElement {
  if (audio) return audio
  audio = document.createElement('audio')
  audio.preload = 'metadata'
  audio.style.display = 'none'
  document.body.appendChild(audio)
  return audio
}

export function getAudio(): HTMLAudioElement {
  return ensureAudio()
}

export function loadSrc(src: string): void {
  const a = ensureAudio()
  if (currentSrc === src) return
  currentSrc = src
  a.src = src
  a.load()
}

export function getCurrentSrc(): string | null {
  return currentSrc
}

export function play(): Promise<void> {
  const a = ensureAudio()
  return a.play()
}

export function pause(): void {
  if (audio) audio.pause()
}

export function setRate(r: number): void {
  if (audio) audio.playbackRate = r
}

export function seekTo(t: number): void {
  if (audio) {
    try { audio.currentTime = t } catch { /* noop */ }
  }
}

export function reset(): void {
  if (audio) {
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
  }
  currentSrc = null
}
