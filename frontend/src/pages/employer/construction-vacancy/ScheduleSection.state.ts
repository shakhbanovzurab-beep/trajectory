export interface ScheduleState {
  target_courses: number[]
  duration_weeks: string
  hours_per_week: string
  start_date: string
  end_date: string
  salary_from: string
  salary_to: string
}

export const SCHEDULE_INITIAL: ScheduleState = {
  target_courses: [],
  duration_weeks: '',
  hours_per_week: '',
  start_date: '',
  end_date: '',
  salary_from: '',
  salary_to: '',
}

export function scheduleIsValid(s: ScheduleState): boolean {
  return s.target_courses.length > 0
}
