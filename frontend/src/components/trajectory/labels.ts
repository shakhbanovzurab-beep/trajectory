import { anySlugLabel } from '@/src/lib/internshipsLabels'

// Render a trajectory slug as a human-readable label: prefer the construction
// catalogue, otherwise clean up the raw slug (underscores → spaces, capitalised).
export function pretty(slug: string): string {
  const known = anySlugLabel(slug)
  if (known) return known
  const text = slug.replace(/_/g, ' ').trim()
  return text.charAt(0).toUpperCase() + text.slice(1)
}
