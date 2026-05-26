import { useReducer, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import Wizard from '@/src/components/onboarding/Wizard'
import { constructionApi } from '@/src/lib/constructionApi'
import { employerApi } from '@/src/lib/employerApi'
import { useAppStore } from '@/src/lib/store'
import { api } from '@/src/lib/api'

import EmployerStep1Identity from './employer/EmployerStep1Identity'
import {
  EMP1_INITIAL, emp1IsValid, type EmployerStep1State,
} from './employer/EmployerStep1Identity.state'
import EmployerStep2Contacts from './employer/EmployerStep2Contacts'
import {
  EMP2_INITIAL, emp2IsValid, type EmployerStep2State,
} from './employer/EmployerStep2Contacts.state'

interface State {
  s1: EmployerStep1State
  s2: EmployerStep2State
}

type Action =
  | { type: 's1'; payload: EmployerStep1State }
  | { type: 's2'; payload: EmployerStep2State }

function reducer(state: State, action: Action): State {
  return { ...state, [action.type]: action.payload }
}

function initState(): State {
  const inn = localStorage.getItem('reg_inn') || ''
  if (inn) localStorage.removeItem('reg_inn')
  return { s1: { ...EMP1_INITIAL, inn }, s2: EMP2_INITIAL }
}

const STEPS = [
  { key: 'identity', title: 'Юридические данные и описание' },
  { key: 'contacts', title: 'Контакты и согласие' },
]

export default function ConstructionEmployerOnboarding() {
  const navigate = useNavigate()
  const { setUser } = useAppStore()
  const [state, dispatch] = useReducer(reducer, undefined, initState)
  const [step, setStep] = useState(0)
  const [loading, setLoading] = useState(false)

  const canProceed = step === 0 ? emp1IsValid(state.s1) : emp2IsValid(state.s2)

  const onNext = async () => {
    setLoading(true)
    try {
      if (step === 0) {
        await constructionApi.saveEmployerStep1(toApiStep1(state.s1))
        setStep(1)
      } else {
        await constructionApi.saveEmployerStep2(state.s2)
        await employerApi.createCompanyProfile(toCompanyProfile(state.s1)).catch(() => undefined)
        toast.success('Профиль работодателя готов!')
        const updatedUser = await api.getMe()
        setUser(updatedUser)
        navigate('/employer')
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
      {step === 0 && (
        <EmployerStep1Identity
          value={state.s1}
          onChange={p => dispatch({ type: 's1', payload: p })}
        />
      )}
      {step === 1 && (
        <EmployerStep2Contacts
          value={state.s2}
          onChange={p => dispatch({ type: 's2', payload: p })}
        />
      )}
    </Wizard>
  )
}

const SIZE_LABELS: Record<string, string> = {
  lt15: 'до 15',
  b16_100: '16–100',
  b101_500: '101–500',
  gt500: '500+',
}

const TYPE_LABELS: Record<string, string> = {
  design_org: 'Проектная организация',
  gen_design: 'Генпроектная',
  gen_contractor: 'Генподрядчик',
  developer: 'Девелопер',
  builder: 'Застройщик',
  construction_control: 'Стройконтроль',
  geodesy: 'Геодезическая',
  cadastre: 'Кадастровая',
  bim_bureau: 'BIM-бюро',
  arch_studio: 'Архитектурная мастерская',
  engineering: 'Инжиниринг (ОВиК / ВК / ЭО)',
  materials: 'Производитель материалов',
  software_vendor: 'Поставщик ПО',
  infrastructure: 'Инфраструктура',
  other: 'Другое',
}

function toCompanyProfile(s: EmployerStep1State) {
  return {
    company_name: s.brand_name.trim() || s.legal_name,
    description: s.description || null,
    website: s.website || null,
    industry: s.company_type.map(slug => TYPE_LABELS[slug] ?? slug).join(', ') || null,
    employee_count: s.company_size ? (SIZE_LABELS[s.company_size] ?? s.company_size) : null,
    city: s.cities[0] || null,
  }
}

function toApiStep1(s: EmployerStep1State) {
  return {
    legal_name: s.legal_name,
    brand_name: s.brand_name || null,
    inn: s.inn,
    ogrn: s.ogrn || null,
    legal_address: s.legal_address || null,
    website: s.website || null,
    company_size: s.company_size,
    cities: s.cities,
    company_type: s.company_type,
    description: s.description,
  }
}
