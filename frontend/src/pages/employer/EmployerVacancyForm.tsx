import React, { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Label } from '@/src/components/ui/label'
import { ArrowLeft, Save, Eye, MousePointerClick, Heart, SkipForward, AlertTriangle, Lightbulb, BarChart3 } from 'lucide-react'
import { Badge } from '@/src/components/ui/badge'
import { Skeleton } from '@/src/components/ui/skeleton'
import { employerApi } from '@/src/lib/employerApi'
import { useAppStore } from '@/src/lib/store'
import RichTextEditor from '@/src/components/ui/rich-text-editor'

interface FormState {
  title: string; company: string; salaryFrom: string; salaryTo: string
  experience: string; direction: string; area: string; description: string; skillsText: string
}

const INITIAL_FORM: FormState = {
  title: '', company: '', salaryFrom: '', salaryTo: '',
  experience: 'noExperience', direction: 'Other', area: '', description: '', skillsText: '',
}

export default function EmployerVacancyForm() {
  const { id } = useParams()
  const navigate = useNavigate()
  const isEdit = id && id !== 'new'
  const { language } = useAppStore()

  const t = {
    ru: {
      editTitle: 'Редактировать вакансию',
      newTitle: 'Новая вакансия',
      cardTitle: 'Информация о вакансии',
      labelTitle: 'Название вакансии *',
      labelCompany: 'Компания *',
      placeholderCompany: 'Название компании',
      labelSalaryFrom: 'Зарплата от',
      labelSalaryTo: 'Зарплата до',
      labelExperience: 'Опыт',
      labelDirection: 'Направление',
      labelArea: 'Город',
      placeholderArea: 'Москва',
      labelSkills: 'Ключевые навыки (через запятую)',
      labelDescription: 'Описание',
      placeholderDescription: 'Подробное описание вакансии, требования, условия...',
      cancel: 'Отмена',
      saving: 'Сохранение...',
      save: 'Сохранить',
      create: 'Создать',
      expNoExperience: 'Без опыта',
      exp1to3: '1-3 года',
      exp3to6: '3-6 лет',
      expMore6: 'Более 6 лет',
      dirOther: 'Другое',
      analytics: 'Аналитика',
      views: 'Просмотры',
      appliesExt: 'Внешние отклики',
      appliesInt: 'Внутренние отклики',
      favorites: 'В избранном',
      skips: 'Пропуски',
      tips: 'Рекомендации по улучшению',
      tipsEmpty: 'Нет замечаний — ваша вакансия выглядит отлично!',
      priorityHigh: 'Высокий',
      priorityMedium: 'Средний',
      priorityLow: 'Низкий',
    },
    en: {
      editTitle: 'Edit Vacancy',
      newTitle: 'New Vacancy',
      cardTitle: 'Vacancy Information',
      labelTitle: 'Vacancy Title *',
      labelCompany: 'Company *',
      placeholderCompany: 'Company Name',
      labelSalaryFrom: 'Salary From',
      labelSalaryTo: 'Salary To',
      labelExperience: 'Experience',
      labelDirection: 'Direction',
      labelArea: 'City',
      placeholderArea: 'Moscow',
      labelSkills: 'Key Skills (comma-separated)',
      labelDescription: 'Description',
      placeholderDescription: 'Detailed vacancy description, requirements, conditions...',
      cancel: 'Cancel',
      saving: 'Saving...',
      save: 'Save',
      create: 'Create',
      expNoExperience: 'No experience',
      exp1to3: '1-3 years',
      exp3to6: '3-6 years',
      expMore6: 'More than 6 years',
      dirOther: 'Other',
      analytics: 'Analytics',
      views: 'Views',
      appliesExt: 'External Applies',
      appliesInt: 'Internal Applies',
      favorites: 'Favorites',
      skips: 'Skips',
      tips: 'Improvement Tips',
      tipsEmpty: 'No tips — your vacancy looks great!',
      priorityHigh: 'High',
      priorityMedium: 'Medium',
      priorityLow: 'Low',
    },
  }[language]

  const EXPERIENCE_OPTIONS = [
    { value: 'noExperience', label: t.expNoExperience },
    { value: 'between1And3', label: t.exp1to3 },
    { value: 'between3And6', label: t.exp3to6 },
    { value: 'moreThan6', label: t.expMore6 },
  ]

  const DIRECTIONS = [
    'Data Scientist', 'Data Analyst', 'Data Engineer', 'ML Engineer',
    'Deep Learning Engineer', 'MLOps Engineer', 'BI Analyst',
    'NLP Engineer', 'LLM Engineer', 'CV Engineer',
    'RecSys Engineer', 'Time Series Specialist', t.dirOther,
  ]

  interface VacancyAnalytics {
    views: number; applies_external: number; applies_internal: number
    favorites: number; skips: number
  }
  interface Tip { category: string; priority: string; message: string }

  const [st, setSt] = useState({
    form: INITIAL_FORM as FormState, saving: false, loading: false,
    analytics: null as VacancyAnalytics | null, tips: [] as Tip[],
    companyLocked: false,
  })
  const { form, saving, loading, analytics, tips, companyLocked } = st
  const setForm = (v: FormState | ((p: FormState) => FormState)) => setSt(s => ({ ...s, form: typeof v === 'function' ? v(s.form) : v }))
  const setSaving = (v: boolean) => setSt(s => ({ ...s, saving: v }))

  const upd = (field: keyof FormState, value: string) => setForm(f => ({ ...f, [field]: value }))

  useEffect(() => {
    if (isEdit) return
    employerApi.getCompanyProfile()
      .then(cp => { if (cp?.company_name) setSt(s => ({ ...s, companyLocked: true, form: { ...s.form, company: cp.company_name } })) })
      .catch(() => {})
  }, [isEdit])

  useEffect(() => {
    if (!isEdit) return
    setSt(s => ({ ...s, loading: true }))
    Promise.all([
      employerApi.getVacancy(id),
      employerApi.getVacancyAnalytics(id).catch(() => null),
      employerApi.getVacancyTips(id).catch(() => ({ tips: [] })),
    ]).then(([vacancy, analyticsData, tipsData]) => {
      setSt(s => ({
        ...s, loading: false,
        analytics: analyticsData,
        tips: tipsData?.tips || [],
        form: {
          title: vacancy.title, company: vacancy.company,
          salaryFrom: vacancy.salary_from?.toString() || '',
          salaryTo: vacancy.salary_to?.toString() || '',
          experience: vacancy.experience, direction: vacancy.direction,
          area: vacancy.area, description: vacancy.description || '',
          skillsText: vacancy.key_skills.join(', '),
        },
      }))
    }).catch(() => navigate('/employer/vacancies'))
  }, [id])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.title || !form.company) return

    setSaving(true)
    const data = {
      title: form.title,
      company: form.company,
      salary_from: form.salaryFrom ? Number(form.salaryFrom) : null,
      salary_to: form.salaryTo ? Number(form.salaryTo) : null,
      experience: form.experience,
      direction: form.direction,
      area: form.area,
      description: form.description,
      key_skills: form.skillsText.split(',').flatMap((s) => { const v = s.trim(); return v ? [v] : [] }),
    }

    try {
      if (isEdit) {
        await employerApi.updateVacancy(id, data)
      } else {
        await employerApi.createVacancy(data)
      }
      navigate('/employer/vacancies')
    } catch { /* ignore */ }
    setSaving(false)
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => navigate('/employer/vacancies')}>
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <h1 className="text-2xl font-bold">{isEdit ? t.editTitle : t.newTitle}</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t.cardTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="title">{t.labelTitle}</Label>
              <Input id="title" value={form.title} onChange={(e) => upd('title', e.target.value)} placeholder="Senior Data Scientist" required />
            </div>

            <div className="space-y-2">
              <Label htmlFor="company">{t.labelCompany}</Label>
              <Input id="company" value={form.company} onChange={(e) => upd('company', e.target.value)} placeholder={t.placeholderCompany} required disabled={companyLocked} className={companyLocked ? 'opacity-70' : ''} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="salaryFrom">{t.labelSalaryFrom}</Label>
                <Input id="salaryFrom" type="number" value={form.salaryFrom} onChange={(e) => upd('salaryFrom', e.target.value)} placeholder="100000" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="salaryTo">{t.labelSalaryTo}</Label>
                <Input id="salaryTo" type="number" value={form.salaryTo} onChange={(e) => upd('salaryTo', e.target.value)} placeholder="250000" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="experience">{t.labelExperience}</Label>
                <select id="experience" value={form.experience} onChange={(e) => upd('experience', e.target.value)}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {EXPERIENCE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="direction">{t.labelDirection}</Label>
                <select id="direction" value={form.direction} onChange={(e) => upd('direction', e.target.value)}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {DIRECTIONS.map((dir) => (
                    <option key={dir} value={dir}>{dir}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="area">{t.labelArea}</Label>
              <Input id="area" value={form.area} onChange={(e) => upd('area', e.target.value)} placeholder={t.placeholderArea} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="skills">{t.labelSkills}</Label>
              <Input id="skills" value={form.skillsText} onChange={(e) => upd('skillsText', e.target.value)} placeholder="Python, SQL, Machine Learning, TensorFlow" />
            </div>

            <div className="space-y-2">
              <Label>{t.labelDescription}</Label>
              {!loading && (
                <RichTextEditor
                  content={form.description}
                  onChange={(v: string) => upd('description', v)}
                  placeholder={t.placeholderDescription}
                />
              )}
            </div>

            <div className="flex justify-end gap-3 pt-4">
              <Button type="button" variant="outline" onClick={() => navigate('/employer/vacancies')}>
                {t.cancel}
              </Button>
              <Button type="submit" disabled={saving || !form.title || !form.company}>
                <Save className="w-4 h-4 mr-2" />
                {saving ? t.saving : isEdit ? t.save : t.create}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
      {/* Analytics */}
      {isEdit && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-primary" />
              {t.analytics}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!analytics ? (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {['sk-views', 'sk-ext', 'sk-int', 'sk-fav', 'sk-skip'].map((key) => (
                  <Skeleton key={key} className="h-16" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <AnalyticsStat icon={Eye} label={t.views} value={analytics.views} />
                <AnalyticsStat icon={MousePointerClick} label={t.appliesExt} value={analytics.applies_external} />
                <AnalyticsStat icon={MousePointerClick} label={t.appliesInt} value={analytics.applies_internal} />
                <AnalyticsStat icon={Heart} label={t.favorites} value={analytics.favorites} />
                <AnalyticsStat icon={SkipForward} label={t.skips} value={analytics.skips} />
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Tips */}
      {isEdit && tips.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Lightbulb className="w-5 h-5 text-yellow-500" />
              {t.tips}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {tips.map((tip) => (
              <div key={`${tip.category}-${tip.priority}`} className="flex items-start gap-3 p-3 rounded-lg border bg-muted/30">
                <AlertTriangle className={`w-4 h-4 mt-0.5 shrink-0 ${tip.priority === 'high' ? 'text-red-500' : tip.priority === 'medium' ? 'text-yellow-500' : 'text-blue-500'}`} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm">{tip.message}</p>
                  <div className="flex gap-2 mt-1">
                    <Badge variant="outline" className="text-[10px]">{tip.category}</Badge>
                    <Badge variant={tip.priority === 'high' ? 'destructive' : 'secondary'} className="text-[10px]">
                      {tip.priority === 'high' ? t.priorityHigh : tip.priority === 'medium' ? t.priorityMedium : t.priorityLow}
                    </Badge>
                  </div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {isEdit && tips.length === 0 && analytics && (
        <Card>
          <CardContent className="py-6 text-center text-muted-foreground flex items-center justify-center gap-2">
            <Lightbulb className="w-5 h-5 text-green-500" />
            {t.tipsEmpty}
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function AnalyticsStat({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: number }) {
  return (
    <div className="text-center p-3 rounded-lg border">
      <Icon className="w-5 h-5 mx-auto mb-1 text-muted-foreground" />
      <p className="text-2xl font-bold">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  )
}
