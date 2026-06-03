import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Badge } from '@/src/components/ui/badge'
import { FolderKanban } from 'lucide-react'
import type { TrajectoryProject } from '@/src/lib/trajectoryApi'

interface Props {
  projects: TrajectoryProject[]
}

export default function ProjectsSection({ projects }: Props) {
  if (projects.length === 0) return null
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-bold flex items-center gap-2">
          <FolderKanban className="size-4 text-amber-500" />
          Портфолио-проекты
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-3">
        {projects.map((p) => (
          <div key={p.name} className="rounded-lg border p-3 space-y-2">
            <h4 className="font-bold text-sm leading-tight">{p.name}</h4>
            <p className="text-xs text-muted-foreground">{p.description}</p>
            {p.result && (
              <p className="text-xs"><span className="font-semibold">Результат: </span>{p.result}</p>
            )}
            <div className="flex flex-wrap gap-1">
              {p.tools_used.map((t) => (
                <Badge key={t} variant="secondary" className="text-[10px]">{t}</Badge>
              ))}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
