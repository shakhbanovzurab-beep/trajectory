import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, CardContent } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { cn } from '@/src/lib/utils'
import { api, OnboardingData } from '@/src/lib/api'
import { useAppStore } from '@/src/lib/store'
import { toast } from 'sonner'
import {
  Rocket, Target, TrendingUp, Repeat, Sparkles, Brain,
  ChevronRight, ChevronLeft, Check,
} from 'lucide-react'

interface StepContentProps {
  currentStep: number
  data: OnboardingData
  setData: React.Dispatch<React.SetStateAction<OnboardingData>>
  toggleMulti: (field: 'goals' | 'pain_points', value: string) => void
  ru: boolean
}

function StepContent({ currentStep, data, setData, toggleMulti, ru }: StepContentProps) {
  const EXPERIENCE_OPTIONS = [
    { value: 'junior', label: 'Junior', desc: ru ? 'До 1 года опыта' : 'Less than 1 year' },
    { value: 'middle', label: 'Middle', desc: ru ? '1-3 года опыта' : '1–3 years' },
    { value: 'senior', label: 'Senior', desc: ru ? '3-6 лет опыта' : '3–6 years' },
    { value: 'lead', label: 'Lead / Principal', desc: ru ? '6+ лет опыта' : '6+ years' },
    {
      value: 'switching',
      label: ru ? 'Перехожу из другой сферы' : 'Switching careers',
      desc: ru ? 'Меняю карьеру' : 'Career change',
    },
  ]

  const ROLE_OPTIONS = [
    'Data Scientist', 'Data Analyst', 'ML Engineer', 'Data Engineer',
    'MLOps Engineer', 'NLP Engineer', 'CV Engineer', 'BI Analyst',
    'RecSys Engineer', 'Time Series Engineer', 'Research Scientist',
    ru ? 'Другое / Ищу первую работу' : 'Other / Looking for first job',
  ]

  const DIRECTION_OPTIONS = [
    { value: 'data_science', label: 'Data Science', icon: Brain },
    { value: 'ml_engineering', label: 'ML Engineering', icon: Rocket },
    { value: 'data_analytics', label: ru ? 'Аналитика данных' : 'Data Analytics', icon: TrendingUp },
    { value: 'data_engineering', label: 'Data Engineering', icon: Repeat },
    { value: 'nlp_llm', label: 'NLP / LLM', icon: Sparkles },
    { value: 'computer_vision', label: 'Computer Vision', icon: Target },
    { value: 'mlops', label: 'MLOps / DevOps', icon: Rocket },
    { value: 'recsys', label: 'RecSys', icon: Sparkles },
    { value: 'time_series', label: 'Time Series', icon: TrendingUp },
    { value: 'exploring', label: ru ? 'Ещё определяюсь' : 'Still exploring', icon: Target },
  ]

  const SALARY_OPTIONS = [
    { value: 'under_100k', label: ru ? 'До 100 000 руб.' : 'Under ₽100,000' },
    { value: '100k_200k', label: ru ? '100 000 — 200 000 руб.' : '₽100,000 — ₽200,000' },
    { value: '200k_350k', label: ru ? '200 000 — 350 000 руб.' : '₽200,000 — ₽350,000' },
    { value: '350k_500k', label: ru ? '350 000 — 500 000 руб.' : '₽350,000 — ₽500,000' },
    { value: 'over_500k', label: ru ? '500 000+ руб.' : '₽500,000+' },
    { value: 'not_important', label: ru ? 'Зарплата не главное' : 'Salary is not the priority' },
  ]

  function getGoalOptions(expLevel?: string): { value: string; label: string }[] {
    const all: { value: string; label: string; hide?: string[] }[] = [
      { value: 'salary_growth', label: ru ? 'Вырасти в зарплате' : 'Grow salary' },
      { value: 'change_direction', label: ru ? 'Сменить направление' : 'Change direction' },
      {
        value: 'first_job',
        label: ru ? 'Найти первую работу в DS' : 'Find first job in DS',
        hide: ['middle', 'senior', 'lead'],
      },
      {
        value: 'level_up_junior',
        label: ru ? 'Вырасти с Junior до Middle' : 'Grow from Junior to Middle',
        hide: ['middle', 'senior', 'lead'],
      },
      {
        value: 'level_up_middle',
        label: ru ? 'Вырасти с Middle до Senior' : 'Grow from Middle to Senior',
        hide: ['junior', 'lead', 'switching'],
      },
      {
        value: 'level_up_senior',
        label: ru ? 'Перейти в Lead / Architect' : 'Move to Lead / Architect',
        hide: ['junior', 'middle', 'switching'],
      },
      {
        value: 'creative_work',
        label: ru ? 'Заниматься исследовательскими задачами' : 'Work on research tasks',
      },
      { value: 'remote_work', label: ru ? 'Найти удалённую работу' : 'Find remote work' },
      {
        value: 'startup',
        label: ru ? 'Уйти в стартап / свой проект' : 'Join a startup / own project',
      },
      {
        value: 'big_tech',
        label: ru ? 'Попасть в крупную компанию' : 'Join a big tech company',
      },
      {
        value: 'enter_ds',
        label: ru ? 'Войти в Data Science из другой сферы' : 'Enter Data Science from another field',
        hide: ['junior', 'middle', 'senior', 'lead'],
      },
    ]
    return all.filter(o => !o.hide || !expLevel || !o.hide.includes(expLevel))
  }

  function getPainOptions(expLevel?: string): { value: string; label: string }[] {
    const all: { value: string; label: string; hide?: string[] }[] = [
      {
        value: 'burnout',
        label: ru ? 'Выгорание на текущей работе' : 'Burnout at current job',
        hide: ['switching'],
      },
      {
        value: 'boring_tasks',
        label: ru ? 'Скучные/рутинные задачи' : 'Boring/routine tasks',
        hide: ['switching'],
      },
      { value: 'low_salary', label: ru ? 'Низкая зарплата' : 'Low salary' },
      {
        value: 'no_growth',
        label: ru ? 'Нет карьерного роста' : 'No career growth',
        hide: ['switching'],
      },
      { value: 'imposter', label: ru ? 'Синдром самозванца' : 'Impostor syndrome' },
      {
        value: 'overwhelmed',
        label: ru ? 'Не знаю, что учить дальше' : "Don't know what to learn next",
      },
      {
        value: 'no_experience',
        label: ru ? 'Нет опыта для трудоустройства' : 'No experience to get hired',
        hide: ['middle', 'senior', 'lead'],
      },
      {
        value: 'hard_to_switch',
        label: ru ? 'Сложно перейти из другой сферы' : 'Hard to switch from another field',
        hide: ['junior', 'middle', 'senior', 'lead'],
      },
      {
        value: 'too_many_skills',
        label: ru
          ? 'Слишком много технологий — непонятно что нужно'
          : 'Too many technologies — unclear what is needed',
        hide: ['senior', 'lead'],
      },
      {
        value: 'none',
        label: ru ? 'Всё отлично, просто исследую рынок' : "Everything is fine, just exploring",
      },
    ]
    return all.filter(o => !o.hide || !expLevel || !o.hide.includes(expLevel))
  }

  switch (currentStep) {
    case 0:
      return (
        <div className="space-y-3">
          {EXPERIENCE_OPTIONS.map(opt => (
            <button type="button"
              key={opt.value}
              onClick={() => setData({ ...data, experience_level: opt.value })}
              className={cn(
                "w-full text-left p-4 rounded-xl border-2 transition-all",
                data.experience_level === opt.value
                  ? "border-primary bg-primary/5"
                  : "border-transparent bg-muted/50 hover:bg-muted"
              )}
            >
              <div className="font-medium">{opt.label}</div>
              <div className="text-sm text-muted-foreground">{opt.desc}</div>
            </button>
          ))}
        </div>
      )

    case 1:
      return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {ROLE_OPTIONS.map(role => (
            <button type="button"
              key={role}
              onClick={() => setData({ ...data, current_role: role })}
              className={cn(
                "p-3 rounded-xl border-2 text-sm font-medium transition-all",
                data.current_role === role
                  ? "border-primary bg-primary/5"
                  : "border-transparent bg-muted/50 hover:bg-muted"
              )}
            >
              {role}
            </button>
          ))}
        </div>
      )

    case 2:
      return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {DIRECTION_OPTIONS.map(opt => (
            <button type="button"
              key={opt.value}
              onClick={() => setData({ ...data, desired_direction: opt.value })}
              className={cn(
                "flex items-center gap-3 p-4 rounded-xl border-2 text-left transition-all",
                data.desired_direction === opt.value
                  ? "border-primary bg-primary/5"
                  : "border-transparent bg-muted/50 hover:bg-muted"
              )}
            >
              <opt.icon className="size-5 text-primary shrink-0" />
              <span className="text-sm font-medium">{opt.label}</span>
            </button>
          ))}
        </div>
      )

    case 3:
      return (
        <div className="space-y-3">
          {getGoalOptions(data.experience_level).map(opt => (
            <button type="button"
              key={opt.value}
              onClick={() => toggleMulti('goals', opt.value)}
              className={cn(
                "w-full text-left p-3 rounded-xl border-2 text-sm font-medium transition-all flex items-center gap-3",
                data.goals?.includes(opt.value)
                  ? "border-primary bg-primary/5"
                  : "border-transparent bg-muted/50 hover:bg-muted"
              )}
            >
              <div className={cn(
                "size-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors",
                data.goals?.includes(opt.value) ? "border-primary bg-primary" : "border-muted-foreground/30"
              )}>
                {data.goals?.includes(opt.value) && <Check className="size-3 text-primary-foreground" />}
              </div>
              {opt.label}
            </button>
          ))}
        </div>
      )

    case 4:
      return (
        <div className="space-y-3">
          {getPainOptions(data.experience_level).map(opt => (
            <button type="button"
              key={opt.value}
              onClick={() => toggleMulti('pain_points', opt.value)}
              className={cn(
                "w-full text-left p-3 rounded-xl border-2 text-sm font-medium transition-all flex items-center gap-3",
                data.pain_points?.includes(opt.value)
                  ? "border-primary bg-primary/5"
                  : "border-transparent bg-muted/50 hover:bg-muted"
              )}
            >
              <div className={cn(
                "size-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors",
                data.pain_points?.includes(opt.value) ? "border-primary bg-primary" : "border-muted-foreground/30"
              )}>
                {data.pain_points?.includes(opt.value) && <Check className="size-3 text-primary-foreground" />}
              </div>
              {opt.label}
            </button>
          ))}
        </div>
      )

    case 5:
      return (
        <div className="space-y-3">
          {SALARY_OPTIONS.map(opt => (
            <button type="button"
              key={opt.value}
              onClick={() => setData({ ...data, salary_expectation: opt.value })}
              className={cn(
                "w-full text-left p-4 rounded-xl border-2 text-sm font-medium transition-all",
                data.salary_expectation === opt.value
                  ? "border-primary bg-primary/5"
                  : "border-transparent bg-muted/50 hover:bg-muted"
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )

    default:
      return null
  }
}

interface Props {
  isRetake?: boolean
  onComplete?: () => void
}

export default function OnboardingLegacy({ isRetake, onComplete }: Props) {
  const navigate = useNavigate()
  const { setUser, language } = useAppStore()
  const ru = language === 'ru'
  const [currentStep, setCurrentStep] = useState(0)
  const [loading, setLoading] = useState(false)
  const [data, setData] = useState<OnboardingData>({
    goals: [],
    pain_points: [],
  })

  const STEPS = [
    { key: 'experience_level', title: ru ? 'Ваш уровень опыта' : 'Your experience level' },
    { key: 'current_role', title: ru ? 'Текущая роль' : 'Current role' },
    { key: 'desired_direction', title: ru ? 'Куда хотите двигаться?' : 'Where do you want to go?' },
    { key: 'goals', title: ru ? 'Ваши цели' : 'Your goals' },
    { key: 'pain_points', title: ru ? 'Что беспокоит?' : 'What concerns you?' },
    { key: 'salary_expectation', title: ru ? 'Зарплатные ожидания' : 'Salary expectations' },
  ]

  const toggleMulti = (field: 'goals' | 'pain_points', value: string) => {
    setData(prev => {
      const arr = prev[field] || []
      return {
        ...prev,
        [field]: arr.includes(value) ? arr.filter(v => v !== value) : [...arr, value],
      }
    })
  }

  const handleFinish = async () => {
    setLoading(true)
    try {
      const updated = await api.updateOnboarding(data)
      setUser(updated)
      toast.success(ru ? 'Профиль настроен!' : 'Profile set up!')
      if (onComplete) {
        onComplete()
      } else {
        navigate('/dashboard')
      }
    } catch {
      toast.error(ru ? 'Ошибка сохранения' : 'Save error')
    } finally {
      setLoading(false)
    }
  }

  const canProceed = () => {
    switch (currentStep) {
      case 0: return !!data.experience_level
      case 1: return !!data.current_role
      case 2: return !!data.desired_direction
      case 3: return (data.goals?.length || 0) > 0
      case 4: return (data.pain_points?.length || 0) > 0
      case 5: return !!data.salary_expectation
      default: return false
    }
  }

  return (
    <div className={cn(
      "flex items-center justify-center p-4",
      isRetake ? "min-h-0" : "min-h-screen bg-background"
    )}>
      <div className="w-full max-w-lg space-y-6">
        {!isRetake && (
          <div className="text-center space-y-1">
            <h1 className="text-2xl font-bold">
              {ru ? 'Расскажите о себе' : 'Tell us about yourself'}
            </h1>
            <p className="text-sm text-muted-foreground">
              {ru
                ? 'Это поможет персонализировать рекомендации'
                : 'This will help personalize your recommendations'}
            </p>
          </div>
        )}

        <div className="flex gap-1.5">
          {STEPS.map((step, i) => (
            <div
              key={step.key}
              className={cn(
                "h-1.5 flex-1 rounded-full transition-colors",
                i <= currentStep ? "bg-primary" : "bg-muted"
              )}
            />
          ))}
        </div>

        <Card>
          <CardContent className="pt-6">
            <h2 className="text-lg font-semibold mb-4">{STEPS[currentStep].title}</h2>
            <StepContent
              currentStep={currentStep}
              data={data}
              setData={setData}
              toggleMulti={toggleMulti}
              ru={ru}
            />
          </CardContent>
        </Card>

        <div className="flex gap-3">
          {currentStep > 0 && (
            <Button
              variant="outline"
              onClick={() => setCurrentStep(prev => prev - 1)}
              className="flex-1"
            >
              <ChevronLeft className="size-4 mr-1" /> {ru ? 'Назад' : 'Back'}
            </Button>
          )}
          {currentStep < STEPS.length - 1 ? (
            <Button
              onClick={() => setCurrentStep(prev => prev + 1)}
              disabled={!canProceed()}
              className="flex-1"
            >
              {ru ? 'Далее' : 'Next'} <ChevronRight className="size-4 ml-1" />
            </Button>
          ) : (
            <Button
              onClick={handleFinish}
              disabled={!canProceed() || loading}
              className="flex-1"
            >
              {loading
                ? (ru ? 'Сохранение...' : 'Saving...')
                : (ru ? 'Готово' : 'Done')}
            </Button>
          )}
        </div>

        {!isRetake && (
          <button type="button"
            onClick={() => {
              if (currentStep < STEPS.length - 1) {
                setCurrentStep(prev => prev + 1)
              } else {
                handleFinish()
              }
            }}
            className="block mx-auto text-sm text-muted-foreground hover:text-foreground"
          >
            {ru ? 'Пропустить' : 'Skip'}
          </button>
        )}
      </div>
    </div>
  )
}
