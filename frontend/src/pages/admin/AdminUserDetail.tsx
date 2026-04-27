import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminApi } from '@/src/lib/adminApi'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { Badge } from '@/src/components/ui/badge'
import { Skeleton } from '@/src/components/ui/skeleton'
import { ArrowLeft, ShieldBan, ShieldCheck, Trash2, Mail, MapPin, Briefcase, FileText, Calendar } from 'lucide-react'
import { useAppStore } from '@/src/lib/store'
import { toast } from 'sonner'

export default function AdminUserDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { language } = useAppStore()

  const { data: user, isLoading } = useQuery({
    queryKey: ['admin-user', id],
    queryFn: () => adminApi.getUser(id!),
    enabled: !!id,
  })

  const blockMutation = useMutation({
    mutationFn: (blocked: boolean) => adminApi.updateUser(id!, { is_blocked: blocked }),
    onSuccess: (_, blocked) => {
      toast.success(blocked
        ? (language === 'ru' ? 'Заблокирован' : 'Blocked')
        : (language === 'ru' ? 'Разблокирован' : 'Unblocked'))
      qc.invalidateQueries({ queryKey: ['admin-user', id] })
      qc.invalidateQueries({ queryKey: ['admin-users'] })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => adminApi.deleteUser(id!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] })
      toast.success(language === 'ru' ? 'Удалён' : 'Deleted')
      navigate('/admin/users')
    },
    onError: (err: Error) => toast.error(err.message),
  })

  if (isLoading || !user) {
    return (
      <div className="space-y-6 h-full overflow-y-auto">
        <Skeleton className="h-10 w-48" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Skeleton className="h-[300px]" />
          <Skeleton className="h-[300px]" />
        </div>
      </div>
    )
  }

  const ob = user.onboarding as Record<string, unknown> | null

  return (
    <div className="space-y-6 h-full overflow-y-auto">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate('/admin/users')}>
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{user.name}</h1>
          <p className="text-muted-foreground">{user.email}</p>
        </div>
        <div className="ml-auto flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => blockMutation.mutate(!user.is_blocked)}
          >
            {user.is_blocked ? <><ShieldCheck className="w-4 h-4 mr-1" />Разблокировать</> : <><ShieldBan className="w-4 h-4 mr-1" />Заблокировать</>}
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => { if (confirm('Удалить пользователя безвозвратно?')) deleteMutation.mutate() }}
          >
            <Trash2 className="w-4 h-4 mr-1" />
            Удалить
          </Button>
        </div>
      </div>

      <div className="flex gap-2">
        {user.is_blocked && <Badge variant="destructive">Заблокирован</Badge>}
        {!user.is_verified && <Badge variant="secondary">Не верифицирован</Badge>}
        {user.is_verified && !user.is_blocked && <Badge className="bg-green-500/10 text-green-600">Активен</Badge>}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Профиль</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-muted-foreground" />
              <span>{user.email}</span>
            </div>
            {user.location && (
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-muted-foreground" />
                <span>{user.location}</span>
              </div>
            )}
            {user.job_title && (
              <div className="flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-muted-foreground" />
                <span>{user.job_title}</span>
              </div>
            )}
            {user.resume_filename && (
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-muted-foreground" />
                <span>{user.resume_filename}</span>
              </div>
            )}
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-muted-foreground" />
              <span>Регистрация: {user.created_at ? new Date(user.created_at).toLocaleDateString('ru') : '—'}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Онбординг</CardTitle>
          </CardHeader>
          <CardContent>
            {ob ? (
              <div className="space-y-2 text-sm">
                {Object.entries(ob).map(([key, val]) => (
                  <div key={key} className="flex justify-between">
                    <span className="text-muted-foreground">{key}</span>
                    <span className="font-medium text-right max-w-[60%] truncate">
                      {Array.isArray(val) ? (val as string[]).join(', ') : String(val)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Онбординг не пройден</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
