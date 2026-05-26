import ToolRequirementsMatrix, { ToolRequirement } from '@/src/components/onboarding/ToolRequirementsMatrix'

export interface RequirementsState {
  documentation_section: string[]
  required_tools: ToolRequirement[]
  required_normatives: string[]
}

export const REQUIREMENTS_INITIAL: RequirementsState = {
  documentation_section: [],
  required_tools: [],
  required_normatives: [],
}

export function requirementsIsValid(s: RequirementsState): boolean {
  return s.required_tools.length > 0 && s.documentation_section.length > 0
}
