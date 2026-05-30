import { useState } from 'react'
import { MapPin, Eye } from 'lucide-react'
import { cn } from '@/src/lib/utils'
import { useAppStore } from '@/src/lib/store'
import type { LocationData } from './LocationCard.codec'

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
    <dialog open className="fixed inset-0 z-50 flex items-center justify-center">
      <button type="button" aria-label="Закрыть" className="absolute inset-0 bg-black/80" onClick={onClose} />
      <div className="relative w-full max-w-2xl mx-4">
        <div className="bg-background rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b">
            <h3 className="font-semibold flex items-center gap-2">
              <MapPin className="size-4 text-red-500" />
              {data.address || `${data.lat.toFixed(5)}, ${data.lng.toFixed(5)}`}
            </h3>
            <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground text-sm">
              &times;
            </button>
          </div>
          <iframe
            src={`https://www.openstreetmap.org/export/embed.html?bbox=${data.lng - 0.008},${data.lat - 0.005},${data.lng + 0.008},${data.lat + 0.005}&layer=mapnik&marker=${data.lat},${data.lng}`}
            className="w-full h-[400px] border-0"
            title="Map"
            sandbox="allow-scripts allow-popups"
          />
        </div>
      </div>
    </dialog>
  )
}

export default function LocationCard({ data, isOwn }: Props) {
  const { theme } = useAppStore()
  const [showMap, setShowMap] = useState(false)
  const isDark = theme === 'dark'

  const previewSrc = tileUrl(data.lat, data.lng, 15, isDark)

  return (
    <>
      <button type="button"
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
            className="size-full object-cover opacity-80"
            draggable={false}
          />
          {/* Blue dot marker */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
            <div className="size-4 rounded-full bg-blue-500 border-2 border-white shadow-lg" />
            <div className="absolute inset-0 size-4 rounded-full bg-blue-500/30 animate-ping" />
          </div>
        </div>

        {/* Info */}
        <div className="px-3 py-2 flex items-center gap-2">
          <MapPin className="size-4 text-red-500 shrink-0" />
          <span className="text-xs font-medium truncate">
            {data.address || `${data.lat.toFixed(4)}, ${data.lng.toFixed(4)}`}
          </span>
          <Eye className="size-3.5 text-muted-foreground ml-auto shrink-0" />
        </div>
      </button>

      {showMap && <LocationMapView data={data} onClose={() => setShowMap(false)} />}
    </>
  )
}
