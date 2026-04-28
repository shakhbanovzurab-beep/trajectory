import ToolMatrix from '@/src/components/onboarding/ToolMatrix'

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
}

export default function Step4ToolMatrix({ value, onChange }: Props) {
  return (
    <ToolMatrix
      values={value.tool_levels}
      onChange={tool_levels => onChange({ tool_levels })}
    />
  )
}
