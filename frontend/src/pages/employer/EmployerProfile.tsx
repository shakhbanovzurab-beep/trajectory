import { useState, useRef } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Label } from '@/src/components/ui/label'
import { Avatar, AvatarFallback, AvatarImage } from '@/src/components/ui/avatar'
import { Camera } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/src/lib/store'
import { api } from '@/src/lib/api'

export default function EmployerProfile() {
  const { language, user, setUser } = useAppStore()
  const avatarInputRef = useRef<HTMLInputElement>(null)

  const [name, setName] = useState(user?.name || '')
  const [jobTitle, setJobTitle] = useState(user?.job_title || '')
  const [saving, setSaving] = useState<string | null>(null)

  const t = {
    ru: {
      title: 'Профиль',
      subtitle: 'Контактное лицо компании',
      subtitleDesc: 'Данные сохраняются при выходе из поля',
      fullName: 'Имя и фамилия',
      email: 'Email',
      position: 'Должность',
      saved: 'сохранено',
      avatarUpdated: 'Фото обновлено',
      uploadFailed: 'Не удалось загрузить',
    },
    en: {
      title: 'Profile',
      subtitle: 'Company contact person',
      subtitleDesc: 'Changes are saved on blur',
      fullName: 'Full name',
      email: 'Email',
      position: 'Job title',
      saved: 'saved',
      avatarUpdated: 'Avatar updated',
      uploadFailed: 'Upload failed',
    },
  }[language]

  const initials = user?.name
    ? user.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
    : '??'

  const saveField = async (field: string, value: string) => {
    setSaving(field)
    try {
      const updated = await api.updateProfile({ [field]: value })
      setUser(updated)
      toast.success(`${t.saved}`)
    } catch { /* ignore */ }
    setSaving(null)
  }

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const updated = await api.uploadAvatar(file)
      setUser(updated)
      toast.success(t.avatarUpdated)
    } catch {
      toast.error(t.uploadFailed)
    }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{t.title}</h1>
        <p className="text-muted-foreground">{t.subtitle}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t.subtitle}</CardTitle>
          <CardDescription>{t.subtitleDesc}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Avatar */}
          <div className="flex items-center gap-6">
            <button type="button" className="relative group cursor-pointer rounded-full" onClick={() => avatarInputRef.current?.click()}>
              <Avatar className="size-20">
                {user?.avatar_url && <AvatarImage src={user.avatar_url} />}
                <AvatarFallback className="text-2xl">{initials}</AvatarFallback>
              </Avatar>
              <div className="absolute inset-0 rounded-full bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                <Camera className="size-5 text-white" />
              </div>
              <input aria-label="Выбор файла"
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleAvatarChange}
              />
            </button>
            <div className="text-sm text-muted-foreground">
              {language === 'ru' ? 'Нажмите на фото для изменения' : 'Click to change photo'}
            </div>
          </div>

          {/* Name */}
          <div className="space-y-2">
            <Label htmlFor="name">{t.fullName}</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => name !== user?.name && saveField('name', name)}
              disabled={saving === 'name'}
            />
          </div>

          {/* Email (readonly) */}
          <div className="space-y-2">
            <Label htmlFor="email">{t.email}</Label>
            <Input id="email" value={user?.email || ''} readOnly className="bg-muted cursor-not-allowed" />
          </div>

          {/* Job title */}
          <div className="space-y-2">
            <Label htmlFor="jobTitle">{t.position}</Label>
            <Input
              id="jobTitle"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              onBlur={() => jobTitle !== (user?.job_title || '') && saveField('job_title', jobTitle)}
              placeholder={language === 'ru' ? 'HR Manager, Руководитель...' : 'HR Manager, Team Lead...'}
              disabled={saving === 'job_title'}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
