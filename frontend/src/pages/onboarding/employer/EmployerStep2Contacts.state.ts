export interface ContactBlock {
  full_name: string
  email: string
  phone: string
  telegram: string
}

export interface EmployerStep2State {
  hr_contact: ContactBlock
  decision_maker_contact: ContactBlock
  decision_maker_role: string | null
  consent_university_verification: boolean
}

const EMPTY_CONTACT: ContactBlock = { full_name: '', email: '', phone: '', telegram: '' }

export function isEmailValid(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())
}

export const EMP2_INITIAL: EmployerStep2State = {
  hr_contact: { ...EMPTY_CONTACT },
  decision_maker_contact: { ...EMPTY_CONTACT },
  decision_maker_role: null,
  consent_university_verification: false,
}

export function emp2IsValid(s: EmployerStep2State): boolean {
  const dmEmail = s.decision_maker_contact.email.trim()
  return (
    s.hr_contact.full_name.trim().length >= 2 &&
    isEmailValid(s.hr_contact.email) &&
    (!dmEmail || isEmailValid(dmEmail)) &&
    !!s.decision_maker_role &&
    s.consent_university_verification
  )
}
