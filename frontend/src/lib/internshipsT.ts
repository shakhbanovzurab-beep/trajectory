import { useAppStore } from './store'

interface Bi {
  ru: string
  en: string
}

const T: Record<string, Bi> = {
  // Headings & subtitles
  hub_student_title: { ru: 'Стажировка', en: 'Internship' },
  hub_student_sub: {
    ru: 'Выберите компанию, отправьте заявку и подпишите соглашение через НЭП.',
    en: 'Pick a company, submit an application, and sign the agreement via NES.',
  },
  hub_employer_title: { ru: 'Стажёры', en: 'Interns' },
  hub_employer_sub: {
    ru: 'Принимайте заявки и приглашайте кандидатов. Соглашение фиксируется НЭП.',
    en: 'Review applications and invite candidates. Agreement is signed via NES.',
  },
  // Tabs
  tab_companies: { ru: 'Компании', en: 'Companies' },
  tab_students: { ru: 'Студенты', en: 'Students' },
  tab_applications: { ru: 'Мои заявки', en: 'My applications' },
  tab_applications_employer: { ru: 'Заявки', en: 'Applications' },
  tab_agreements: { ru: 'Стажировки', en: 'Internships' },
  // Filters
  filter_skill: { ru: 'Навык (например, Revit)', en: 'Skill (e.g. Revit)' },
  filter_industry: { ru: 'Отрасль', en: 'Industry' },
  filter_size: { ru: 'Размер', en: 'Size' },
  filter_paid_only: { ru: 'Только оплачиваемые', en: 'Paid only' },
  filter_any_industry: { ru: 'Любая отрасль', en: 'Any industry' },
  filter_any_size: { ru: 'Любой размер', en: 'Any size' },
  filter_any_course: { ru: 'Любой курс', en: 'Any year' },
  sort_match: { ru: 'По релевантности', en: 'By relevance' },
  sort_rating: { ru: 'По рейтингу', en: 'By rating' },
  sort_name: { ru: 'По имени', en: 'By name' },
  sort_course: { ru: 'По курсу', en: 'By year' },
  // Empty states
  empty_companies: { ru: 'Компаний не найдено', en: 'No companies found' },
  empty_students: { ru: 'Студентов не найдено', en: 'No students found' },
  empty_applications: { ru: 'Заявок нет', en: 'No applications yet' },
  empty_agreements: { ru: 'Стажировок нет', en: 'No internships yet' },
  // Buttons
  btn_invite: { ru: 'Пригласить на стажировку', en: 'Invite to internship' },
  btn_invited: { ru: 'Приглашён', en: 'Invited' },
  btn_invite_accepted: { ru: 'Приглашение принято', en: 'Invitation accepted' },
  btn_invite_rejected: { ru: 'Приглашение отклонено', en: 'Invitation declined' },
  btn_apply: { ru: 'Подать заявку', en: 'Submit application' },
  btn_applied: { ru: 'Заявка отправлена', en: 'Application sent' },
  btn_apply_accepted: { ru: 'Заявка принята', en: 'Application accepted' },
  btn_apply_rejected: { ru: 'Заявка отклонена', en: 'Application declined' },
  btn_accept: { ru: 'Принять', en: 'Accept' },
  btn_reject: { ru: 'Отклонить', en: 'Reject' },
  btn_withdraw: { ru: 'Отозвать', en: 'Withdraw' },
  btn_save: { ru: 'Сохранить', en: 'Save' },
  btn_cancel: { ru: 'Отмена', en: 'Cancel' },
  btn_send: { ru: 'Отправить', en: 'Send' },
  // Dialog
  dlg_reject_title: { ru: 'Причина отказа', en: 'Rejection reason' },
  dlg_reject_placeholder: {
    ru: 'Укажите причину отклонения заявки',
    en: 'State the reason for declining the application',
  },
  dlg_cover_note: {
    ru: 'Сопроводительное письмо (необязательно)',
    en: 'Cover note (optional)',
  },
  // Application list
  appl_kind_student: { ru: 'Заявка студента', en: 'Student application' },
  appl_kind_invitation: { ru: 'Приглашение', en: 'Invitation' },
  appl_status_pending: { ru: 'Ожидает', en: 'Pending' },
  appl_status_accepted: { ru: 'Принято', en: 'Accepted' },
  appl_status_rejected: { ru: 'Отклонено', en: 'Rejected' },
  appl_status_withdrawn: { ru: 'Отозвано', en: 'Withdrawn' },
  appl_status_auto_rejected: { ru: 'Авто-отклонено', en: 'Auto-rejected' },
  appl_from_company: { ru: 'Компания', en: 'Company' },
  appl_from_student: { ru: 'Студент', en: 'Student' },
  // Period banner
  period_active: { ru: 'Активный период', en: 'Active period' },
  period_starts_in: { ru: 'Старт через', en: 'Starts in' },
  period_no_active: { ru: 'Нет активного периода стажировок', en: 'No active period' },
  period_dates: { ru: 'с', en: 'from' },
  period_dates_to: { ru: 'по', en: 'to' },
  // Profile sections — student view
  sec_target_roles: { ru: 'Целевые направления', en: 'Target roles' },
  sec_specialized: { ru: 'Специализированные навыки', en: 'Specialized skills' },
  sec_soft_skills: { ru: 'Soft skills', en: 'Soft skills' },
  sec_doc_sections: { ru: 'Разделы документации', en: 'Documentation sections' },
  sec_object_types: { ru: 'Типы объектов', en: 'Object types' },
  sec_work_format: { ru: 'Формат работы', en: 'Work format' },
  sec_tool_levels: { ru: 'Инструменты', en: 'Tools' },
  sec_normative: { ru: 'Нормативные документы', en: 'Normative documents' },
  sec_ai_tools: { ru: 'AI-инструменты', en: 'AI tools' },
  sec_languages: { ru: 'Языки', en: 'Languages' },
  sec_practice_goal: { ru: 'Цель практики', en: 'Practice goal' },
  sec_continue_after: { ru: 'Готов продолжить после', en: 'Open to continue after' },
  sec_about_me: { ru: 'О себе', en: 'About me' },
  sec_weekly_load: { ru: 'Недельная нагрузка', en: 'Weekly load' },
  sec_pay_min: { ru: 'Минимальная оплата', en: 'Minimum pay' },
  sec_pay_expectation: { ru: 'Ожидания по оплате', en: 'Pay expectation' },
  sec_travel_ready: { ru: 'Готовность к командировкам', en: 'Travel readiness' },
  sec_own_laptop: { ru: 'Свой ноутбук', en: 'Own laptop' },
  sec_university: { ru: 'Университет', en: 'University' },
  sec_course: { ru: 'Курс', en: 'Year' },
  sec_portfolio: { ru: 'Портфолио', en: 'Portfolio' },
  sec_gpa: { ru: 'Средний балл', en: 'GPA' },
  sec_direction: { ru: 'Направление подготовки', en: 'Study programme' },
  // Profile sections — company view
  sec_legal: { ru: 'Юридическое наименование', en: 'Legal name' },
  sec_brand: { ru: 'Бренд', en: 'Brand' },
  sec_inn: { ru: 'ИНН', en: 'INN' },
  sec_ogrn: { ru: 'ОГРН', en: 'OGRN' },
  sec_industry: { ru: 'Профиль', en: 'Profile' },
  sec_size: { ru: 'Размер', en: 'Size' },
  sec_legal_address: { ru: 'Юр. адрес', en: 'Legal address' },
  sec_website: { ru: 'Сайт', en: 'Website' },
  sec_about_company: { ru: 'О компании', en: 'About the company' },
  sec_cities: { ru: 'Города', en: 'Cities' },
  sec_company_types: { ru: 'Виды деятельности', en: 'Activities' },
  sec_hr_contact: { ru: 'Контакт HR', en: 'HR contact' },
  sec_decision_maker: { ru: 'Принимающий решение', en: 'Decision maker' },
  sec_verified: { ru: 'Проверено DaData', en: 'DaData verified' },
  sec_reviews: { ru: 'Отзывы стажёров', en: 'Intern reviews' },
  sec_no_reviews: { ru: 'Отзывов пока нет', en: 'No reviews yet' },
  // Misc
  match_label: { ru: 'Совпадение', en: 'Match' },
  rate_per_month: { ru: '₽/мес', en: '₽/month' },
  units_h_per_week: { ru: 'ч/нед', en: 'h/wk' },
  emdash: { ru: '—', en: '—' },
  chat_title: { ru: 'Чат', en: 'Chat' },
  chat_empty: { ru: 'Сообщений пока нет', en: 'No messages yet' },
  chat_placeholder: { ru: 'Сообщение…', en: 'Type a message…' },
  chat_locked: {
    ru: 'Чат откроется после подписания соглашения обеими сторонами',
    en: 'Chat opens once both parties sign the agreement',
  },
}

export type TranslationKey = keyof typeof T

export function useTr(): (key: TranslationKey) => string {
  const lang = useAppStore((s) => s.language)
  return (key) => T[key]?.[lang] ?? String(key)
}
