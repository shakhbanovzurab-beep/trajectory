import QuizOptionsEditor from './QuizOptionsEditor'
import type { QuizSingleContent } from '@/src/components/learn/author/stepRegistry'

interface Props {
  value: QuizSingleContent
  onChange: (value: QuizSingleContent) => void
}

export default function QuizSingleEditor({ value, onChange }: Props) {
  return (
    <QuizOptionsEditor
      prompt={value.prompt}
      options={value.options}
      selectKind="radio"
      onChange={(prompt, options) => onChange({ mode: 'single', prompt, options })}
    />
  )
}
