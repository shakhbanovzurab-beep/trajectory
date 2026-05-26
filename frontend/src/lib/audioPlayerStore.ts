import { create } from 'zustand'
import * as ac from './audioController'

export interface AudioTrack {
  id: string
  src: string
  title: string
  subtitle?: string
  duration: number
}

interface AudioPlayerState {
  track: AudioTrack | null
  isPlaying: boolean
  currentTime: number
  duration: number
  playbackRate: number
  /** Загружает дорожку и СИНХРОННО запускает play(), чтобы Safari
   *  не потерял user-gesture. Возвращает Promise — но play уже стартовал. */
  load: (track: AudioTrack) => void
  setIsPlaying: (v: boolean) => void
  setCurrentTime: (t: number) => void
  setDuration: (d: number) => void
  togglePlay: () => void
  setRate: (r: number) => void
  stop: () => void
  requestSeek: (t: number) => void
}

export const useAudioPlayer = create<AudioPlayerState>((set, get) => ({
  track: null,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  playbackRate: 1,

  load: (track) => {
    ac.loadSrc(track.src)
    ac.setRate(get().playbackRate)
    // Синхронно стартуем play(), чтобы Safari увидел user-gesture.
    ac.play().catch(() => set({ isPlaying: false }))
    set({
      track,
      isPlaying: true,
      currentTime: 0,
      duration: track.duration,
    })
  },

  setIsPlaying: (v) => set({ isPlaying: v }),
  setCurrentTime: (t) => set({ currentTime: t }),
  setDuration: (d) => set((s) => (d > s.duration ? { duration: d } : {})),

  togglePlay: () => {
    const playing = get().isPlaying
    if (playing) {
      ac.pause()
      set({ isPlaying: false })
    } else {
      ac.play().catch(() => set({ isPlaying: false }))
      set({ isPlaying: true })
    }
  },

  setRate: (r) => {
    ac.setRate(r)
    set({ playbackRate: r })
  },

  stop: () => {
    ac.reset()
    set({
      track: null, isPlaying: false, currentTime: 0, duration: 0, playbackRate: 1,
    })
  },

  requestSeek: (t) => {
    ac.seekTo(t)
    set({ currentTime: t })
  },
}))
