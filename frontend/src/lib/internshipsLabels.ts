import { CATALOGUES } from './catalogues/construction'
import { useAppStore } from './store'

interface SlugItem {
  slug: string
  label: string
}

interface BiLabel {
  ru: string
  en: string
}

function ru(items: readonly { slug: string; label: string }[]): Record<string, string> {
  const map: Record<string, string> = {}
  for (const item of items) {
    map[item.slug] = item.label
  }
  return map
}

const ROLES_RU = ru(CATALOGUES.roles as SlugItem[])
const TOOLS_RU = ru(CATALOGUES.tools as SlugItem[])
const SPECIALIZED_SKILLS_RU = ru(CATALOGUES.specializedSkills as SlugItem[])
const SOFT_SKILLS_RU = ru(CATALOGUES.softSkills as SlugItem[])
const DOC_SECTIONS_RU = ru(CATALOGUES.documentationSections as SlugItem[])
const OBJECT_TYPES_RU = ru(CATALOGUES.objectTypes as SlugItem[])
const WORK_FORMATS_RU = ru(CATALOGUES.workFormats as SlugItem[])
const NORMATIVE_DOCS_RU = ru(CATALOGUES.normativeDocs as SlugItem[])
const POSITION_TYPES_RU = ru(CATALOGUES.positionTypes as SlugItem[])
const AI_TOOLS_RU = ru(CATALOGUES.aiTools as SlugItem[])

const COMPANY_SIZE: Record<string, BiLabel> = {
  lt15: { ru: 'до 15', en: '< 15' },
  b16_100: { ru: '16–100', en: '16–100' },
  b101_500: { ru: '101–500', en: '101–500' },
  gt500: { ru: '500+', en: '500+' },
}

const COMPANY_TYPE: Record<string, BiLabel> = {
  design_org: { ru: 'Проектная организация', en: 'Design office' },
  gen_design: { ru: 'Генпроектная', en: 'General design' },
  gen_contractor: { ru: 'Генподрядчик', en: 'General contractor' },
  developer: { ru: 'Девелопер', en: 'Developer' },
  builder: { ru: 'Застройщик', en: 'Property developer' },
  construction_control: { ru: 'Стройконтроль', en: 'Construction supervision' },
  geodesy: { ru: 'Геодезическая', en: 'Surveying' },
  cadastre: { ru: 'Кадастровая', en: 'Cadastre' },
  bim_bureau: { ru: 'BIM-бюро', en: 'BIM bureau' },
  arch_studio: { ru: 'Архитектурная мастерская', en: 'Architecture studio' },
  engineering: { ru: 'Инжиниринг (ОВиК / ВК / ЭО)', en: 'Engineering (HVAC/MEP)' },
  materials: { ru: 'Производитель материалов', en: 'Materials manufacturer' },
  software_vendor: { ru: 'Поставщик ПО', en: 'Software vendor' },
  infrastructure: { ru: 'Инфраструктура', en: 'Infrastructure' },
  other: { ru: 'Другое', en: 'Other' },
}

// Slug keys below must mirror enums.PRACTICE_GOALS / enums.CONTINUE_AFTER in
// backend/app/catalogues/construction/enums.py — these maps add the English
// translations the generated catalogue does not carry.
const PRACTICE_GOAL: Record<string, BiLabel> = {
  real_experience: { ru: 'Получить опыт реальных задач', en: 'Real-world experience' },
  find_job: { ru: 'Найти место с дальнейшим трудоустройством', en: 'Find a future job' },
  choose_direction: { ru: 'Определиться с направлением', en: 'Choose a direction' },
  close_practice: { ru: 'Закрыть требования вуза', en: 'Fulfil university requirement' },
}

const CONTINUE_AFTER: Record<string, BiLabel> = {
  yes_full_employment: {
    ru: 'Да, ищу место с трудоустройством',
    en: 'Yes, seeking full employment',
  },
  yes_with_studies: {
    ru: 'Да, при совмещении с учёбой',
    en: 'Yes, while studying',
  },
  no_just_practice: { ru: 'Только практика', en: 'Practice only' },
}

const WEEKLY_LOAD: Record<string, BiLabel> = {
  lt10: { ru: 'до 10 ч/нед', en: '< 10 h/wk' },
  b10_20: { ru: '10–20 ч/нед', en: '10–20 h/wk' },
  b20_40: { ru: '20–40 ч/нед', en: '20–40 h/wk' },
  fulltime: { ru: 'Полный день', en: 'Full-time' },
}

const PAY_EXPECTATION: Record<string, BiLabel> = {
  not_important: { ru: 'Не важно', en: 'Not important' },
  experience_only: { ru: 'Только опыт', en: 'Experience only' },
  desired: { ru: 'Желательна оплата', en: 'Pay preferred' },
  mandatory: { ru: 'Только оплачиваемая', en: 'Paid only' },
}

const YES_NO_DEPENDS: Record<string, BiLabel> = {
  yes: { ru: 'Да', en: 'Yes' },
  no: { ru: 'Нет', en: 'No' },
  depends: { ru: 'По договорённости', en: 'Negotiable' },
}

const COURSE_LABELS: Record<number, BiLabel> = {
  2: { ru: '2 курс', en: '2nd year' },
  3: { ru: '3 курс', en: '3rd year' },
  4: { ru: '4 курс', en: '4th year' },
  5: { ru: 'Выпускник', en: 'Graduate' },
  6: { ru: '1 курс магистратуры', en: '1st year master' },
  7: { ru: '2 курс магистратуры', en: '2nd year master' },
}

const RU_LOOKUPS: Record<string, Record<string, string>> = {
  role: ROLES_RU,
  tool: TOOLS_RU,
  skill: SPECIALIZED_SKILLS_RU,
  soft: SOFT_SKILLS_RU,
  doc: DOC_SECTIONS_RU,
  object: OBJECT_TYPES_RU,
  format: WORK_FORMATS_RU,
  norm: NORMATIVE_DOCS_RU,
  position: POSITION_TYPES_RU,
  ai: AI_TOOLS_RU,
}

const BI_LOOKUPS: Record<string, Record<string, BiLabel>> = {
  company_size: COMPANY_SIZE,
  company_type: COMPANY_TYPE,
  practice_goal: PRACTICE_GOAL,
  continue_after: CONTINUE_AFTER,
  weekly_load: WEEKLY_LOAD,
  pay_expectation: PAY_EXPECTATION,
  travel_ready: YES_NO_DEPENDS,
  own_laptop: YES_NO_DEPENDS,
}

type LabelKind =
  | 'role'
  | 'tool'
  | 'skill'
  | 'soft'
  | 'doc'
  | 'object'
  | 'format'
  | 'norm'
  | 'position'
  | 'ai'
  | 'company_size'
  | 'company_type'
  | 'practice_goal'
  | 'continue_after'
  | 'weekly_load'
  | 'pay_expectation'
  | 'travel_ready'
  | 'own_laptop'

export function labelOf(kind: LabelKind, slug: string): string {
  const lang = useAppStore.getState().language
  if (BI_LOOKUPS[kind]) {
    const entry = BI_LOOKUPS[kind][slug]
    if (entry) return entry[lang]
    return slug
  }
  return RU_LOOKUPS[kind]?.[slug] || slug
}

// Cross-catalogue lookup for slugs of unknown kind (e.g. LLM-generated
// trajectory skills). Tools/roles take priority on the rare key collision.
const ALL_RU: Record<string, string> = {
  ...AI_TOOLS_RU, ...NORMATIVE_DOCS_RU, ...POSITION_TYPES_RU, ...OBJECT_TYPES_RU,
  ...DOC_SECTIONS_RU, ...SOFT_SKILLS_RU, ...SPECIALIZED_SKILLS_RU,
  ...TOOLS_RU, ...ROLES_RU,
}

export function anySlugLabel(slug: string): string | null {
  return ALL_RU[slug] ?? null
}

export function labelsOf(kind: LabelKind, slugs: readonly string[] | null | undefined): string[] {
  if (!slugs) return []
  return slugs.map((s) => labelOf(kind, s))
}

export function courseLabel(course: number | null | undefined): string {
  if (course == null) return ''
  const lang = useAppStore.getState().language
  return COURSE_LABELS[course]?.[lang] || `${course}`
}

