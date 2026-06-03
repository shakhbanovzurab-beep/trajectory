import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Badge } from '@/src/components/ui/badge'
import { Button } from '@/src/components/ui/button'
import { CheckCircle2, Loader2, X } from 'lucide-react'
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
    <DialogPrimitive.Root open={!!node} onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content className="fixed right-0 top-0 z-50 flex h-full w-full max-w-md flex-col gap-4 overflow-y-auto border-l bg-background p-6 shadow-2xl data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right">
          {node && (
            <>
              <DialogPrimitive.Title className="flex items-center gap-2 pr-8 text-xl font-bold tracking-tight">
                {done && <CheckCircle2 className="size-5 shrink-0 text-emerald-500" />}
                {node.title}
              </DialogPrimitive.Title>

              <div className="flex flex-wrap gap-2">
                <Badge variant="outline">{node.category}</Badge>
                <Badge variant="secondary">Уровень {node.level}</Badge>
                <Badge variant="secondary">{node.xp_required} XP</Badge>
                {node.deprecated && <Badge variant="destructive">устарел</Badge>}
              </div>

              {node.outcome && (
                <DialogPrimitive.Description className="text-sm text-muted-foreground">
                  {node.outcome}
                </DialogPrimitive.Description>
              )}

              {node.prerequisites.length > 0 && (
                <div>
                  <p className="mb-1 text-xs font-bold uppercase text-muted-foreground">Требуется до</p>
                  <div className="flex flex-wrap gap-1">
                    {node.prerequisites.map((p) => (
                      <Badge key={p} variant="outline" className="text-[10px]">{p}</Badge>
                    ))}
                  </div>
                </div>
              )}

              {node.related_skills.length > 0 && (
                <div>
                  <p className="mb-1 text-xs font-bold uppercase text-muted-foreground">Связанные навыки</p>
                  <div className="flex flex-wrap gap-1">
                    {node.related_skills.map((s) => (
                      <Badge key={s} variant="secondary" className="text-[10px]">{s}</Badge>
                    ))}
                  </div>
                </div>
              )}

              {!readOnly && !done && (
                <Button className="mt-auto w-full" disabled={busy} onClick={() => onMarkDone(node.id)}>
                  {busy ? <Loader2 className="size-4 animate-spin" /> : 'Отметить пройденным'}
                </Button>
              )}
            </>
          )}

          <DialogPrimitive.Close className="absolute right-4 top-4 rounded-md p-1 opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring">
            <X className="size-5" />
            <span className="sr-only">Закрыть</span>
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
