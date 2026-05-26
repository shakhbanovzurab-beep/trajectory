export interface BasicsState {
  title: string
  company: string
  description: string
  position_type: string | null
  object_types: string[]
  work_format: string[]
}

export const BASICS_INITIAL: BasicsState = {
  title: '',
  company: '',
  description: '',
  position_type: null,
  object_types: [],
  work_format: [],
}

export function basicsIsValid(s: BasicsState): boolean {
  return (
    s.title.trim().length >= 2 &&
    s.company.trim().length >= 1 &&
    s.description.trim().length >= 10 &&
    !!s.position_type &&
    s.work_format.length > 0
  )
}
