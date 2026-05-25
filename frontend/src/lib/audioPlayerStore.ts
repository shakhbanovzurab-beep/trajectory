import { create } from 'zustand'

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
  load: (track: AudioTrack) => void
  setIsPlaying: (v: boolean) => void
  setCurrentTime: (t: number) => void
  setDuration: (d: number) => void
  togglePlay: () => void
  setRate: (r: number) => void
  stop: () => void
  /** Requested seek target (seconds). GlobalAudioPlayer applies it and resets. */
  seekTo: number | null
  requestSeek: (t: number) => void
  consumeSeek: () => void
}

export const useAudioPlayer = create<AudioPlayerState>((set) => ({
  track: null,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  playbackRate: 1,
  seekTo: null,
  load: (track) => set({
    track,
    isPlaying: true,
    currentTime: 0,
    duration: track.duration,
    seekTo: 0,
  }),
  setIsPlaying: (v) => set({ isPlaying: v }),
  setCurrentTime: (t) => set({ currentTime: t }),
  setDuration: (d) => set((s) => (d > s.duration ? { duration: d } : {})),
  togglePlay: () => set((s) => ({ isPlaying: !s.isPlaying })),
  setRate: (r) => set({ playbackRate: r }),
  stop: () => set({
    track: null, isPlaying: false, currentTime: 0, duration: 0, playbackRate: 1, seekTo: null,
  }),
  requestSeek: (t) => set({ seekTo: t }),
  consumeSeek: () => set({ seekTo: null }),
}))
