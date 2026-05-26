export interface EmployerStep1State {
  legal_name: string
  brand_name: string
  inn: string
  ogrn: string
  legal_address: string
  website: string
  company_size: string | null
  cities: string[]
  company_type: string[]
  description: string
}

export const EMP1_INITIAL: EmployerStep1State = {
  legal_name: '',
  brand_name: '',
  inn: '',
  ogrn: '',
  legal_address: '',
  website: '',
  company_size: null,
  cities: [],
  company_type: [],
  description: '',
}

export function emp1IsValid(s: EmployerStep1State): boolean {
  return (
    s.legal_name.trim().length >= 2 &&
    /^\d{10,12}$/.test(s.inn) &&
    s.description.trim().length >= 10 &&
    s.company_type.length > 0
  )
}
