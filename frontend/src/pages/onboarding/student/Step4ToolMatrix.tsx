import ToolMatrix from '@/src/components/onboarding/ToolMatrix'
import { trackForDirection } from '@/src/lib/constructionTracks'

export interface Step4State {
  tool_levels: Record<string, number>
}

export const STEP4_INITIAL: Step4State = { tool_levels: {} }

export function step4IsValid(s: Step4State): boolean {
  return Object.keys(s.tool_levels).length > 0
}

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
