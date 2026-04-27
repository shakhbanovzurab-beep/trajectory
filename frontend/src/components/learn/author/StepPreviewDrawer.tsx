import { lazy, Suspense } from 'react'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/src/components/ui/dialog'
import type { LearnStep } from '@/src/lib/learnApi'
import { Badge } from '@/src/components/ui/badge'

const BlockStep = lazy(() => import('@/src/components/learn/BlockStep'))
const QuizStep = lazy(() => import('@/src/components/learn/QuizStep'))
const TableStep = lazy(() => import('@/src/components/learn/TableStep'))
const PythonStep = lazy(() => import('@/src/components/learn/PythonStep'))
const SqlStep = lazy(() => import('@/src/components/learn/SqlStep'))
const NotebookStep = lazy(() => import('@/src/components/learn/NotebookStep'))
const VideoStep = lazy(() => import('@/src/components/learn/VideoStep'))
const ProjectStep = lazy(() => import('@/src/components/learn/ProjectStep'))
const CodeSnippetStep = lazy(() => import('@/src/components/learn/CodeSnippetStep'))

function _render(step: LearnStep): React.ReactElement {
  const noop = () => undefined
  const preview: LearnStep = { ...step, progress: null }
  switch (step.step_type) {
    case 'block':
      return <BlockStep step={preview} onComplete={noop} />
    case 'quiz':
      return <QuizStep step={preview} onComplete={noop} />
    case 'table':
      return <TableStep step={preview} />
    case 'python':
      return <PythonStep step={preview} onComplete={noop} />
    case 'sql':
      return <SqlStep step={preview} onComplete={noop} />
    case 'notebook':
      return <NotebookStep step={preview} onComplete={noop} />
    case 'video':
      return <VideoStep step={preview} onComplete={noop} completing={false} />
    case 'project':
      return <ProjectStep step={preview} onComplete={noop} />
    case 'code_snippet':
      return <CodeSnippetStep step={preview} />
    default:
      return <p className="text-muted-foreground">Неизвестный тип шага.</p>
  }
}

interface Props {
  step: LearnStep | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export default function StepPreviewDrawer({ step, open, onOpenChange }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between gap-3 pr-6">
            <DialogTitle>{step?.title ?? 'Предпросмотр шага'}</DialogTitle>
            {step && (
              <Badge variant="outline" className="text-[10px] uppercase tracking-wider">
                {step.step_type}
              </Badge>
            )}
          </div>
        </DialogHeader>
        <div className="pt-2">
          {step && (
            <Suspense fallback={<p className="text-muted-foreground">Загрузка…</p>}>
              {_render(step)}
            </Suspense>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
