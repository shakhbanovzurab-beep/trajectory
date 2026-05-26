const VACANCY_PREFIX = '__VACANCY__'

export interface VacancyCardData {
  title: string
  company: string
  area: string
  exp: string
  salary: string
  url: string
}

export function encodeVacancyCard(data: VacancyCardData): string {
  return VACANCY_PREFIX + JSON.stringify(data)
}

export function decodeVacancyCard(text: string): VacancyCardData | null {
  if (!text.startsWith(VACANCY_PREFIX)) return null
  try {
    return JSON.parse(text.slice(VACANCY_PREFIX.length)) as VacancyCardData
  } catch {
    return null
  }
}
