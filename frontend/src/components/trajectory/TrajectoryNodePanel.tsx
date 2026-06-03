import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Badge } from '@/src/components/ui/badge'
import { Button } from '@/src/components/ui/button'
import { CheckCircle2, Loader2, X, Lightbulb, BookOpen } from 'lucide-react'
import { pretty } from './labels'
import type { TrajectoryNode } from '@/src/lib/trajectoryApi'

interface Props {
  node: TrajectoryNode | null
  done: boolean
  busy: boolean
  readOnly: boolean
  onClose: () => void
  onMarkDone: (id: string) => void
}

function ChipList({ title, slugs }: { title: string; slugs?: string[] }) {
  if (!slugs || slugs.length === 0) return null
  return (
    <div>
      <p className="mb-1 text-xs font-bold uppercase text-muted-foreground">{title}</p>
      <div className="flex flex-wrap gap-1">
        {slugs.map((s) => (
          <Badge key={s} variant="secondary" className="text-[11px]">{pretty(s)}</Badge>
        ))}
      </div>
    </div>
  )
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
                <Badge variant="outline">{pretty(node.category)}</Badge>
                <Badge variant="secondary">Уровень {node.level}</Badge>
                <Badge variant="secondary">{node.xp_required} XP</Badge>
                {node.deprecated && <Badge variant="destructive">устарел</Badge>}
              </div>

              {node.outcome && (
                <DialogPrimitive.Description className="text-sm text-muted-foreground">
                  {node.outcome}
                </DialogPrimitive.Description>
              )}

              {node.importance && (
                <div className="rounded-lg border bg-amber-50 p-3 dark:bg-amber-950/30">
                  <p className="mb-1 flex items-center gap-1.5 text-xs font-bold uppercase text-amber-700 dark:text-amber-400">
                    <Lightbulb className="size-3.5" />
                    Почему это важно
                  </p>
                  <p className="text-sm text-foreground/90">{node.importance}</p>
                </div>
              )}

              {(node.resources?.length ?? 0) > 0 && (
                <div>
                  <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase text-muted-foreground">
                    <BookOpen className="size-3.5" />
                    Что изучить
                  </p>
                  <ul className="space-y-1.5">
                    {node.resources.map((r) => (
                      <li key={r} className="flex gap-2 text-sm text-foreground/90">
                        <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
                        {r}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <ChipList title="Требуется до" slugs={node.prerequisites} />
              <ChipList title="Связанные навыки" slugs={node.related_skills} />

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
