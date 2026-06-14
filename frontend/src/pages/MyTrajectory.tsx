import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Card, CardContent } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { Skeleton } from '@/src/components/ui/skeleton'
import { RefreshCw, Loader2 } from 'lucide-react'
import { trajectoryApi, type Trajectory } from '@/src/lib/trajectoryApi'
import RoadmapView from '@/src/components/trajectory/RoadmapView'
import VersionSelector from '@/src/components/trajectory/VersionSelector'
import TrajectoryNodePanel from '@/src/components/trajectory/TrajectoryNodePanel'
import ProjectsSection from '@/src/components/trajectory/ProjectsSection'
import CareerOutcomeCard from '@/src/components/trajectory/CareerOutcomeCard'

const KEY_ACTIVE = ['trajectory', 'active']
const KEY_VERSIONS = ['trajectory', 'versions']

export default function MyTrajectory() {
  const qc = useQueryClient()
  const [selectedVersion, setSelectedVersion] = useState(0)
  const [nodeId, setNodeId] = useState<string | null>(null)

  const { data: activeData, isLoading: activeLoading } = useQuery({ queryKey: KEY_ACTIVE, queryFn: trajectoryApi.getActive })
  const { data: versionsData } = useQuery({ queryKey: KEY_VERSIONS, queryFn: trajectoryApi.listVersions })
  const active = activeData ?? null

  const viewingActive = selectedVersion === 0 || selectedVersion === active?.version
  const { data: versionData } = useQuery({
    queryKey: ['trajectory', 'v', selectedVersion],
    queryFn: () => trajectoryApi.getVersion(selectedVersion),
    enabled: !viewingActive && selectedVersion > 0,
  })
  const current: Trajectory | null = viewingActive ? active : versionData ?? null

  const generate = useMutation({
    mutationFn: (force: boolean) => trajectoryApi.generate({ force_rebuild: force }),
    onSuccess: (t) => {
      setSelectedVersion(t.version)
      qc.invalidateQueries({ queryKey: KEY_ACTIVE })
      qc.invalidateQueries({ queryKey: KEY_VERSIONS })
      toast.success(`Траектория обновлена (v${t.version})`)
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const markDone = useMutation({
    mutationFn: (id: string) => trajectoryApi.markNodeDone(id),
    onSuccess: () => {
      setNodeId(null)
      qc.invalidateQueries({ queryKey: KEY_ACTIVE })
      toast.success('Навык отмечен пройденным')
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const selectedNode = current?.payload.nodes.find((n) => n.id === nodeId) ?? null

  if (activeLoading) {
    return <Skeleton className="h-[640px] w-full rounded-xl" />
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <VersionSelector
          versions={versionsData ?? []}
          current={selectedVersion === 0 ? active?.version ?? 0 : selectedVersion}
          onChange={setSelectedVersion}
        />
        <Button size="sm" disabled={generate.isPending} onClick={() => generate.mutate(false)}>
          {generate.isPending ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
          <span className="ml-2">{current ? 'Обновить' : 'Сгенерировать'}</span>
        </Button>
        {current && (
          <Button size="sm" variant="outline" disabled={generate.isPending} onClick={() => generate.mutate(true)}>
            Пересобрать
          </Button>
        )}
      </div>

      {!current ? (
        <Card>
          <CardContent className="py-16 text-center text-muted-foreground">
            Траектория ещё не создана. Нажмите «Сгенерировать», чтобы построить
            персональный граф навыков по вашему профилю.
          </CardContent>
        </Card>
      ) : (
        <>
          <RoadmapView
            graph={current.payload}
            xpSnapshot={current.xp_snapshot}
            onSelect={setNodeId}
          />
          <ProjectsSection projects={current.payload.projects} />
          <CareerOutcomeCard outcome={current.payload.career_outcome} />
        </>
      )}

      <TrajectoryNodePanel
        node={selectedNode}
        done={!!(nodeId && (current?.xp_snapshot[nodeId] ?? 0) > 0)}
        busy={markDone.isPending}
        readOnly={!viewingActive}
        onClose={() => setNodeId(null)}
        onMarkDone={(id) => markDone.mutate(id)}
      />
    </div>
  )
}
