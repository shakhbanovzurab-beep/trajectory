export interface Step7State {
  soft_skills: string[]
  work_format: string[]
  weekly_load: string | null
  practice_start: string
  practice_end: string
  pay_expectation: string | null
  pay_min: string
  travel_ready: string | null
  own_laptop: string | null
}

export const STEP7_INITIAL: Step7State = {
  soft_skills: [],
  work_format: [],
  weekly_load: null,
  practice_start: '',
  practice_end: '',
  pay_expectation: null,
  pay_min: '',
  travel_ready: null,
  own_laptop: null,
}

export function step7IsValid(s: Step7State): boolean {
  return s.work_format.length > 0 && !!s.weekly_load
}
