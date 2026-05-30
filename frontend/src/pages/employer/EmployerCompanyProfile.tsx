import React, { useEffect, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Label } from '@/src/components/ui/label'
import { Save, Upload, Building2, Globe, MapPin, Users, Briefcase, Pencil, Check, X, Camera } from 'lucide-react'
import { employerApi, CompanyProfile } from '@/src/lib/employerApi'
import { useAppStore } from '@/src/lib/store'

interface FormFields {
  companyName: string
  description: string
  website: string
  industry: string
  employeeCount: string
  city: string
}

const EMPTY_FORM: FormFields = { companyName: '', description: '', website: '', industry: '', employeeCount: '', city: '' }

function profileToForm(p: CompanyProfile): FormFields {
  return {
    companyName: p.company_name,
    description: p.description || '',
    website: p.website || '',
    industry: p.industry || '',
    employeeCount: p.employee_count || '',
    city: p.city || '',
  }
}

export default function EmployerCompanyProfile() {
  const { language } = useAppStore()

  const t = {
    ru: {
      pageTitle: 'Профиль компании',
      edit: 'Редактировать',
      logoTitle: 'Логотип',
      logoAlt: 'Логотип',
      uploadLogo: 'Загрузить логотип',
      createFirst: 'Сначала создайте профиль',
      infoTitle: 'Информация',
      employees: 'сотрудников',
      noExtraInfo: 'Дополнительная информация не заполнена',
      labelCompanyName: 'Название компании *',
      placeholderCompanyName: 'ООО Компания',
      labelDescription: 'Описание',
      placeholderDescription: 'Расскажите о компании...',
      labelWebsite: 'Веб-сайт',
      placeholderIndustry: 'IT, Финтех...',
      labelIndustry: 'Отрасль',
      labelEmployeeCount: 'Количество сотрудников',
      labelCity: 'Город',
      placeholderCity: 'Москва',
      cancel: 'Отмена',
      saving: 'Сохранение...',
      createProfile: 'Создать профиль',
      save: 'Сохранить',
      profileSaved: 'Профиль сохранён',
    },
    en: {
      pageTitle: 'Company Profile',
      edit: 'Edit',
      logoTitle: 'Logo',
      logoAlt: 'Logo',
      uploadLogo: 'Upload Logo',
      createFirst: 'Create a profile first',
      infoTitle: 'Information',
      employees: 'employees',
      noExtraInfo: 'No additional information provided',
      labelCompanyName: 'Company Name *',
      placeholderCompanyName: 'My Company LLC',
      labelDescription: 'Description',
      placeholderDescription: 'Tell us about the company...',
      labelWebsite: 'Website',
      placeholderIndustry: 'IT, Fintech...',
      labelIndustry: 'Industry',
      labelEmployeeCount: 'Number of Employees',
      labelCity: 'City',
      placeholderCity: 'Moscow',
      cancel: 'Cancel',
      saving: 'Saving...',
      createProfile: 'Create Profile',
      save: 'Save',
      profileSaved: 'Profile saved',
    },
  }[language]

  const [st, setSt] = useState({
    profile: null as CompanyProfile | null,
    loading: true, saving: false, saved: false, isNew: false, editing: false,
    pendingLogo: null as File | null, logoPreview: '' as string,
    ...EMPTY_FORM,
  })
  const { profile, loading, saving, saved, isNew, editing, companyName, description, website, industry, employeeCount, city, pendingLogo, logoPreview } = st

  const updateForm = (field: keyof FormFields, value: string) => setSt(s => ({ ...s, [field]: value }))

  // react-doctor-disable-next-line react-doctor/no-cascading-set-state
  useEffect(() => {
    employerApi.getCompanyProfile()
      .then((data) => {
        if (data) {
          setSt(s => ({ ...s, profile: data, ...profileToForm(data), loading: false }))
        } else {
          setSt(s => ({ ...s, loading: false, isNew: true, editing: true }))
        }
      })
      .catch(() => setSt(s => ({ ...s, loading: false, isNew: true, editing: true })))
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyName) return

    setSt(s => ({ ...s, saving: true }))
    const data = {
      company_name: companyName,
      description: description || null,
      website: website || null,
      industry: industry || null,
      employee_count: employeeCount || null,
      city: city || null,
    }

    try {
      if (isNew) {
        const created = await employerApi.createCompanyProfile(data)
        if (pendingLogo) {
          const logoResult = await employerApi.uploadCompanyLogo(pendingLogo)
          created.logo_url = logoResult.logo_url
        }
        setSt(s => ({ ...s, profile: created, isNew: false, editing: false, saving: false, saved: true, pendingLogo: null, logoPreview: '' }))
      } else {
        const updated = await employerApi.updateCompanyProfile(data)
        setSt(s => ({ ...s, profile: updated, editing: false, saving: false, saved: true }))
      }
      setTimeout(() => setSt(s => ({ ...s, saved: false })), 2000)
    } catch {
      setSt(s => ({ ...s, saving: false }))
    }
  }

  const handleCancel = () => {
    setSt(s => ({ ...s, ...(s.profile ? profileToForm(s.profile) : {}), editing: false }))
  }

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (isNew) {
      const preview = URL.createObjectURL(file)
      setSt(s => ({ ...s, pendingLogo: file, logoPreview: preview }))
      return
    }
    try {
      const result = await employerApi.uploadCompanyLogo(file)
      setSt(s => ({ ...s, profile: s.profile ? { ...s.profile, logo_url: result.logo_url } : s.profile }))
    } catch { /* ignore */ }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full size-8 border-b-2 border-primary" />
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t.pageTitle}</h1>
        {!editing && !isNew && (
          <Button variant="outline" size="sm" onClick={() => setSt(s => ({ ...s, editing: true }))}>
            <Pencil className="size-4 mr-2" />
            {t.edit}
          </Button>
        )}
      </div>

      {/* Logo */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium text-muted-foreground">{t.logoTitle}</CardTitle>
        </CardHeader>
        <CardContent className="flex items-center gap-6">
          <div className="relative group">
            {logoPreview ? (
              <img src={logoPreview} alt={t.logoAlt} className="size-20 rounded-lg object-contain bg-muted" />
            ) : profile?.logo_url ? (
              <img src={profile.logo_url} alt={t.logoAlt} className="size-20 rounded-lg object-contain bg-muted" />
            ) : (
              <div className="size-20 rounded-lg bg-muted flex items-center justify-center">
                <Building2 className="size-8 text-muted-foreground" />
              </div>
            )}
            <label className="absolute inset-0 rounded-lg bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer">
              <Camera className="size-5 text-white" />
              <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
            </label>
          </div>
          <div>
            <Label htmlFor="logo-upload" className="cursor-pointer">
              <Button variant="outline" size="sm" asChild>
                <span>
                  <Upload className="size-4 mr-2" />
                  {t.uploadLogo}
                </span>
              </Button>
            </Label>
            <input aria-label="Выбор файла" id="logo-upload" type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
            {isNew && pendingLogo && <p className="text-xs text-green-500 mt-1">{language === 'ru' ? 'Загрузится после создания профиля' : 'Will upload after profile creation'}</p>}
          </div>
        </CardContent>
      </Card>

      {/* View mode */}
      {!editing && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium text-muted-foreground">{t.infoTitle}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <h2 className="text-xl font-semibold">{companyName}</h2>
              {description && (
                <p className="text-sm text-muted-foreground mt-1.5">{description}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {website && (
                <div className="flex items-center gap-2 text-sm">
                  <Globe className="size-4 text-muted-foreground shrink-0" />
                  <a
                    href={website.startsWith('http') ? website : `https://${website}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary hover:underline truncate"
                  >
                    {website}
                  </a>
                </div>
              )}
              {industry && (
                <div className="flex items-center gap-2 text-sm">
                  <Briefcase className="size-4 text-muted-foreground shrink-0" />
                  <span>{industry}</span>
                </div>
              )}
              {Boolean(employeeCount) && (
                <div className="flex items-center gap-2 text-sm">
                  <Users className="size-4 text-muted-foreground shrink-0" />
                  <span>{employeeCount} {t.employees}</span>
                </div>
              )}
              {city && (
                <div className="flex items-center gap-2 text-sm">
                  <MapPin className="size-4 text-muted-foreground shrink-0" />
                  <span>{city}</span>
                </div>
              )}
            </div>

            {!website && !industry && !employeeCount && !city && (
              <p className="text-sm text-muted-foreground">{t.noExtraInfo}</p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Edit mode */}
      {editing && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium text-muted-foreground">{t.infoTitle}</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="companyName">{t.labelCompanyName}</Label>
                <Input id="companyName" value={companyName} onChange={(e) => updateForm('companyName', e.target.value)} placeholder={t.placeholderCompanyName} required />
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">{t.labelDescription}</Label>
                <textarea aria-label="https://company.ru"
                  id="description"
                  value={description}
                  onChange={(e) => updateForm('description', e.target.value)}
                  placeholder={t.placeholderDescription}
                  rows={4}
                  className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-y"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="website">{t.labelWebsite}</Label>
                  <Input id="website" value={website} onChange={(e) => updateForm('website', e.target.value)} placeholder="https://company.ru" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="industry">{t.labelIndustry}</Label>
                  <Input id="industry" value={industry} onChange={(e) => updateForm('industry', e.target.value)} placeholder={t.placeholderIndustry} />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="employeeCount">{t.labelEmployeeCount}</Label>
                  <Input id="employeeCount" value={employeeCount} onChange={(e) => updateForm('employeeCount', e.target.value)} placeholder="50-100" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="city">{t.labelCity}</Label>
                  <Input id="city" value={city} onChange={(e) => updateForm('city', e.target.value)} placeholder={t.placeholderCity} />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4">
                {!isNew && (
                  <Button type="button" variant="ghost" onClick={handleCancel}>
                    <X className="size-4 mr-2" />
                    {t.cancel}
                  </Button>
                )}
                <Button type="submit" disabled={saving || !companyName}>
                  <Save className="size-4 mr-2" />
                  {saving ? t.saving : isNew ? t.createProfile : t.save}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Success toast */}
      {saved && (
        <div className="fixed bottom-6 right-6 flex items-center gap-2 bg-green-500 text-white px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium z-50">
          <Check className="size-4" />
          {t.profileSaved}
        </div>
      )}
    </div>
  )
}
