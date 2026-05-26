import { useState, useRef } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { Card, CardContent } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Lock, CheckCircle, ArrowLeft } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/src/lib/api'
import { useAppStore } from '@/src/lib/store'

export default function ResetPassword() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { theme } = useAppStore()
  // Consume token from URL immediately to prevent leaking via referrer/history
  const tokenRef = useRef(searchParams.get('token') || '')
  if (searchParams.has('token')) {
    window.history.replaceState({}, '', window.location.pathname)
  }
  const token = tokenRef.current

  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password.length < 8) {
      toast.error('Пароль должен быть не менее 8 символов')
      return
    }
    if (password !== confirm) {
      toast.error('Пароли не совпадают')
      return
    }
    setLoading(true)
    try {
      await api.resetPassword(token, password)
      setDone(true)
    } catch (err: any) {
      toast.error(err.message || 'Ошибка сброса пароля')
    } finally {
      setLoading(false)
    }
  }

  if (done) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="w-full max-w-sm space-y-6">
          <div className="text-center space-y-3">
            <div className="flex justify-center">
              <div className="p-3 bg-green-500/10 rounded-full">
                <CheckCircle className="size-8 text-green-500" />
              </div>
            </div>
            <h1 className="text-xl font-semibold">Пароль изменён</h1>
            <p className="text-sm text-muted-foreground">
              Теперь вы можете войти с новым паролем
            </p>
          </div>
          <Button className="w-full" onClick={() => navigate('/login')}>
            Войти
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <img
              src={theme === 'dark' ? '/logo-white.svg' : '/logo-black.svg'}
              alt="Траектория"
              className="h-12"
            />
          </div>
          <p className="text-sm text-muted-foreground">
            Введите новый пароль для вашего аккаунта
          </p>
        </div>

        <Card>
          <CardContent className="pt-6">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="relative">
                <Lock className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                <Input
                  type="password"
                  placeholder="Новый пароль"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-9"
                  required
                  minLength={6}
                />
              </div>
              <div className="relative">
                <Lock className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                <Input
                  type="password"
                  placeholder="Повторите пароль"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className="pl-9"
                  required
                  minLength={6}
                />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? 'Сохранение...' : 'Сохранить пароль'}
              </Button>
            </form>
            <div className="mt-4 text-center">
              <button type="button"
                onClick={() => navigate('/login')}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1 mx-auto"
              >
                <ArrowLeft className="size-3" /> Вернуться ко входу
              </button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
