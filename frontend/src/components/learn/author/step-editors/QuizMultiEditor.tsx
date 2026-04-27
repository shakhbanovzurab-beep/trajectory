import QuizOptionsEditor from './QuizOptionsEditor'
import type { QuizMultiContent } from '@/src/components/learn/author/stepRegistry'

interface Props {
  value: QuizMultiContent
  onChange: (value: QuizMultiContent) => void
}

export default function QuizMultiEditor({ value, onChange }: Props) {
  return (
    <QuizOptionsEditor
      prompt={value.prompt}
      options={value.options}
      selectKind="checkbox"
      onChange={(prompt, options) => onChange({ mode: 'multi', prompt, options })}
    />
  )
}
