import { useReducer, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Card, CardContent } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'

import BasicsSection from './construction-vacancy/BasicsSection'
import {
  BASICS_INITIAL, basicsIsValid, type BasicsState,
} from './construction-vacancy/BasicsSection.state'
import RequirementsSection from './construction-vacancy/RequirementsSection'
import {
  REQUIREMENTS_INITIAL, requirementsIsValid, type RequirementsState,
} from './construction-vacancy/RequirementsSection.state'
import ScheduleSection from './construction-vacancy/ScheduleSection'
import {
  SCHEDULE_INITIAL, scheduleIsValid, type ScheduleState,
} from './construction-vacancy/ScheduleSection.state'
import { constructionVacancyApi, ConstructionVacancyPayload } from '@/src/lib/constructionVacancyApi'

interface State {
  basics: BasicsState
  requirements: RequirementsState
  schedule: ScheduleState
}

type Action =
  | { type: 'basics'; payload: BasicsState }
  | { type: 'requirements'; payload: RequirementsState }
  | { type: 'schedule'; payload: ScheduleState }

const INITIAL: State = {
  basics: BASICS_INITIAL,
  requirements: REQUIREMENTS_INITIAL,
  schedule: SCHEDULE_INITIAL,
}

function reducer(state: State, action: Action): State {
  return { ...state, [action.type]: action.payload }
}

export default function ConstructionVacancyForm() {
  const navigate = useNavigate()
  const [state, dispatch] = useReducer(reducer, INITIAL)
  const [loading, setLoading] = useState(false)

  const allValid =
    basicsIsValid(state.basics) &&
    requirementsIsValid(state.requirements) &&
    scheduleIsValid(state.schedule)

  const onSubmit = async () => {
    setLoading(true)
    try {
      await constructionVacancyApi.create(toPayload(state))
      toast.success('Вакансия опубликована')
      navigate('/employer/vacancies')
    } catch (e) {
      toast.error(`Ошибка: ${e instanceof Error ? e.message : 'неизвестная'}`)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="max-w-3xl mx-auto p-4 space-y-6">
      <h1 className="text-2xl font-bold">Новая строительная вакансия</h1>
      <Card>
        <CardContent className="pt-6">
          <h2 className="text-lg font-semibold mb-4">Основное</h2>
          <BasicsSection
            value={state.basics}
            onChange={p => dispatch({ type: 'basics', payload: p })}
          />
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-6">
          <h2 className="text-lg font-semibold mb-4">Требования</h2>
          <RequirementsSection
            value={state.requirements}
            onChange={p => dispatch({ type: 'requirements', payload: p })}
          />
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-6">
          <h2 className="text-lg font-semibold mb-4">График и оплата</h2>
          <ScheduleSection
            value={state.schedule}
            onChange={p => dispatch({ type: 'schedule', payload: p })}
          />
        </CardContent>
      </Card>
      <div className="flex gap-3 justify-end">
        <Button variant="outline" onClick={() => navigate('/employer/vacancies')}>
          Отмена
        </Button>
        <Button onClick={onSubmit} disabled={!allValid || loading}>
          {loading ? 'Публикация…' : 'Опубликовать'}
        </Button>
      </div>
    </div>
  )
}

function toPayload(s: State): ConstructionVacancyPayload {
  return {
    title: s.basics.title,
    company: s.basics.company,
    description: s.basics.description,
    direction: 'Other',
    position_type: s.basics.position_type,
    object_types: s.basics.object_types,
    work_format: s.basics.work_format,
    documentation_section: s.requirements.documentation_section,
    required_tools: s.requirements.required_tools,
    required_normatives: s.requirements.required_normatives,
    target_courses: s.schedule.target_courses,
    duration_weeks: s.schedule.duration_weeks ? Number(s.schedule.duration_weeks) : null,
    hours_per_week: s.schedule.hours_per_week ? Number(s.schedule.hours_per_week) : null,
    start_date: s.schedule.start_date || null,
    end_date: s.schedule.end_date || null,
    salary_from: s.schedule.salary_from ? Number(s.schedule.salary_from) : null,
    salary_to: s.schedule.salary_to ? Number(s.schedule.salary_to) : null,
    salary_currency: 'RUR',
    experience: 'noExperience',
    key_skills: [],
  }
}
