import { useEffect, useRef, useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { MapPin, Loader2, Package, Mail } from 'lucide-react'
import { shopApi, type PickupPoint } from '@/src/lib/shopApi'
import { loadYmaps } from '@/src/lib/ymaps'

interface Props {
  onSelect: (point: PickupPoint) => void
  selected: PickupPoint | null
  city: string
  lat: number
  lng: number
}

const CONTAINER_ID = 'pvz-map'
const CDEK_COLOR = '#00B33C'
const POCHTA_COLOR = '#005BAA'
const DEBOUNCE_MS = 600

/* eslint-disable @typescript-eslint/no-explicit-any */
type YMap = any
/* eslint-enable @typescript-eslint/no-explicit-any */

function makePreset(color: string, isSelected: boolean) {
  return {
    iconColor: color,
    preset: isSelected ? 'islands#dotIcon' : 'islands#circleIcon',
  }
}

function ProviderToggle(
  { color, icon, label, active, onToggle }: {
    color: string; icon: React.ReactNode
    label: string; active: boolean; onToggle: () => void
  },
) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-all border"
      style={{
        background: active ? color : 'transparent',
        color: active ? '#fff' : color,
        borderColor: color,
        opacity: active ? 1 : 0.5,
      }}
    >
      {icon} {label}
    </button>
  )
}

async function reverseGeocodeCity(lat: number, lng: number): Promise<string | null> {
  const ymaps = (window as Record<string, any>).ymaps
  if (!ymaps?.geocode) return null
  try {
    const res = await ymaps.geocode([lat, lng], { kind: 'locality', results: 1 })
    const obj = res.geoObjects.get(0)
    if (!obj) return null
    return obj.getLocalities()[0] || obj.getAdministrativeAreas()[0] || null
  } catch {
    return null
  }
}

async function searchPochtaOnMap(lat: number, lng: number): Promise<PickupPoint[]> {
  const ymaps = (window as Record<string, any>).ymaps
  if (!ymaps?.search) return []
  try {
    const res = await ymaps.search('Почта России', {
      boundedBy: [[lat - 0.15, lng - 0.15], [lat + 0.15, lng + 0.15]],
      strictBounds: true,
      results: 30,
    })
    const points: PickupPoint[] = []
    res.geoObjects.each((obj: any) => {
      const coords = obj.geometry.getCoordinates()
      const props = obj.properties.getAll()
      const name = props.name || 'Почта России'
      const address = props.description || ''
      const meta = props.metaDataProperty?.GeocoderMetaData
      const postalCode = meta?.Address?.postal_code || ''
      points.push({
        id: `pochta_${postalCode || `${coords[0]}_${coords[1]}`}`,
        provider: 'russian_post',
        code: postalCode,
        name,
        address,
        lat: coords[0],
        lng: coords[1],
        work_time: '',
        phone: '',
      })
    })
    return points
  } catch {
    return []
  }
}

export function PvzMapPicker({ onSelect, selected, city, lat, lng }: Props) {
  const { t } = useTranslation()
  const mapRef = useRef<YMap | null>(null)
  const clustererRef = useRef<YMap | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fetchIdRef = useRef(0)

  const [mapStatus, setMapStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [points, setPoints] = useState<PickupPoint[]>([])
  const [isFetching, setIsFetching] = useState(false)
  const [visibleProviders, setVisibleProviders] = useState<Set<string>>(
    () => new Set(['cdek', 'russian_post']),
  )

  const fetchPoints = useCallback(async (cLat: number, cLng: number) => {
    const id = ++fetchIdRef.current
    setIsFetching(true)
    try {
      const [cityName, pochtaPoints] = await Promise.all([
        reverseGeocodeCity(cLat, cLng),
        searchPochtaOnMap(cLat, cLng),
      ])
      if (id !== fetchIdRef.current) return
      const cdekPoints = await shopApi.getPickupPoints(
        cLat, cLng, cityName || undefined, 'cdek',
      )
      if (id !== fetchIdRef.current) return
      setPoints([...cdekPoints, ...pochtaPoints])
    } catch { /* noop */ }
    if (id === fetchIdRef.current) setIsFetching(false)
  }, [])

  // Init map
  useEffect(() => {
    let destroyed = false
    const initMap = async (): Promise<'ready' | 'error'> => {
      try {
        await loadYmaps()
        if (destroyed || !containerRef.current) return 'ready'
        const ymaps = (window as Record<string, any>).ymaps
        const map = new ymaps.Map(containerRef.current, {
          center: [lat, lng],
          zoom: 12,
          controls: ['zoomControl', 'geolocationControl'],
        }, { suppressMapOpenBlock: true })
        mapRef.current = map
        map.events.add('boundschange', () => {
          if (debounceRef.current) clearTimeout(debounceRef.current)
          debounceRef.current = setTimeout(() => {
            const center = map.getCenter()
            fetchPoints(center[0], center[1])
          }, DEBOUNCE_MS)
        })
        fetchPoints(lat, lng)
        return 'ready'
      } catch {
        return 'error'
      }
    }
    initMap().then((s) => { if (!destroyed) setMapStatus(s) })
    return () => {
      destroyed = true
      if (debounceRef.current) clearTimeout(debounceRef.current)
      if (mapRef.current) {
        try { mapRef.current.destroy() } catch { /* noop */ }
        mapRef.current = null
      }
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Re-center when parent city changes
  useEffect(() => {
    if (!mapRef.current || mapStatus !== 'ready') return
    mapRef.current.setCenter([lat, lng], 12, { duration: 500 })
  }, [lat, lng, mapStatus])

  const handleSelect = useCallback(
    (point: PickupPoint) => { onSelectRef.current(point) },
    [],
  )

  // Render markers
  useEffect(() => {
    if (!mapRef.current || mapStatus !== 'ready') return
    const map = mapRef.current
    const ymaps = (window as Record<string, any>).ymaps

    if (clustererRef.current) {
      map.geoObjects.remove(clustererRef.current)
      clustererRef.current = null
    }

    const filtered = points.filter(p => visibleProviders.has(p.provider))
    if (!filtered.length) return

    const clusterer = new ymaps.Clusterer({
      preset: 'islands#invertedDarkGreenClusterIcons',
      groupByCoordinates: false,
      clusterDisableClickZoom: false,
    })

    const placemarks = filtered.map(point => {
      const isCdek = point.provider === 'cdek'
      const isSelected = selected?.id === point.id
      const color = isCdek ? CDEK_COLOR : POCHTA_COLOR
      const { preset, iconColor } = makePreset(color, isSelected)

      const pm = new ymaps.Placemark(
        [point.lat, point.lng],
        {
          balloonContentHeader: `<span style="color:${color};font-weight:600">${isCdek ? 'СДЭК' : 'Почта России'}</span> · ${point.name}`,
          balloonContentBody: [
            point.address,
            point.work_time ? `<br/><small>${point.work_time}</small>` : '',
            point.phone ? `<br/><small>${point.phone}</small>` : '',
          ].join(''),
          hintContent: point.name,
        },
        { preset, iconColor },
      )
      pm.events.add('click', () => handleSelect(point))
      return pm
    })

    clusterer.add(placemarks)
    map.geoObjects.add(clusterer)
    clustererRef.current = clusterer
  }, [points, selected, visibleProviders, mapStatus, handleSelect])

  const toggleProvider = (provider: string) => {
    setVisibleProviders(prev => {
      const next = new Set(prev)
      if (next.has(provider)) {
        if (next.size > 1) next.delete(provider)
      } else {
        next.add(provider)
      }
      return next
    })
  }

  const cdekCount = points.filter(p => p.provider === 'cdek').length
  const pochtaCount = points.filter(p => p.provider === 'russian_post').length

  if (mapStatus === 'error') {
    return (
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">
          {t('shop.mapLoadError', 'Карта недоступна. Выберите ПВЗ из списка:')}
        </p>
        <div className="max-h-[400px] overflow-y-auto space-y-1">
          {points.map(p => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelect(p)}
              className={`w-full text-left rounded-md border p-2 text-sm transition-colors hover:bg-accent ${
                selected?.id === p.id ? 'border-primary bg-primary/5' : ''
              }`}
            >
              <span
                className="inline-block w-2 h-2 rounded-full mr-2"
                style={{ background: p.provider === 'cdek' ? CDEK_COLOR : POCHTA_COLOR }}
              />
              <span className="font-medium">{p.name}</span>
              <span className="text-muted-foreground ml-1">{p.address}</span>
            </button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <ProviderToggle
          color={CDEK_COLOR}
          icon={<Package size={12} />}
          label={`${t('shop.providerCdek')} (${cdekCount})`}
          active={visibleProviders.has('cdek')}
          onToggle={() => toggleProvider('cdek')}
        />
        <ProviderToggle
          color={POCHTA_COLOR}
          icon={<Mail size={12} />}
          label={`${t('shop.providerRussianPost')} (${pochtaCount})`}
          active={visibleProviders.has('russian_post')}
          onToggle={() => toggleProvider('russian_post')}
        />
        {isFetching && <Loader2 className="animate-spin text-muted-foreground" size={16} />}
      </div>

      <div className="relative pvz-map-wrap">
        <style>{`
          .pvz-map-wrap [class*="copyrights-pane"],
          .pvz-map-wrap [class*="gotoymaps"],
          .pvz-map-wrap [class*="map-copyrights"] { display: none !important; }
        `}</style>
        <div
          ref={containerRef}
          id={CONTAINER_ID}
          className="w-full rounded-lg border overflow-hidden bg-muted/30"
          style={{ minHeight: 500 }}
        />
        {mapStatus !== 'ready' && (
          <div className="absolute inset-0 flex items-center justify-center bg-muted/50 rounded-lg">
            <Loader2 className="animate-spin" size={32} />
          </div>
        )}
      </div>

      {selected && (
        <div className="flex items-start gap-2 text-xs text-muted-foreground">
          <MapPin size={14} className="mt-0.5 flex-shrink-0 text-primary" />
          <span>
            <span
              className="inline-block w-2 h-2 rounded-full mr-1"
              style={{ background: selected.provider === 'cdek' ? CDEK_COLOR : POCHTA_COLOR }}
            />
            <span className="font-medium text-foreground">{selected.name}</span>
            {' · '}{selected.address}
          </span>
        </div>
      )}
    </div>
  )
}
