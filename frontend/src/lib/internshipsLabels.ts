import { CATALOGUES } from './catalogues/construction'

interface SlugItem {
  slug: string
  label: string
}

function buildMap(items: readonly { slug: string; label: string }[]): Record<string, string> {
  const map: Record<string, string> = {}
  for (const item of items) {
    map[item.slug] = item.label
  }
  return map
}

const ROLES = buildMap(CATALOGUES.roles as SlugItem[])
const TOOLS = buildMap(CATALOGUES.tools as SlugItem[])
const SPECIALIZED_SKILLS = buildMap(CATALOGUES.specializedSkills as SlugItem[])
const SOFT_SKILLS = buildMap(CATALOGUES.softSkills as SlugItem[])
const DOC_SECTIONS = buildMap(CATALOGUES.documentationSections as SlugItem[])
const OBJECT_TYPES = buildMap(CATALOGUES.objectTypes as SlugItem[])
const WORK_FORMATS = buildMap(CATALOGUES.workFormats as SlugItem[])
const NORMATIVE_DOCS = buildMap(CATALOGUES.normativeDocs as SlugItem[])
const POSITION_TYPES = buildMap(CATALOGUES.positionTypes as SlugItem[])
const AI_TOOLS = buildMap(CATALOGUES.aiTools as SlugItem[])

const LOOKUPS: Record<string, Record<string, string>> = {
  role: ROLES,
  tool: TOOLS,
  skill: SPECIALIZED_SKILLS,
  soft: SOFT_SKILLS,
  doc: DOC_SECTIONS,
  object: OBJECT_TYPES,
  format: WORK_FORMATS,
  norm: NORMATIVE_DOCS,
  position: POSITION_TYPES,
  ai: AI_TOOLS,
}

const COMPANY_SIZE: Record<string, string> = {
  micro: 'Микро (до 15)',
  small: 'Малая (до 100)',
  medium: 'Средняя (до 250)',
  large: 'Большая (250+)',
}

const COMPANY_TYPE: Record<string, string> = {
  developer: 'Девелопер',
  general_contractor: 'Генподрядчик',
  subcontractor: 'Субподрядчик',
  design_bureau: 'Проектное бюро',
  architecture_studio: 'Архитектурное бюро',
  bim_consultancy: 'BIM-консалтинг',
  construction_supervision: 'Строительный контроль',
  expertise: 'Экспертиза',
  estimating: 'Сметно-договорной отдел',
  technical_customer: 'Технический заказчик',
  manufacturer: 'Производитель материалов',
  surveyor: 'Изыскания/геодезия',
  other: 'Другое',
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

export function labelOf(kind: LabelKind, slug: string): string {
  if (kind === 'company_size') return COMPANY_SIZE[slug] || slug
  if (kind === 'company_type') return COMPANY_TYPE[slug] || slug
  return LOOKUPS[kind]?.[slug] || slug
}

export function labelsOf(kind: LabelKind, slugs: readonly string[] | null | undefined): string[] {
  if (!slugs) return []
  return slugs.map((s) => labelOf(kind, s))
}
