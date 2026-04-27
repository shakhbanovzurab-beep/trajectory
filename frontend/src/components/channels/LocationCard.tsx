import { useState } from 'react'
import { MapPin, Eye } from 'lucide-react'
import { cn } from '@/src/lib/utils'
import { useAppStore } from '@/src/lib/store'

const LOCATION_PREFIX = '__LOCATION__'

interface LocationData {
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

interface Props {
  data: LocationData
  isOwn: boolean
}

function tileUrl(lat: number, lng: number, zoom: number, dark: boolean): string {
  const n = 2 ** zoom
  const x = Math.floor(((lng + 180) / 360) * n)
  const latRad = (lat * Math.PI) / 180
  const y = Math.floor((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2 * n)
  const base = dark
    ? 'https://a.basemaps.cartocdn.com/dark_all'
    : 'https://a.basemaps.cartocdn.com/light_all'
  return `${base}/${zoom}/${x}/${y}.png`
}

function LocationMapView({ data, onClose }: { data: LocationData; onClose: () => void }) {
  return (
    <div role="dialog" className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center" onClick={onClose} onKeyDown={e => e.key === 'Escape' && onClose()}>
      <div role="presentation" className="w-full max-w-2xl mx-4" onClick={e => e.stopPropagation()}>
        <div className="bg-background rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b">
            <h3 className="font-semibold flex items-center gap-2">
              <MapPin className="w-4 h-4 text-red-500" />
              {data.address || `${data.lat.toFixed(5)}, ${data.lng.toFixed(5)}`}
            </h3>
            <button onClick={onClose} className="text-muted-foreground hover:text-foreground text-sm">
              &times;
            </button>
          </div>
          <iframe
            src={`https://www.openstreetmap.org/export/embed.html?bbox=${data.lng - 0.008},${data.lat - 0.005},${data.lng + 0.008},${data.lat + 0.005}&layer=mapnik&marker=${data.lat},${data.lng}`}
            className="w-full h-[400px] border-0"
            title="Map"
          />
        </div>
      </div>
    </div>
  )
}

export default function LocationCard({ data, isOwn }: Props) {
  const { theme } = useAppStore()
  const [showMap, setShowMap] = useState(false)
  const isDark = theme === 'dark'

  const previewSrc = tileUrl(data.lat, data.lng, 15, isDark)

  return (
    <>
      <button
        onClick={(e) => { e.stopPropagation(); setShowMap(true) }}
        className={cn(
          "rounded-2xl overflow-hidden block text-left w-[260px]",
          isOwn ? "bg-primary/10" : "bg-muted"
        )}
      >
        {/* Map tile preview — 3x3 grid for wider coverage */}
        <div className="w-full h-[140px] relative bg-muted overflow-hidden">
          <img
            src={previewSrc}
            alt="Map"
            className="w-full h-full object-cover opacity-80"
            draggable={false}
          />
          {/* Blue dot marker */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
            <div className="w-4 h-4 rounded-full bg-blue-500 border-2 border-white shadow-lg" />
            <div className="absolute inset-0 w-4 h-4 rounded-full bg-blue-500/30 animate-ping" />
          </div>
        </div>

        {/* Info */}
        <div className="px-3 py-2 flex items-center gap-2">
          <MapPin className="w-4 h-4 text-red-500 shrink-0" />
          <span className="text-xs font-medium truncate">
            {data.address || `${data.lat.toFixed(4)}, ${data.lng.toFixed(4)}`}
          </span>
          <Eye className="w-3.5 h-3.5 text-muted-foreground ml-auto shrink-0" />
        </div>
      </button>

      {showMap && <LocationMapView data={data} onClose={() => setShowMap(false)} />}
    </>
  )
}
