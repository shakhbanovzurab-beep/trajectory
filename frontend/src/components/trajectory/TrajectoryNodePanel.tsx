import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/src/components/ui/dialog'
import { Badge } from '@/src/components/ui/badge'
import { Button } from '@/src/components/ui/button'
import { CheckCircle2, Loader2 } from 'lucide-react'
import type { TrajectoryNode } from '@/src/lib/trajectoryApi'

interface Props {
  node: TrajectoryNode | null
  done: boolean
  busy: boolean
  readOnly: boolean
  onClose: () => void
  onMarkDone: (id: string) => void
}

export default function TrajectoryNodePanel({ node, done, busy, readOnly, onClose, onMarkDone }: Props) {
  return (
    <Dialog open={!!node} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        {node && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                {done && <CheckCircle2 className="size-5 text-emerald-500" />}
                {node.title}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3 text-sm">
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline">{node.category}</Badge>
                <Badge variant="secondary">Уровень {node.level}</Badge>
                <Badge variant="secondary">{node.xp_required} XP</Badge>
                {node.deprecated && <Badge variant="destructive">устарел</Badge>}
              </div>
              {node.outcome && (
                <p className="text-muted-foreground">{node.outcome}</p>
              )}
              {node.prerequisites.length > 0 && (
                <div>
                  <p className="text-xs font-bold uppercase text-muted-foreground mb-1">Требуется до</p>
                  <div className="flex flex-wrap gap-1">
                    {node.prerequisites.map((p) => (
                      <Badge key={p} variant="outline" className="text-[10px]">{p}</Badge>
                    ))}
                  </div>
                </div>
              )}
              {node.related_skills.length > 0 && (
                <div>
                  <p className="text-xs font-bold uppercase text-muted-foreground mb-1">Связанные навыки</p>
                  <div className="flex flex-wrap gap-1">
                    {node.related_skills.map((s) => (
                      <Badge key={s} variant="secondary" className="text-[10px]">{s}</Badge>
                    ))}
                  </div>
                </div>
              )}
              {!readOnly && !done && (
                <Button className="w-full" disabled={busy} onClick={() => onMarkDone(node.id)}>
                  {busy ? <Loader2 className="size-4 animate-spin" /> : 'Отметить пройденным'}
                </Button>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
