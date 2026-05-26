import ToolMatrix from '@/src/components/onboarding/ToolMatrix'
import { trackForDirection } from '@/src/lib/constructionTracks'
import type { Step4State } from './Step4ToolMatrix.state'

interface Props {
  value: Step4State
  onChange: (next: Step4State) => void
  direction?: string
}

export default function Step4ToolMatrix({ value, onChange, direction }: Props) {
  const track = trackForDirection(direction)
  return (
    <ToolMatrix
      values={value.tool_levels}
      onChange={tool_levels => onChange({ tool_levels })}
      families={track?.tool_families}
    />
  )
}
