import React, { useState, useRef, useCallback, useEffect, useReducer } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Label } from '@/src/components/ui/label'
import { Avatar, AvatarFallback, AvatarImage } from '@/src/components/ui/avatar'
import { Badge } from '@/src/components/ui/badge'
import { User, Mail, MapPin, Briefcase, Github, Linkedin, Camera, Upload, FileText, CheckCircle2, RotateCcw, AtSign, CheckCircle, XCircle, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/src/lib/store'
import { api } from '@/src/lib/api'
import { useDropzone } from 'react-dropzone'
import { cn } from '@/src/lib/utils'
import Onboarding from './Onboarding'

const ONBOARDING_LABELS_RU: Record<string, string> = {
  // directions
  data_science: 'Data Science', ml_engineering: 'ML Engineering',
  data_analytics: 'Аналитика данных', data_engineering: 'Data Engineering',
  nlp_llm: 'NLP / LLM', computer_vision: 'Computer Vision',
  mlops: 'MLOps / DevOps', exploring: 'Ещё определяюсь',
  // experience
  junior: 'Junior', middle: 'Middle', senior: 'Senior',
  lead: 'Lead / Principal', switching: 'Смена сферы',
  // goals
  salary_growth: 'Вырасти в зарплате', change_direction: 'Сменить направление',
  first_job: 'Первая работа в DS', level_up_junior: 'Junior → Middle',
  level_up_middle: 'Middle → Senior', level_up_senior: 'Lead / Architect',
  creative_work: 'Исследовательские задачи', remote_work: 'Удалённая работа',
  startup: 'Стартап / свой проект', big_tech: 'Крупная компания',
  enter_ds: 'Войти в Data Science',
  // pain points
  burnout: 'Выгорание', boring_tasks: 'Скучные задачи',
  low_salary: 'Низкая зарплата', no_growth: 'Нет роста',
  imposter: 'Синдром самозванца', overwhelmed: 'Не знаю, что учить',
  no_experience: 'Нет опыта', hard_to_switch: 'Сложно перейти',
  too_many_skills: 'Слишком много технологий', none: 'Всё отлично',
}

const ONBOARDING_LABELS_EN: Record<string, string> = {
  // directions
  data_science: 'Data Science', ml_engineering: 'ML Engineering',
  data_analytics: 'Data Analytics', data_engineering: 'Data Engineering',
  nlp_llm: 'NLP / LLM', computer_vision: 'Computer Vision',
  mlops: 'MLOps / DevOps', exploring: 'Still exploring',
  // experience
  junior: 'Junior', middle: 'Middle', senior: 'Senior',
  lead: 'Lead / Principal', switching: 'Switching fields',
  // goals
  salary_growth: 'Grow salary', change_direction: 'Change direction',
  first_job: 'First DS job', level_up_junior: 'Junior → Middle',
  level_up_middle: 'Middle → Senior', level_up_senior: 'Lead / Architect',
  creative_work: 'Research tasks', remote_work: 'Remote work',
  startup: 'Startup / own project', big_tech: 'Big tech company',
  enter_ds: 'Enter Data Science',
  // pain points
  burnout: 'Burnout', boring_tasks: 'Boring tasks',
  low_salary: 'Low salary', no_growth: 'No growth',
  imposter: 'Imposter syndrome', overwhelmed: "Don't know what to learn",
  no_experience: 'No experience', hard_to_switch: 'Hard to switch',
  too_many_skills: 'Too many technologies', none: 'All good',
}

export default function Profile() {
  const { language, user, setUser } = useAppStore()
  const queryClient = useQueryClient()
  const ONBOARDING_LABELS = language === 'ru' ? ONBOARDING_LABELS_RU : ONBOARDING_LABELS_EN
  const avatarInputRef = useRef<HTMLInputElement>(null)
  const [showOnboarding, setShowOnboarding] = useState(false)
  type UsernameStatus = 'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  type UsernameState = { input: string; status: UsernameStatus }
  type UsernameAction = Partial<UsernameState>
  const [usernameState, dispatchUsername] = useReducer(
    (s: UsernameState, a: UsernameAction): UsernameState => ({ ...s, ...a }),
    { input: user?.username || '', status: 'idle' as UsernameStatus }
  )
  const { input: usernameInput, status: usernameStatus } = usernameState

  const t = {
    ru: {
      title: 'Профиль',
      personalInfo: 'Личная информация',
      personalInfoDesc: 'Изменения сохраняются при выходе из поля',
      fullName: 'Полное имя',
      username: 'Никнейм',
      usernamePlaceholder: 'ivan_petrov',
      usernameHint: '3–30 символов: a-z, 0-9, _',
      usernameAvailable: 'Доступен',
      usernameTaken: 'Уже занят',
      usernameInvalid: '3–30 символов, только a-z, 0-9, _',
      usernameSave: 'Сохранить',
      email: 'Email',
      location: 'Местоположение',
      job: 'Должность',
      social: 'Социальные сети',
      saved: 'сохранено',
      resume: 'Резюме',
      resumeDesc: 'Загрузите резюме для персонализированных рекомендаций и AI-ассистента',
      uploadResume: 'Перетащите резюме или нажмите для выбора',
      resumeFormats: 'PDF, DOCX',
      resumeUploaded: 'Резюме загружено',
      resumeLoading: 'Загрузка...',
      currentResume: 'Текущее резюме',
      onboardingTitle: 'Цели и предпочтения',
      onboardingDesc: 'Пройдите онбординг заново, чтобы обновить свои цели',
      retakeOnboarding: 'Перепройти онбординг',
      changeAvatar: 'Фото обновлено',
      uploadFailed: 'Не удалось загрузить',
    },
    en: {
      title: 'Profile',
      personalInfo: 'Personal Information',
      personalInfoDesc: 'Changes are saved on blur',
      fullName: 'Full Name',
      username: 'Username',
      usernamePlaceholder: 'ivan_petrov',
      usernameHint: '3–30 chars: a-z, 0-9, _',
      usernameAvailable: 'Available',
      usernameTaken: 'Already taken',
      usernameInvalid: '3–30 chars, a-z, 0-9, _ only',
      usernameSave: 'Save',
      email: 'Email',
      location: 'Location',
      job: 'Job Title',
      social: 'Social Networks',
      saved: 'saved',
      resume: 'Resume',
      resumeDesc: 'Upload your resume for personalized recommendations and AI assistant',
      uploadResume: 'Drag & drop resume or click to browse',
      resumeFormats: 'PDF, DOCX',
      resumeUploaded: 'Resume uploaded',
      resumeLoading: 'Uploading...',
      currentResume: 'Current resume',
      onboardingTitle: 'Goals & Preferences',
      onboardingDesc: 'Retake onboarding to update your goals',
      retakeOnboarding: 'Retake onboarding',
      changeAvatar: 'Photo updated',
      uploadFailed: 'Upload failed',
    }
  }[language]

  const updateMutation = useMutation({
    mutationFn: (data: Record<string, string>) => api.updateMe(data),
    onSuccess: (updated) => {
      setUser(updated)
      queryClient.invalidateQueries({ queryKey: ['me'] })
    }
  })

  const resumeMutation = useMutation({
    mutationFn: (file: File) => api.uploadResume(file),
    onSuccess: (updated) => {
      setUser(updated)
      queryClient.invalidateQueries({ queryKey: ['me'] })
      toast.success(t.resumeUploaded)
    },
    onError: () => {
      toast.error(t.uploadFailed)
    }
  })

  const avatarMutation = useMutation({
    mutationFn: (file: File) => api.uploadAvatar(file),
    onSuccess: (updated) => {
      setUser(updated)
      queryClient.invalidateQueries({ queryKey: ['me'] })
      toast.success(t.changeAvatar)
    },
    onError: () => {
      toast.error(t.uploadFailed)
    }
  })

  const handleBlur = (field: string, key: string, value: string) => {
    const current = (user as any)?.[key] || ''
    if (value !== current) {
      updateMutation.mutate({ [key]: value })
      toast.success(`${field} ${t.saved}`)
    }
  }

  useEffect(() => {
    const val = usernameInput.trim().toLowerCase()
    if (!val || val === (user?.username || '')) { dispatchUsername({ status: 'idle' }); return }
    dispatchUsername({ status: 'checking' })
    const timer = setTimeout(async () => {
      const res = await api.checkUsername(val).catch(() => null)
      if (!res) return
      const next: UsernameStatus = res.error ? 'invalid' : (res.available ? 'available' : 'taken')
      dispatchUsername({ status: next })
    }, 500)
    return () => clearTimeout(timer)
  }, [usernameInput, user?.username])

  const handleUsernameSave = () => {
    const val = usernameInput.trim().toLowerCase()
    if (!val || val === (user?.username || '') || usernameStatus !== 'available') return
    updateMutation.mutate(
      { username: val },
      {
        onSuccess: (updated) => { setUser(updated); dispatchUsername({ status: 'idle' }); toast.success(`@${val} ${t.saved}`) },
        onError: (e: Error) => toast.error(e.message),
      }
    )
  }

  const onDrop = useCallback((acceptedFiles: File[]) => {
    if (acceptedFiles.length > 0) {
      resumeMutation.mutate(acceptedFiles[0])
    }
  }, [])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
    },
    maxFiles: 1,
    multiple: false,
  } as any)

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      avatarMutation.mutate(file)
    }
  }

  const initials = user?.name
    ? user.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
    : '??'

  if (showOnboarding) {
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-3xl font-bold tracking-tight">{t.onboardingTitle}</h1>
          <Button variant="outline" onClick={() => setShowOnboarding(false)}>
            Назад к профилю
          </Button>
        </div>
        <Onboarding isRetake onComplete={() => setShowOnboarding(false)} />
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold tracking-tight">{t.title}</h1>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="md:col-span-1">
          <CardContent className="pt-6 flex flex-col items-center text-center">
            <div className="relative group mb-4">
              <Avatar className="w-32 h-32">
                {user?.avatar_url && <AvatarImage src={user.avatar_url} />}
                <AvatarFallback className="text-2xl">{initials}</AvatarFallback>
              </Avatar>
              <button
                onClick={() => avatarInputRef.current?.click()}
                className="absolute inset-0 rounded-full bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
              >
                <Camera className="w-6 h-6 text-white" />
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleAvatarChange}
              />
            </div>
            <h2 className="text-xl font-bold">{user?.name || ''}</h2>
            {user?.username && (
              <p className="text-sm font-medium text-violet-500 mb-1">@{user.username}</p>
            )}
            <p className="text-sm text-muted-foreground mb-4">{user?.job_title || ''}</p>
            {user?.onboarding && (
              <div className="w-full space-y-2">
                {user.onboarding.desired_direction && (
                  <Badge variant="secondary" className="text-xs">
                    {ONBOARDING_LABELS[user.onboarding.desired_direction] || user.onboarding.desired_direction}
                  </Badge>
                )}
                {user.onboarding.experience_level && (
                  <Badge variant="outline" className="text-xs ml-1">
                    {ONBOARDING_LABELS[user.onboarding.experience_level] || user.onboarding.experience_level}
                  </Badge>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle>{t.personalInfo}</CardTitle>
            <CardDescription>{t.personalInfoDesc}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Username field — full width */}
            <div className="space-y-2">
              <Label htmlFor="username">{t.username}</Label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <AtSign className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="username"
                    value={usernameInput}
                    onChange={(e) => dispatchUsername({ input: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })}
                    placeholder={t.usernamePlaceholder}
                    className="pl-9 pr-8"
                    maxLength={30}
                  />
                  <div className="absolute right-2.5 top-2.5">
                    {usernameStatus === 'checking' && <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />}
                    {usernameStatus === 'available' && <CheckCircle className="w-4 h-4 text-green-500" />}
                    {usernameStatus === 'taken' && <XCircle className="w-4 h-4 text-red-500" />}
                    {usernameStatus === 'invalid' && <XCircle className="w-4 h-4 text-orange-500" />}
                  </div>
                </div>
                <Button
                  size="sm"
                  disabled={usernameStatus !== 'available' || updateMutation.isPending}
                  onClick={handleUsernameSave}
                >
                  {updateMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : t.usernameSave}
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground">
                {usernameStatus === 'available' && <span className="text-green-600">{t.usernameAvailable}</span>}
                {usernameStatus === 'taken' && <span className="text-red-500">{t.usernameTaken}</span>}
                {usernameStatus === 'invalid' && <span className="text-orange-500">{t.usernameInvalid}</span>}
                {(usernameStatus === 'idle' || usernameStatus === 'checking') && t.usernameHint}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="name">{t.fullName}</Label>
                <div className="relative">
                  <User className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="name"
                    defaultValue={user?.name || ''}
                    onBlur={(e) => handleBlur(t.fullName, 'name', e.target.value)}
                    className="pl-9 bg-transparent border-transparent hover:border-input focus:border-input transition-all"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">{t.email}</Label>
                <div className="relative">
                  <Mail className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="email"
                    defaultValue={user?.email || ''}
                    disabled
                    className="pl-9 bg-transparent border-transparent"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="location">{t.location}</Label>
                <div className="relative">
                  <MapPin className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="location"
                    defaultValue={user?.location || ''}
                    onBlur={(e) => handleBlur(t.location, 'location', e.target.value)}
                    className="pl-9 bg-transparent border-transparent hover:border-input focus:border-input transition-all"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="job">{t.job}</Label>
                <div className="relative">
                  <Briefcase className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="job"
                    defaultValue={user?.job_title || ''}
                    onBlur={(e) => handleBlur(t.job, 'job_title', e.target.value)}
                    className="pl-9 bg-transparent border-transparent hover:border-input focus:border-input transition-all"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-4 border-t">
              <Label>{t.social}</Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="relative">
                  <Github className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    defaultValue={user?.github || ''}
                    onBlur={(e) => handleBlur('GitHub', 'github', e.target.value)}
                    className="pl-9 bg-transparent border-transparent hover:border-input focus:border-input transition-all"
                    placeholder="github.com/username"
                  />
                </div>
                <div className="relative">
                  <Linkedin className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    defaultValue={user?.linkedin || ''}
                    onBlur={(e) => handleBlur('LinkedIn', 'linkedin', e.target.value)}
                    className="pl-9 bg-transparent border-transparent hover:border-input focus:border-input transition-all"
                    placeholder="linkedin.com/in/username"
                  />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <RotateCcw className="w-5 h-5" />
                {t.onboardingTitle}
              </CardTitle>
              <CardDescription>{t.onboardingDesc}</CardDescription>
            </div>
            <Button variant="outline" onClick={() => setShowOnboarding(true)}>
              {t.retakeOnboarding}
            </Button>
          </div>
        </CardHeader>
        {user?.onboarding && (
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {user.onboarding.goals?.map(g => (
                <Badge key={g} variant="secondary">{ONBOARDING_LABELS[g] || g}</Badge>
              ))}
              {user.onboarding.pain_points?.map(p => (
                <Badge key={p} variant="outline">{ONBOARDING_LABELS[p] || p}</Badge>
              ))}
            </div>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="w-5 h-5" />
            {t.resume}
          </CardTitle>
          <CardDescription>{t.resumeDesc}</CardDescription>
        </CardHeader>
        <CardContent>
          {user?.resume_filename && (
            <div className="flex items-center gap-3 mb-4 p-3 bg-green-500/10 border border-green-500/20 rounded-lg">
              <CheckCircle2 className="w-5 h-5 text-green-500" />
              <div>
                <p className="text-sm font-medium">{t.currentResume}</p>
                <p className="text-xs text-muted-foreground">{user.resume_filename}</p>
              </div>
            </div>
          )}
          <div
            {...getRootProps()}
            className={cn(
              "border-2 border-dashed rounded-xl p-8 transition-all cursor-pointer flex flex-col items-center justify-center text-center",
              isDragActive
                ? "border-primary bg-primary/5"
                : "border-muted-foreground/25 hover:border-primary/50 hover:bg-accent/50",
              resumeMutation.isPending && "opacity-50 pointer-events-none"
            )}
          >
            <input {...getInputProps()} />
            <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center mb-4">
              <Upload className="w-6 h-6 text-primary" />
            </div>
            <p className="text-sm font-medium">
              {resumeMutation.isPending ? t.resumeLoading : t.uploadResume}
            </p>
            <p className="text-xs text-muted-foreground mt-1">{t.resumeFormats}</p>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
