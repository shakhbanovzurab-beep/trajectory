import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAppStore } from '@/src/lib/store'
import { api, pushApi } from '@/src/lib/api'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/src/components/ui/card'
import { Label } from '@/src/components/ui/label'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/src/components/ui/select'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from '@/src/components/ui/dialog'
import { Bell, Moon, Sun, Shield, Laptop, Lock, Trash2, Eye, EyeOff } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/src/lib/utils'

function _urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

// Любой шаг подписки на iOS PWA может зависнуть молча (serviceWorker.ready,
// pushManager.subscribe). Оборачиваем каждый в таймаут, чтобы зависание
// превратилось в видимый toast с названием шага вместо мёртвого тоггла.
function _withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => {
      setTimeout(() => reject(new Error(label)), ms)
    }),
  ])
}

const _subscribePush = async () => {
  const [reg, { public_key }] = await Promise.all([
    _withTimeout(navigator.serviceWorker.ready, 10000, 'Service worker не активировался'),
    _withTimeout(pushApi.getVapidPublicKey(), 10000, 'Не удалось получить VAPID-ключ'),
  ])
  const sub = await _withTimeout(
    reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: _urlBase64ToUint8Array(public_key),
    }),
    15000, 'Подписка pushManager не завершилась',
  )
  await _withTimeout(pushApi.subscribe(sub.toJSON()), 10000, 'Сервер не принял подписку')
}

const _unsubscribePush = async () => {
  if (!('serviceWorker' in navigator)) return
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription()
  if (!sub) return
  await pushApi.unsubscribe(sub.toJSON())
  await sub.unsubscribe()
}

function _pushSupported(): boolean {
  return 'Notification' in window
    && 'serviceWorker' in navigator
    && 'PushManager' in window
}

function _isIosNonStandalone(): boolean {
  const ua = navigator.userAgent
  const isIos = /iphone|ipad|ipod/i.test(ua)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const standalone = window.matchMedia('(display-mode: standalone)').matches
    || (navigator as any).standalone === true
  return isIos && !standalone
}

// Истинный текущий статус подписки — для синхронизации тоггла при загрузке.
async function _isPushSubscribed(): Promise<boolean> {
  if (!_pushSupported() || Notification.permission !== 'granted') return false
  const reg = await navigator.serviceWorker.ready
  return (await reg.pushManager.getSubscription()) !== null
}

function CustomSwitch({ checked, onCheckedChange }: { checked: boolean, onCheckedChange: (val: boolean) => void }) {
  return (
    <button type="button"
      role="switch"
      aria-label="Переключатель"
      aria-checked={checked}
      onClick={() => onCheckedChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ${checked ? 'bg-primary' : 'bg-input'}`}
    >
      <span
        className={`pointer-events-none block size-5 rounded-full bg-background shadow-lg ring-0 transition-transform ${checked ? 'translate-x-5' : 'translate-x-0'}`}
      />
    </button>
  )
}

export default function Settings() {
  const { theme, setTheme, language, setLanguage, logout, user } = useAppStore()
  const navigate = useNavigate()

  const [st, setSt] = useState({
    emailNotif: true, browserNotif: false,
    passwordDialogOpen: false, currentPassword: '', newPassword: '',
    showCurrentPassword: false, showNewPassword: false, passwordLoading: false,
    deleteDialogOpen: false, deletePassword: '', deleteLoading: false,
  })
  const { emailNotif, browserNotif, passwordDialogOpen, currentPassword, newPassword, showCurrentPassword, showNewPassword, passwordLoading, deleteDialogOpen, deletePassword, deleteLoading } = st
  const setEmailNotif = (v: boolean) => setSt(s => ({ ...s, emailNotif: v }))
  const setBrowserNotif = (v: boolean) => setSt(s => ({ ...s, browserNotif: v }))
  const setPasswordDialogOpen = (v: boolean) => setSt(s => ({ ...s, passwordDialogOpen: v }))
  const setCurrentPassword = (v: string) => setSt(s => ({ ...s, currentPassword: v }))
  const setNewPassword = (v: string) => setSt(s => ({ ...s, newPassword: v }))
  const setShowCurrentPassword = (v: boolean) => setSt(s => ({ ...s, showCurrentPassword: v }))
  const setShowNewPassword = (v: boolean) => setSt(s => ({ ...s, showNewPassword: v }))
  const setPasswordLoading = (v: boolean) => setSt(s => ({ ...s, passwordLoading: v }))
  const setDeleteDialogOpen = (v: boolean) => setSt(s => ({ ...s, deleteDialogOpen: v }))
  const setDeletePassword = (v: string) => setSt(s => ({ ...s, deletePassword: v }))
  const setDeleteLoading = (v: boolean) => setSt(s => ({ ...s, deleteLoading: v }))

  const t = {
    ru: {
      title: 'Настройки',
      description: 'Управление вашим аккаунтом и предпочтениями интерфейса',
      appearance: 'Внешний вид',
      appearanceDesc: 'Настройте тему и язык приложения',
      darkTheme: 'Темная тема',
      darkThemeDesc: 'Переключение между светлой и темной темой',
      language: 'Язык интерфейса',
      languageDesc: 'Выберите основной язык приложения',
      selectLanguage: 'Выберите язык',
      notifications: 'Уведомления',
      notificationsDesc: 'Выберите, какие уведомления вы хотите получать',
      emailNotif: 'Email уведомления о новых вакансиях',
      emailNotifDesc: 'Получайте уведомления о новых вакансиях по вашему направлению',
      settingUpdated: 'Настройка обновлена',
      browserNotif: 'Браузерные уведомления',
      browserNotifDesc: 'Push-уведомления в браузере',
      security: 'Безопасность',
      securityDesc: 'Управление паролем и безопасностью аккаунта',
      changePassword: 'Сменить пароль',
      changePasswordDesc: 'Обновите пароль для повышения безопасности',
      currentPassword: 'Текущий пароль',
      newPassword: 'Новый пароль',
      save: 'Сохранить',
      cancel: 'Отмена',
      deleteAccount: 'Удалить аккаунт',
      deleteAccountDesc: 'Необратимое удаление вашего аккаунта и всех данных',
      deleteConfirmTitle: 'Удалить аккаунт?',
      deleteConfirmDesc: 'Это действие необратимо. Все ваши данные, включая резюме, онбординг и историю чатов, будут удалены навсегда.',
      enterPassword: 'Введите пароль для подтверждения',
      delete: 'Удалить навсегда',
      passwordChanged: 'Пароль изменён',
      accountDeleted: 'Аккаунт удалён',
      browserNotifEnabled: 'Браузерные уведомления включены',
      browserNotifBlocked: 'Разрешите уведомления в настройках браузера',
      browserNotifUnsupported: 'Ваш браузер не поддерживает push-уведомления',
      browserNotifIosHint: 'На iPhone откройте приложение с экрана «Домой» (PWA) и разрешите уведомления',
      minChars: 'Минимум 8 символов',
      error: 'Ошибка',
    },
    en: {
      title: 'Settings',
      description: 'Manage your account and interface preferences',
      appearance: 'Appearance',
      appearanceDesc: 'Configure application theme and language',
      darkTheme: 'Dark Mode',
      darkThemeDesc: 'Switch between light and dark themes',
      language: 'Interface Language',
      languageDesc: 'Choose the primary language of the application',
      selectLanguage: 'Select language',
      notifications: 'Notifications',
      notificationsDesc: 'Choose which notifications you want to receive',
      emailNotif: 'Email notifications about new vacancies',
      emailNotifDesc: 'Receive notifications about new vacancies in your direction',
      settingUpdated: 'Setting updated',
      browserNotif: 'Browser notifications',
      browserNotifDesc: 'Push notifications in browser',
      security: 'Security',
      securityDesc: 'Manage password and account security',
      changePassword: 'Change Password',
      changePasswordDesc: 'Update your password for better security',
      currentPassword: 'Current password',
      newPassword: 'New password',
      save: 'Save',
      cancel: 'Cancel',
      deleteAccount: 'Delete Account',
      deleteAccountDesc: 'Permanently delete your account and all data',
      deleteConfirmTitle: 'Delete account?',
      deleteConfirmDesc: 'This action is irreversible. All your data including resume, onboarding, and chat history will be permanently deleted.',
      enterPassword: 'Enter password to confirm',
      delete: 'Delete permanently',
      passwordChanged: 'Password changed',
      accountDeleted: 'Account deleted',
      browserNotifEnabled: 'Browser notifications enabled',
      browserNotifBlocked: 'Allow notifications in browser settings',
      browserNotifUnsupported: "Your browser doesn't support push notifications",
      browserNotifIosHint: 'On iPhone, open the app from the Home Screen (PWA) and allow notifications',
      minChars: 'Minimum 8 characters',
      error: 'Error',
    }
  }[language]

  useEffect(() => {
    _isPushSubscribed().then(setBrowserNotif).catch(() => {})
  }, [])

  const handleChangePassword = async () => {
    if (newPassword.length < 8) {
      toast.error(t.minChars)
      return
    }
    setPasswordLoading(true)
    try {
      await api.changePassword(currentPassword, newPassword)
      toast.success(t.passwordChanged)
      setPasswordDialogOpen(false)
      setCurrentPassword('')
      setNewPassword('')
    } catch (err: any) {
      toast.error(err.message || t.error)
    } finally {
      setPasswordLoading(false)
    }
  }

  const handleDeleteAccount = async () => {
    setDeleteLoading(true)
    try {
      await api.deleteAccount(deletePassword)
      toast.success(t.accountDeleted)
      logout()
      navigate('/login')
    } catch (err: any) {
      toast.error(err.message || t.error)
    } finally {
      setDeleteLoading(false)
    }
  }

  const _enablePush = async () => {
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') {
      toast.error(t.browserNotifBlocked)
      return
    }
    await _subscribePush()
    setBrowserNotif(true)
    toast.success(t.browserNotifEnabled)
  }

  const handleBrowserNotif = async (enable: boolean) => {
    if (!enable) {
      try { await _unsubscribePush() } catch { /* всё равно гасим тоггл */ }
      setBrowserNotif(false)
      return
    }
    if (!_pushSupported()) {
      toast.error(_isIosNonStandalone() ? t.browserNotifIosHint : t.browserNotifUnsupported)
      return
    }
    try {
      await _enablePush()
    } catch (err: any) {
      toast.error(err?.message || t.error)
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{t.title}</h1>
        <p className="text-muted-foreground">{t.description}</p>
      </div>

      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Laptop className="size-5" />
              {t.appearance}
            </CardTitle>
            <CardDescription>{t.appearanceDesc}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label>{t.darkTheme}</Label>
                <p className="text-sm text-muted-foreground">{t.darkThemeDesc}</p>
              </div>
              <div className="flex items-center gap-2">
                <Sun className="size-4 text-muted-foreground" />
                <CustomSwitch
                  checked={theme === 'dark'}
                  onCheckedChange={(checked) => setTheme(checked ? 'dark' : 'light')}
                />
                <Moon className="size-4 text-muted-foreground" />
              </div>
            </div>

            <div className="flex items-center justify-between pt-4 border-t">
              <div className="space-y-0.5">
                <Label>{t.language}</Label>
                <p className="text-sm text-muted-foreground">{t.languageDesc}</p>
              </div>
              <Select value={language} onValueChange={(val: 'ru' | 'en') => setLanguage(val)}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder={t.selectLanguage} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ru">Русский</SelectItem>
                  <SelectItem value="en">English</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bell className="size-5" />
              {t.notifications}
            </CardTitle>
            <CardDescription>{t.notificationsDesc}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label>{t.emailNotif}</Label>
                <p className="text-xs text-muted-foreground">{t.emailNotifDesc}</p>
              </div>
              <CustomSwitch
                checked={emailNotif}
                onCheckedChange={(v) => { setEmailNotif(v); toast.success(t.settingUpdated) }}
              />
            </div>
            <div className="flex items-center justify-between pt-4 border-t">
              <div className="space-y-0.5">
                <Label>{t.browserNotif}</Label>
                <p className="text-xs text-muted-foreground">{t.browserNotifDesc}</p>
              </div>
              <CustomSwitch
                checked={browserNotif}
                onCheckedChange={handleBrowserNotif}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="size-5" />
              {t.security}
            </CardTitle>
            <CardDescription>{t.securityDesc}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {!user?.oauth_provider && (
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>{t.changePassword}</Label>
                  <p className="text-sm text-muted-foreground">{t.changePasswordDesc}</p>
                </div>
                <Dialog open={passwordDialogOpen} onOpenChange={setPasswordDialogOpen}>
                  <DialogTrigger asChild>
                    <Button variant="outline" size="sm">
                      <Lock className="size-4 mr-2" />
                      {t.changePassword}
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>{t.changePassword}</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                      <div className="space-y-2">
                        <Label>{t.currentPassword}</Label>
                        <div className="relative">
                          <Input
                            type={showCurrentPassword ? 'text' : 'password'}
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                          />
                          <button
                            type="button"
                            onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                            className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
                          >
                            {showCurrentPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                          </button>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label>{t.newPassword}</Label>
                        <div className="relative">
                          <Input
                            type={showNewPassword ? 'text' : 'password'}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            minLength={6}
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewPassword(!showNewPassword)}
                            className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
                          >
                            {showNewPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                          </button>
                        </div>
                      </div>
                    </div>
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setPasswordDialogOpen(false)}>{t.cancel}</Button>
                      <Button onClick={handleChangePassword} disabled={passwordLoading || !currentPassword || !newPassword}>
                        {passwordLoading ? '...' : t.save}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </div>
            )}

            <div className={cn("flex items-center justify-between", !user?.oauth_provider && "pt-4 border-t")}>
              <div className="space-y-0.5">
                <Label className="text-destructive">{t.deleteAccount}</Label>
                <p className="text-sm text-muted-foreground">{t.deleteAccountDesc}</p>
              </div>
              <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
                <DialogTrigger asChild>
                  <Button variant="destructive" size="sm">
                    <Trash2 className="size-4 mr-2" />
                    {t.deleteAccount}
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>{t.deleteConfirmTitle}</DialogTitle>
                    <DialogDescription>{t.deleteConfirmDesc}</DialogDescription>
                  </DialogHeader>
                  {user?.oauth_provider ? null : (
                    <div className="py-4">
                      <Label>{t.enterPassword}</Label>
                      <Input
                        type="password"
                        value={deletePassword}
                        onChange={(e) => setDeletePassword(e.target.value)}
                        className="mt-2"
                      />
                    </div>
                  )}
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>{t.cancel}</Button>
                    <Button variant="destructive" onClick={handleDeleteAccount} disabled={deleteLoading || (!user?.oauth_provider && !deletePassword)}>
                      {deleteLoading ? '...' : t.delete}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
