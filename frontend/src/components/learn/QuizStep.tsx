import type { LearnStep } from '@/src/lib/learnApi'
import SingleChoice from '@/src/components/learn/quiz/SingleChoice'
import MultiChoice from '@/src/components/learn/quiz/MultiChoice'
import TextAnswer from '@/src/components/learn/quiz/TextAnswer'
import MatchPairs from '@/src/components/learn/quiz/MatchPairs'

export default function QuizStep({
  step, onComplete,
}: { step: LearnStep; onComplete: () => void }) {
  const mode = typeof step.content.mode === 'string' ? step.content.mode : 'single'
  if (mode === 'multi') return <MultiChoice step={step} onComplete={onComplete} />
  if (mode === 'text') return <TextAnswer step={step} onComplete={onComplete} />
  if (mode === 'match') return <MatchPairs step={step} onComplete={onComplete} />
  return <SingleChoice step={step} onComplete={onComplete} />
}
