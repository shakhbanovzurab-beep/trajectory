import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { adminApi, AdminUser } from '@/src/lib/adminApi'
import { Card, CardContent } from '@/src/components/ui/card'
import { Input } from '@/src/components/ui/input'
import { Button } from '@/src/components/ui/button'
import { Badge } from '@/src/components/ui/badge'
import { Skeleton } from '@/src/components/ui/skeleton'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/src/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/src/components/ui/dropdown-menu'
import { Search, MoreHorizontal, ShieldBan, ShieldCheck, Trash2, Eye, Building2, Crown, Loader2 } from 'lucide-react'
import { useAppStore } from '@/src/lib/store'
import { toast } from 'sonner'
import { formatDistanceToNow } from 'date-fns'
import { ru } from 'date-fns/locale'

export default function AdminUsers() {
  const { language } = useAppStore()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null)
  const [channelAdminTarget, setChannelAdminTarget] = useState<AdminUser | null>(null)
  const LIMIT = 20

  const { data, isLoading } = useQuery({
    queryKey: ['admin-users', search, page],
    queryFn: () => adminApi.getUsers({ page, limit: LIMIT, search }),
    placeholderData: (prev) => prev,
  })

  const blockMutation = useMutation({
    mutationFn: ({ id, blocked }: { id: string; blocked: boolean }) =>
      adminApi.updateUser(id, { is_blocked: blocked }),
    onSuccess: (_, vars) => {
      toast.success(vars.blocked
        ? (language === 'ru' ? 'Пользователь заблокирован' : 'User blocked')
        : (language === 'ru' ? 'Пользователь разблокирован' : 'User unblocked'))
      qc.invalidateQueries({ queryKey: ['admin-users'] })
    },
  })

  const employerMutation = useMutation({
    mutationFn: ({ id, isEmployer }: { id: string; isEmployer: boolean }) =>
      adminApi.updateUser(id, { is_employer: isEmployer }),
    onSuccess: (_, vars) => {
      toast.success(vars.isEmployer
        ? (language === 'ru' ? 'Пользователь назначен работодателем' : 'User assigned as employer')
        : (language === 'ru' ? 'Роль работодателя снята' : 'Employer role removed'))
      qc.invalidateQueries({ queryKey: ['admin-users'] })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminApi.deleteUser(id),
    onSuccess: () => {
      toast.success(language === 'ru' ? 'Пользователь удалён' : 'User deleted')
      setDeleteTarget(null)
      qc.invalidateQueries({ queryKey: ['admin-users'] })
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const { data: channelsData, isLoading: channelsLoading } = useQuery({
    queryKey: ['admin-channels-list'],
    queryFn: () => adminApi.getChannels(),
    enabled: !!channelAdminTarget,
  })

  const assignAdminMutation = useMutation({
    mutationFn: ({ channelId, userId }: { channelId: number; userId: string }) =>
      adminApi.assignChannelAdmin(channelId, userId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-channels-list'] })
      toast.success(language === 'ru' ? 'Пользователь назначен админом канала' : 'User assigned as channel admin')
      setChannelAdminTarget(null)
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const totalPages = data ? Math.ceil(data.total / LIMIT) : 0

  return (
    <div className="space-y-6 h-full overflow-y-auto">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Пользователи</h1>
        <p className="text-muted-foreground">Управление пользователями платформы</p>
      </div>

      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input
            placeholder="Поиск по имени, email..."
            className="pl-9"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1) }}
          />
        </div>
        {data && (
          <span className="text-sm text-muted-foreground">
            Всего: {data.total}
          </span>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6 space-y-3">
              {['s1', 's2', 's3', 's4', 's5'].map(k => <Skeleton key={k} className="h-12" />)}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="text-left p-3 font-medium">Имя</th>
                    <th className="text-left p-3 font-medium">Email</th>
                    <th className="text-left p-3 font-medium">Статус</th>
                    <th className="text-left p-3 font-medium">Регистрация</th>
                    <th className="text-right p-3 font-medium">Действия</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.data.map((user) => (
                    <tr key={user.id} className="border-b hover:bg-muted/30 transition-colors">
                      <td className="p-3">
                        <div>
                          <p className="font-medium">{user.name}</p>
                          {user.username && <p className="text-xs font-medium text-violet-500">@{user.username}</p>}
                          {user.job_title && <p className="text-xs text-muted-foreground">{user.job_title}</p>}
                        </div>
                      </td>
                      <td className="p-3 text-muted-foreground">{user.email}</td>
                      <td className="p-3">
                        <div className="flex gap-1.5">
                          {user.is_blocked && <Badge variant="destructive">Заблокирован</Badge>}
                          {!user.is_verified && <Badge variant="secondary">Не верифицирован</Badge>}
                          {user.is_verified && !user.is_blocked && <Badge className="bg-green-500/10 text-green-600 border-green-200">Активен</Badge>}
                          {user.is_employer && <Badge className="bg-blue-500/10 text-blue-600 border-blue-200">Работодатель</Badge>}
                        </div>
                      </td>
                      <td className="p-3 text-muted-foreground text-xs">
                        {user.created_at ? formatDistanceToNow(new Date(user.created_at), { addSuffix: true, locale: ru }) : '—'}
                      </td>
                      <td className="p-3 text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="size-8">
                              <MoreHorizontal className="size-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => navigate(`/admin/users/${user.id}`)}>
                              <Eye className="size-4 mr-2" />
                              Подробнее
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => blockMutation.mutate({ id: user.id, blocked: !user.is_blocked })}
                            >
                              {user.is_blocked ? (
                                <><ShieldCheck className="size-4 mr-2" />Разблокировать</>
                              ) : (
                                <><ShieldBan className="size-4 mr-2" />Заблокировать</>
                              )}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => setChannelAdminTarget(user)}
                            >
                              <Crown className="size-4 mr-2" />
                              Назначить админом канала
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => employerMutation.mutate({ id: user.id, isEmployer: !user.is_employer })}
                            >
                              <Building2 className="size-4 mr-2" />
                              {user.is_employer ? 'Снять роль работодателя' : 'Назначить работодателем'}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-destructive"
                              onClick={() => setDeleteTarget(user)}
                            >
                              <Trash2 className="size-4 mr-2" />
                              Удалить
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    </tr>
                  ))}
                  {data?.data.length === 0 && (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-muted-foreground">
                        Пользователи не найдены
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <Button variant="outline" size="sm" onClick={() => setPage(p => p - 1)} disabled={page === 1}>
            Назад
          </Button>
          <span className="text-sm text-muted-foreground">{page} / {totalPages}</span>
          <Button variant="outline" size="sm" onClick={() => setPage(p => p + 1)} disabled={page >= totalPages}>
            Далее
          </Button>
        </div>
      )}

      <Dialog open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Удалить пользователя?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Пользователь <strong>{deleteTarget?.name}</strong> ({deleteTarget?.email}) будет безвозвратно удалён.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>Отмена</Button>
            <Button variant="destructive" onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}>
              Удалить
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!channelAdminTarget} onOpenChange={() => setChannelAdminTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Назначить админом канала</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground mb-3">
            Выберите канал для <strong>{channelAdminTarget?.name}</strong>
          </p>
          {channelsLoading ? (
            <div className="flex justify-center py-6">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="space-y-1 max-h-64 overflow-y-auto">
              {channelsData?.map((ch) => (
                <Button
                  key={ch.id}
                  variant="ghost"
                  className="w-full justify-start"
                  disabled={assignAdminMutation.isPending}
                  onClick={() => channelAdminTarget && assignAdminMutation.mutate({
                    channelId: ch.id, userId: channelAdminTarget.id,
                  })}
                >
                  <Crown className="size-4 mr-2 text-amber-500" />
                  {ch.name}
                  <span className="ml-auto text-xs text-muted-foreground">#{ch.slug}</span>
                </Button>
              ))}
              {channelsData?.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-4">Каналы не найдены</p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
