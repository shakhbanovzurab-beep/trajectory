export interface Step3State {
  target_roles: string[]
  documentation_sections: string[]
  object_types: string[]
  practice_goal: string | null
  continue_after_practice: string | null
  about_me: string
}

export const STEP3_INITIAL: Step3State = {
  target_roles: [],
  documentation_sections: [],
  object_types: [],
  practice_goal: null,
  continue_after_practice: null,
  about_me: '',
}

export function step3IsValid(s: Step3State): boolean {
  return s.target_roles.length > 0 && s.documentation_sections.length > 0 && !!s.practice_goal
}
