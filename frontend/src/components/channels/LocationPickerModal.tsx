import { useState, useEffect, useRef } from 'react'
import { X, Navigation, MapPin, Loader2, Coffee, ShoppingBag, Building2 } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/src/lib/store'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

interface NearbyPlace {
  name: string
  type: string
  lat: number
  lng: number
  dist: number
}

interface Props {
  onSend: (lat: number, lng: number, address?: string) => void
  onClose: () => void
  ru: boolean
}

const PLACE_ICONS: Record<string, typeof Coffee> = {
  cafe: Coffee,
  shop: ShoppingBag,
  default: Building2,
}

function placeIcon(type: string) {
  return PLACE_ICONS[type] || PLACE_ICONS.default
}

function haversine(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000
  const toRad = (v: number) => (v * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)))
}

export default function LocationPickerModal({ onSend, onClose, ru }: Props) {
  const { theme } = useAppStore()
  const mapRef = useRef<HTMLDivElement>(null)
  const leafletMap = useRef<L.Map | null>(null)
  const markerRef = useRef<L.Marker | null>(null)

  const [state, setState] = useState({
    lat: null as number | null,
    lng: null as number | null,
    accuracy: null as number | null,
    loading: true,
    error: false,
    nearby: [] as NearbyPlace[],
    showNearby: false,
    loadingNearby: false,
  })
  const { lat, lng, accuracy, loading, error, nearby, showNearby, loadingNearby } = state

  const isDark = theme === 'dark'
  const tileUrl = isDark
    ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
    : 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png'

  // Get location
  useEffect(() => {
    const onError = () => {
      setState(s => ({ ...s, loading: false, error: true }))
      toast.error(ru ? 'Нет доступа к местоположению' : 'Location access denied')
    }
    // react-doctor-disable-next-line react-doctor/no-derived-state -- async/derived server data or DOM measurement, not statically initialisable
    if (!navigator.geolocation) { onError(); return }
    navigator.geolocation.getCurrentPosition(
      (pos) => setState(s => ({
        ...s,
        lat: pos.coords.latitude, lng: pos.coords.longitude,
        accuracy: Math.round(pos.coords.accuracy), loading: false, error: false,
      })),
      onError,
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }, [ru])

  // Init map
  useEffect(() => {
    if (!mapRef.current || lat == null || lng == null || leafletMap.current) return

    const map = L.map(mapRef.current, { zoomControl: false }).setView([lat, lng], 16)
    L.tileLayer(tileUrl, { attribution: '' }).addTo(map)
    map.attributionControl.remove()
    L.control.zoom({ position: 'topright' }).addTo(map)

    const pulseIcon = L.divIcon({
      className: '',
      html: `<div style="width:20px;height:20px;background:#3b82f6;border:3px solid white;border-radius:50%;box-shadow:0 0 10px rgba(59,130,246,0.5)"></div>`,
      iconSize: [20, 20],
      iconAnchor: [10, 10],
    })

    const marker = L.marker([lat, lng], { icon: pulseIcon, draggable: true }).addTo(map)
    markerRef.current = marker
    leafletMap.current = map

    const onDragEnd = () => {
      const pos = marker.getLatLng()
      setState(s => ({ ...s, lat: pos.lat, lng: pos.lng }))
    }
    marker.on('dragend', onDragEnd)

    return () => {
      marker.off('dragend', onDragEnd)
      map.remove()
      leafletMap.current = null
    }
  }, [lat, lng, tileUrl])

  // Fetch nearby
  const fetchNearby = async () => {
    if (lat == null || lng == null) return
    setState(s => ({ ...s, showNearby: true, loadingNearby: true }))
    try {
      const query = `[out:json][timeout:5];(node["amenity"](around:500,${lat},${lng});node["shop"](around:500,${lat},${lng}););out body 20;`
      const res = await fetch(`https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`)
      const data = await res.json()
      const places: NearbyPlace[] = (data.elements || [])
        .flatMap((el: { lat: number; lon: number; tags?: { name?: string; amenity?: string; shop?: string } }) =>
          el.tags?.name
            ? [{
                name: el.tags.name,
                type: el.tags.amenity || (el.tags.shop ? 'shop' : 'default'),
                lat: el.lat,
                lng: el.lon,
                dist: haversine(lat, lng, el.lat, el.lon),
              }]
            : [],
        )
        .sort((a: NearbyPlace, b: NearbyPlace) => a.dist - b.dist)
        .slice(0, 15)
      setState(s => ({ ...s, nearby: places, loadingNearby: false }))
    } catch {
      setState(s => ({ ...s, loadingNearby: false }))
    }
  }

  const handleSend = () => {
    if (lat != null && lng != null) onSend(lat, lng)
  }

  const handleSendPlace = (place: NearbyPlace) => {
    onSend(place.lat, place.lng, place.name)
  }

  return (
    <dialog open className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <button type="button" aria-label="Закрыть" className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div
        className="relative bg-background rounded-t-2xl sm:rounded-2xl w-full max-w-md overflow-hidden max-h-[85vh] flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b shrink-0">
          <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="size-5" />
          </button>
          <h3 className="font-semibold">{ru ? 'Геопозиция' : 'Location'}</h3>
          <button type="button"
            onClick={handleSend}
            disabled={!lat}
            className="text-primary hover:text-primary/80 disabled:opacity-30 transition-colors"
          >
            <Navigation className="size-5" />
          </button>
        </div>

        {/* Map */}
        <div className="w-full h-[280px] bg-muted relative shrink-0">
          {loading && (
            <div className="absolute inset-0 flex items-center justify-center z-10">
              <Loader2 className="size-8 text-primary animate-spin" />
            </div>
          )}
          {error && !loading && (
            <div className="absolute inset-0 flex items-center justify-center text-muted-foreground text-sm z-10">
              {ru ? 'Не удалось определить местоположение' : 'Could not determine location'}
            </div>
          )}
          <div ref={mapRef} className="size-full" />
        </div>

        {/* Actions */}
        <div className="overflow-y-auto flex-1">
          {/* Send button */}
          <button type="button"
            onClick={handleSend}
            disabled={!lat}
            className="flex items-center gap-4 w-full p-4 hover:bg-muted/50 transition-colors disabled:opacity-50 border-b"
          >
            <div className="size-12 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <MapPin className="size-6 text-primary" />
            </div>
            <div className="text-left">
              <p className="text-sm font-medium">{ru ? 'Отправить геопозицию' : 'Send my location'}</p>
              {accuracy != null && (
                <p className="text-xs text-muted-foreground">
                  {ru ? `С точностью до ${accuracy} метров` : `Accurate to ${accuracy} meters`}
                </p>
              )}
              {loading && (
                <p className="text-xs text-muted-foreground">
                  {ru ? 'Определение местоположения...' : 'Getting location...'}
                </p>
              )}
            </div>
          </button>

          {/* Nearby places */}
          {!showNearby ? (
            <button type="button"
              onClick={fetchNearby}
              disabled={!lat}
              className="flex items-center justify-center w-full py-4 text-sm text-primary hover:bg-muted/50 transition-colors disabled:opacity-50"
            >
              {ru ? 'Показать места поблизости' : 'Show nearby places'}
            </button>
          ) : (
            <div className="border-t">
              <p className="px-4 pt-3 pb-1 text-xs font-medium text-muted-foreground uppercase">
                {ru ? 'Места поблизости' : 'Nearby places'}
              </p>
              {loadingNearby && (
                <div className="flex justify-center py-4">
                  <Loader2 className="size-5 text-primary animate-spin" />
                </div>
              )}
              {!loadingNearby && nearby.length === 0 && (
                <p className="text-center text-sm text-muted-foreground py-4">
                  {ru ? 'Ничего не найдено поблизости' : 'Nothing found nearby'}
                </p>
              )}
              {nearby.map((place) => {
                const Icon = placeIcon(place.type)
                return (
                  <button type="button"
                    key={`${place.name}-${place.lat}`}
                    onClick={() => handleSendPlace(place)}
                    className="flex items-center gap-3 w-full px-4 py-3 hover:bg-muted/50 transition-colors"
                  >
                    <div className="size-10 rounded-full bg-muted flex items-center justify-center shrink-0">
                      <Icon className="size-5 text-muted-foreground" />
                    </div>
                    <div className="text-left min-w-0 flex-1">
                      <p className="text-sm font-medium truncate">{place.name}</p>
                      <p className="text-xs text-muted-foreground">{place.dist} m</p>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </dialog>
  )
}
