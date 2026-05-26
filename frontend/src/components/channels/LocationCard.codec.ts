const LOCATION_PREFIX = '__LOCATION__'

export interface LocationData {
  lat: number
  lng: number
  address?: string
}

export function encodeLocation(data: LocationData): string {
  return LOCATION_PREFIX + JSON.stringify(data)
}

export function decodeLocation(text: string): LocationData | null {
  if (!text.startsWith(LOCATION_PREFIX)) return null
  try {
    return JSON.parse(text.slice(LOCATION_PREFIX.length)) as LocationData
  } catch {
    return null
  }
}
