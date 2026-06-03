import { Badge } from '@/src/components/ui/badge'
import { Button } from '@/src/components/ui/button'
import { Map, RefreshCw, Loader2, Trophy } from 'lucide-react'
import VersionSelector from './VersionSelector'
import type { Trajectory, TrajectoryVersion } from '@/src/lib/trajectoryApi'

interface Props {
  trajectory: Trajectory | null
  versions: TrajectoryVersion[]
  selectedVersion: number
  generating: boolean
  onSelectVersion: (v: number) => void
  onGenerate: (forceRebuild: boolean) => void
}

export default function TrajectoryHeader({
  trajectory, versions, selectedVersion, generating, onSelectVersion, onGenerate,
}: Props) {
  const has = !!trajectory
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
      <div>
        <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
          <Map className="size-8 text-primary" />
          Моя траектория
        </h1>
        {trajectory?.target_role && (
          <p className="text-muted-foreground">Цель: {trajectory.target_role}</p>
        )}
        {has && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="flex items-center gap-1">
              <Trophy className="size-3.5 text-amber-500" />
              {trajectory!.professional_level}
            </Badge>
            <Badge variant="outline">{trajectory!.xp_total} XP</Badge>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <VersionSelector versions={versions} current={selectedVersion} onChange={onSelectVersion} />
        <Button disabled={generating} onClick={() => onGenerate(false)}>
          {generating ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
          <span className="ml-2">{has ? 'Обновить' : 'Сгенерировать'}</span>
        </Button>
        {has && (
          <Button variant="outline" disabled={generating} onClick={() => onGenerate(true)}>
            Пересобрать
          </Button>
        )}
      </div>
    </div>
  )
}
