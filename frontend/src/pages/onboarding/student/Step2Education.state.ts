export interface Step2State {
  university: string
  education_level: string
  course: number | null
  is_graduate: boolean
  direction_program: string
  gpa: string
}

export const STEP2_INITIAL: Step2State = {
  university: 'ДГТУ',
  education_level: '',
  course: null,
  is_graduate: false,
  direction_program: '',
  gpa: '',
}

export function step2IsValid(s: Step2State): boolean {
  if (s.university.trim().length < 2) return false
  if (!s.education_level) return false
  if (s.course === null) return false
  if (!s.direction_program) return false
  const gpa = s.gpa.trim()
  if (gpa === '') return false
  const n = Number(gpa)
  if (Number.isNaN(n) || n < 0 || n > 5) return false
  return true
}
