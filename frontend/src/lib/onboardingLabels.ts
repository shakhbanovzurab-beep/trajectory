export const ONBOARDING_LABELS_RU: Record<string, string> = {
  data_science: 'Data Science', ml_engineering: 'ML Engineering',
  data_analytics: 'Аналитика данных', data_engineering: 'Data Engineering',
  nlp_llm: 'NLP / LLM', computer_vision: 'Computer Vision',
  mlops: 'MLOps / DevOps', exploring: 'Ещё определяюсь',
  junior: 'Junior', middle: 'Middle', senior: 'Senior',
  lead: 'Lead / Principal', switching: 'Смена сферы',
  salary_growth: 'Вырасти в зарплате', change_direction: 'Сменить направление',
  first_job: 'Первая работа в DS', level_up_junior: 'Junior → Middle',
  level_up_middle: 'Middle → Senior', level_up_senior: 'Lead / Architect',
  creative_work: 'Исследовательские задачи', remote_work: 'Удалённая работа',
  startup: 'Стартап / свой проект', big_tech: 'Крупная компания',
  enter_ds: 'Войти в Data Science',
  burnout: 'Выгорание', boring_tasks: 'Скучные задачи',
  low_salary: 'Низкая зарплата', no_growth: 'Нет роста',
  imposter: 'Синдром самозванца', overwhelmed: 'Не знаю, что учить',
  no_experience: 'Нет опыта', hard_to_switch: 'Сложно перейти',
  too_many_skills: 'Слишком много технологий', none: 'Всё отлично',
}

export const ONBOARDING_LABELS_EN: Record<string, string> = {
  data_science: 'Data Science', ml_engineering: 'ML Engineering',
  data_analytics: 'Data Analytics', data_engineering: 'Data Engineering',
  nlp_llm: 'NLP / LLM', computer_vision: 'Computer Vision',
  mlops: 'MLOps / DevOps', exploring: 'Still exploring',
  junior: 'Junior', middle: 'Middle', senior: 'Senior',
  lead: 'Lead / Principal', switching: 'Switching fields',
  salary_growth: 'Grow salary', change_direction: 'Change direction',
  first_job: 'First DS job', level_up_junior: 'Junior → Middle',
  level_up_middle: 'Middle → Senior', level_up_senior: 'Lead / Architect',
  creative_work: 'Research tasks', remote_work: 'Remote work',
  startup: 'Startup / own project', big_tech: 'Big tech company',
  enter_ds: 'Enter Data Science',
  burnout: 'Burnout', boring_tasks: 'Boring tasks',
  low_salary: 'Low salary', no_growth: 'No growth',
  imposter: 'Imposter syndrome', overwhelmed: "Don't know what to learn",
  no_experience: 'No experience', hard_to_switch: 'Hard to switch',
  too_many_skills: 'Too many technologies', none: 'All good',
}

export function getOnboardingLabels(language: string): Record<string, string> {
  return language === 'ru' ? ONBOARDING_LABELS_RU : ONBOARDING_LABELS_EN
}
