import { useReducer, useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import Wizard from '@/src/components/onboarding/Wizard'
import { constructionApi } from '@/src/lib/constructionApi'
import { useAppStore } from '@/src/lib/store'

import Step1Contacts, { STEP1_INITIAL, step1IsValid, Step1State } from './student/Step1Contacts'
import Step2Education, { STEP2_INITIAL, step2IsValid, Step2State } from './student/Step2Education'
import Step3CareerGoals, { STEP3_INITIAL, step3IsValid, Step3State } from './student/Step3CareerGoals'
import Step4ToolMatrix, { STEP4_INITIAL, step4IsValid, Step4State } from './student/Step4ToolMatrix'
import Step5SpecializedSkills, { STEP5_INITIAL, step5IsValid, Step5State } from './student/Step5SpecializedSkills'
import Step6Portfolio, { STEP6_INITIAL, step6IsValid, Step6State } from './student/Step6Portfolio'
import Step7Conditions, { STEP7_INITIAL, step7IsValid, Step7State } from './student/Step7Conditions'
import Step8Notifications, { STEP8_INITIAL, step8IsValid, Step8State } from './student/Step8Notifications'

interface State {
  s1: Step1State
  s2: Step2State
  s3: Step3State
  s4: Step4State
  s5: Step5State
  s6: Step6State
  s7: Step7State
  s8: Step8State
}

type Action =
  | { type: 's1'; payload: Step1State }
  | { type: 's2'; payload: Step2State }
  | { type: 's3'; payload: Step3State }
  | { type: 's4'; payload: Step4State }
  | { type: 's5'; payload: Step5State }
  | { type: 's6'; payload: Step6State }
  | { type: 's7'; payload: Step7State }
  | { type: 's8'; payload: Step8State }

const INITIAL: State = {
  s1: STEP1_INITIAL,
  s2: STEP2_INITIAL,
  s3: STEP3_INITIAL,
  s4: STEP4_INITIAL,
  s5: STEP5_INITIAL,
  s6: STEP6_INITIAL,
  s7: STEP7_INITIAL,
  s8: STEP8_INITIAL,
}

function reducer(state: State, action: Action): State {
  return { ...state, [action.type]: action.payload }
}

const STEPS = [
  { key: 'contacts', title: 'Контакты' },
  { key: 'education', title: 'Образование' },
  { key: 'career', title: 'Карьерные цели' },
  { key: 'tools', title: 'Программное обеспечение' },
  { key: 'skills', title: 'Профессиональные навыки' },
  { key: 'portfolio', title: 'Опыт и портфолио' },
  { key: 'conditions', title: 'Условия работы' },
  { key: 'notifications', title: 'Уведомления' },
]

export default function ConstructionStudentOnboarding() {
  const navigate = useNavigate()
  const { user } = useAppStore()
  const [state, dispatch] = useReducer(reducer, INITIAL)

  // user arrives async (App.tsx fetches /me after mount) — fill once when ready
  const appliedUserId = useRef<string | null>(null)
  useEffect(() => {
    if (!user || appliedUserId.current === user.id) return
    appliedUserId.current = user.id
    dispatch({
      type: 's1',
      payload: { ...STEP1_INITIAL, full_name: user.name, email: user.email },
    })
  }, [user])
  const [step, setStep] = useState(0)
  const [loading, setLoading] = useState(false)

  const canProceed = stepIsValid(step, state)

  const onNext = async () => {
    setLoading(true)
    try {
      await saveStep(step, state)
      if (step < STEPS.length - 1) {
        setStep(prev => prev + 1)
      } else {
        toast.success('Профиль заполнен!')
        navigate('/dashboard')
      }
    } catch (e) {
      toast.error(`Ошибка сохранения: ${e instanceof Error ? e.message : 'неизвестная'}`)
    } finally {
      setLoading(false)
    }
  }

  return (
    <Wizard
      steps={STEPS}
      currentStep={step}
      onBack={() => setStep(prev => Math.max(0, prev - 1))}
      onNext={onNext}
      canProceed={canProceed}
      loading={loading}
      isLast={step === STEPS.length - 1}
    >
      <StepBody step={step} state={state} dispatch={dispatch} />
    </Wizard>
  )
}

interface StepBodyProps {
  step: number
  state: State
  dispatch: React.Dispatch<Action>
}

function StepBody({ step, state, dispatch }: StepBodyProps) {
  switch (step) {
    case 0: return <Step1Contacts value={state.s1} onChange={p => dispatch({ type: 's1', payload: p })} />
    case 1: return <Step2Education value={state.s2} onChange={p => dispatch({ type: 's2', payload: p })} />
    case 2: return <Step3CareerGoals value={state.s3} onChange={p => dispatch({ type: 's3', payload: p })} />
    case 3: return <Step4ToolMatrix value={state.s4} onChange={p => dispatch({ type: 's4', payload: p })} />
    case 4: return <Step5SpecializedSkills value={state.s5} onChange={p => dispatch({ type: 's5', payload: p })} />
    case 5: return <Step6Portfolio value={state.s6} onChange={p => dispatch({ type: 's6', payload: p })} />
    case 6: return <Step7Conditions value={state.s7} course={state.s2.course} onChange={p => dispatch({ type: 's7', payload: p })} />
    case 7: return <Step8Notifications value={state.s8} onChange={p => dispatch({ type: 's8', payload: p })} />
    default: return null
  }
}

function stepIsValid(step: number, s: State): boolean {
  switch (step) {
    case 0: return step1IsValid(s.s1)
    case 1: return step2IsValid(s.s2)
    case 2: return step3IsValid(s.s3)
    case 3: return step4IsValid(s.s4)
    case 4: return step5IsValid(s.s5)
    case 5: return step6IsValid(s.s6)
    case 6: return step7IsValid(s.s7)
    case 7: return step8IsValid(s.s8)
    default: return false
  }
}

async function saveStep(step: number, s: State): Promise<void> {
  const api = constructionApi
  switch (step) {
    case 0: { await api.saveStudentStep1(toApiStep1(s.s1)); return }
    case 1: { await api.saveStudentStep2(toApiStep2(s.s2)); return }
    case 2: { await api.saveStudentStep3(s.s3); return }
    case 3: { await api.saveStudentStep4(s.s4); return }
    case 4: { await api.saveStudentStep5(s.s5); return }
    case 5: { await api.saveStudentStep6(s.s6); return }
    case 6: { await api.saveStudentStep7(toApiStep7(s.s7)); return }
    case 7: { await api.saveStudentStep8(s.s8); return }
  }
}

function toApiStep1(s: Step1State) {
  return {
    full_name: s.full_name,
    email: s.email,
    phone: s.phone,
    telegram: s.telegram || null,
    birth_date: s.birth_date || null,
    consent_data_processing: s.consent_data_processing,
  }
}

function toApiStep2(s: Step2State) {
  return {
    university: s.university,
    course: s.course,
    direction_program: s.direction_program,
    gpa: s.gpa ? Number(s.gpa) : null,
  }
}

function toApiStep7(s: Step7State) {
  return {
    soft_skills: s.soft_skills,
    work_format: s.work_format,
    weekly_load: s.weekly_load,
    practice_start: s.practice_start || null,
    practice_end: s.practice_end || null,
    pay_expectation: s.pay_expectation,
    pay_min: s.pay_min ? Number(s.pay_min) : null,
    travel_ready: s.travel_ready,
    own_laptop: s.own_laptop,
  }
}

