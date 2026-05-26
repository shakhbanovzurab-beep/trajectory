export interface Step5State {
  specialized_skills: string[]
  normative_docs: string[]
  ai_tools: string[]
}

export const STEP5_INITIAL: Step5State = {
  specialized_skills: [],
  normative_docs: [],
  ai_tools: [],
}

export function step5IsValid(s: Step5State): boolean {
  return s.specialized_skills.length > 0
}
