export interface Step4State {
  tool_levels: Record<string, number>
}

export const STEP4_INITIAL: Step4State = { tool_levels: {} }

export function step4IsValid(s: Step4State): boolean {
  return Object.keys(s.tool_levels).length > 0
}
