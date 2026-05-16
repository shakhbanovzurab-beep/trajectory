// Helper for resolving a student's education direction to its thematic track.
// The track curates which catalogue options the onboarding wizard shows.
import { tracks, programTrackMap } from './catalogues/construction'

type Track = (typeof tracks)[number]

export function trackForDirection(direction: string | null | undefined): Track | undefined {
  if (!direction) return undefined
  const trackSlug = (programTrackMap as Record<string, string>)[direction]
  if (!trackSlug) return undefined
  return tracks.find(t => t.slug === trackSlug)
}
