import { useQuery } from '@tanstack/react-query'
import { adminApi, LiveKitStats } from '@/src/lib/adminApi'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Badge } from '@/src/components/ui/badge'
import { Skeleton } from '@/src/components/ui/skeleton'
import { Video, Users, Circle, AlertTriangle } from 'lucide-react'

function loadColor(pct: number): string {
  if (pct >= 80) return 'text-red-600'
  if (pct >= 60) return 'text-amber-600'
  return 'text-green-600'
}

function barColor(pct: number): string {
  if (pct >= 80) return 'bg-red-500'
  if (pct >= 60) return 'bg-amber-500'
  return 'bg-green-500'
}

function fmtDuration(creationTimeSec: number): string {
  if (!creationTimeSec) return '—'
  const secs = Math.max(0, Math.floor(Date.now() / 1000) - creationTimeSec)
  const h = Math.floor(secs / 3600)
  const m = Math.floor((secs % 3600) / 60)
  return h > 0 ? `${h}ч ${m}м` : `${m}м`
}

function StatTile({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border p-3">
      <div className="text-muted-foreground">{icon}</div>
      <div>
        <div className="text-2xl font-semibold tabular-nums">{value}</div>
        <div className="text-xs text-muted-foreground">{label}</div>
      </div>
    </div>
  )
}

function RoomsTable({ data }: { data: LiveKitStats }) {
  if (data.rooms.length === 0) {
    return <p className="text-sm text-muted-foreground">Активных звонков нет</p>
  }
  return (
    <div className="space-y-1">
      {data.rooms.map(r => (
        <div key={r.sid} className="flex items-center justify-between text-sm border-b border-border/50 py-1.5">
          <span className="font-mono truncate max-w-[55%]">{r.name}</span>
          <div className="flex items-center gap-3 text-muted-foreground">
            {r.active_recording && <Circle className="w-3 h-3 fill-red-500 text-red-500" />}
            <span>{r.num_participants} уч.</span>
            <span className="tabular-nums">{fmtDuration(r.creation_time)}</span>
          </div>
        </div>
      ))}
    </div>
  )
}

export default function LiveKitMonitorSection() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-livekit-stats'],
    queryFn: () => adminApi.getLiveKitStats(),
    refetchInterval: 10_000,
  })

  if (isLoading || !data) {
    return (
      <div className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">LiveKit — видеозвонки</h2>
        <Skeleton className="h-[220px]" />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <h2 className="text-xl font-semibold tracking-tight">LiveKit — видеозвонки</h2>
        {data.available
          ? <Badge className="bg-green-500/10 text-green-600 border-green-200">live</Badge>
          : <Badge variant="destructive">недоступен</Badge>}
      </div>

      {!data.available ? (
        <Card>
          <CardContent className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            LiveKit не отвечает: {data.detail || 'нет связи с сервером'}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Video className="w-4 h-4" />Текущая нагрузка
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              <StatTile icon={<Video className="w-5 h-5" />} label="Активных звонков" value={data.active_rooms} />
              <StatTile icon={<Users className="w-5 h-5" />} label="Участников онлайн" value={data.total_participants} />
              <StatTile
                icon={<Circle className="w-5 h-5" />}
                label={`Загрузка ноды (из ~${data.soft_room_capacity} комнат)`}
                value={<span className={loadColor(data.load_pct)}>{data.load_pct}%</span>}
              />
            </div>

            <div>
              <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className={`h-full ${barColor(data.load_pct)} transition-all`}
                  style={{ width: `${Math.min(100, data.load_pct)}%` }}
                />
              </div>
              {data.load_pct >= 60 && (
                <p className="text-xs text-amber-600 mt-1.5 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  Нагрузка растёт — пора планировать вторую ноду LiveKit (docs/livekit-multinode.md)
                </p>
              )}
            </div>

            <div>
              <p className="text-xs text-muted-foreground mb-1">Активные комнаты (обновление каждые 10с)</p>
              <RoomsTable data={data} />
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
