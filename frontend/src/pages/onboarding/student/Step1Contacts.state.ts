export interface Step1State {
  full_name: string
  email: string
  phone: string
  telegram: string
  birth_date: string
  consent_data_processing: boolean
}

export const STEP1_INITIAL: Step1State = {
  full_name: '',
  email: '',
  phone: '',
  telegram: '',
  birth_date: '',
  consent_data_processing: false,
}

export function step1IsValid(s: Step1State): boolean {
  return (
    s.full_name.trim().length >= 2 &&
    /\S+@\S+\.\S+/.test(s.email) &&
    s.phone.replace(/\D/g, '').length === 11 &&
    s.consent_data_processing
  )
}
