import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminApi } from '@/src/lib/adminApi'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { Badge } from '@/src/components/ui/badge'
import { Skeleton } from '@/src/components/ui/skeleton'
import { Play, RefreshCw, Clock, CheckCircle, XCircle, AlertTriangle } from 'lucide-react'
import { useAppStore } from '@/src/lib/store'
import { toast } from 'sonner'
import { formatDistanceToNow } from 'date-fns'
import { ru } from 'date-fns/locale'

const STATUS_CONFIG: Record<string, { icon: typeof CheckCircle; color: string; bg: string; label: string }> = {
  idle: { icon: Clock, color: 'text-gray-500', bg: 'bg-gray-100 dark:bg-gray-800', label: 'Ожидание' },
  running: { icon: RefreshCw, color: 'text-yellow-500', bg: 'bg-yellow-50 dark:bg-yellow-900/20', label: 'Запущен' },
  completed: { icon: CheckCircle, color: 'text-green-500', bg: 'bg-green-50 dark:bg-green-900/20', label: 'Завершён' },
  failed: { icon: XCircle, color: 'text-red-500', bg: 'bg-red-50 dark:bg-red-900/20', label: 'Ошибка' },
}

export default function AdminParser() {
  const { language } = useAppStore()
  const qc = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: ['admin-parser-status'],
    queryFn: () => adminApi.getParserStatus(),
    refetchInterval: 5_000,
  })

  const runMutation = useMutation({
    mutationFn: () => adminApi.triggerParser(),
    onSuccess: (result) => {
      if (result.status === 'already_running') {
        toast.info(language === 'ru' ? 'Парсер уже запущен' : 'Parser already running')
      } else {
        toast.success(language === 'ru' ? 'Парсер запущен' : 'Parser started')
      }
      qc.invalidateQueries({ queryKey: ['admin-parser-status'] })
    },
    onError: (err: Error) => toast.error(err.message),
  })

  if (isLoading || !data) {
    return (
      <div className="space-y-6 h-full overflow-y-auto">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-[300px]" />
      </div>
    )
  }

  const cfg = STATUS_CONFIG[data.status] || STATUS_CONFIG.idle
  const StatusIcon = cfg.icon
  const isRunning = data.status === 'running'

  return (
    <div className="space-y-6 h-full overflow-y-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Парсер</h1>
          <p className="text-muted-foreground">Управление сбором вакансий с hh.ru</p>
        </div>
        <Button
          onClick={() => runMutation.mutate()}
          disabled={isRunning || runMutation.isPending}
        >
          {isRunning ? (
            <><RefreshCw className="w-4 h-4 mr-2 animate-spin" />Выполняется...</>
          ) : (
            <><Play className="w-4 h-4 mr-2" />Запустить парсер</>
          )}
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Текущий статус</CardTitle>
          </CardHeader>
          <CardContent>
            <div className={`flex items-center gap-3 p-4 rounded-lg ${cfg.bg}`}>
              <StatusIcon className={`w-8 h-8 ${cfg.color} ${isRunning ? 'animate-spin' : ''}`} />
              <div>
                <p className={`text-lg font-bold ${cfg.color}`}>{cfg.label}</p>
                <p className="text-sm text-muted-foreground">
                  {data.last_run
                    ? `Последний запуск: ${formatDistanceToNow(new Date(data.last_run), { addSuffix: true, locale: ru })}`
                    : 'Ещё не запускался'
                  }
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Статистика последнего запуска</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 gap-4">
              <div className="text-center p-4 rounded-lg bg-muted/50">
                <p className="text-2xl font-bold text-blue-500">{data.vacancies_found}</p>
                <p className="text-xs text-muted-foreground mt-1">Найдено</p>
              </div>
              <div className="text-center p-4 rounded-lg bg-muted/50">
                <p className="text-2xl font-bold text-green-500">{data.vacancies_saved}</p>
                <p className="text-xs text-muted-foreground mt-1">Сохранено</p>
              </div>
              <div className="text-center p-4 rounded-lg bg-muted/50">
                <p className={`text-2xl font-bold ${data.errors > 0 ? 'text-red-500' : 'text-gray-400'}`}>{data.errors}</p>
                <p className="text-xs text-muted-foreground mt-1">Ошибки</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {data.last_run && (
        <Card>
          <CardHeader>
            <CardTitle>Информация</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between py-2 border-b">
                <span className="text-muted-foreground">Последний запуск</span>
                <span>{new Date(data.last_run).toLocaleString('ru')}</span>
              </div>
              <div className="flex justify-between py-2 border-b">
                <span className="text-muted-foreground">Статус</span>
                <Badge variant={data.status === 'completed' ? 'default' : data.status === 'failed' ? 'destructive' : 'secondary'}>
                  {cfg.label}
                </Badge>
              </div>
              <div className="flex justify-between py-2 border-b">
                <span className="text-muted-foreground">Успешность сохранения</span>
                <span>
                  {data.vacancies_found > 0
                    ? `${Math.round((data.vacancies_saved / data.vacancies_found) * 100)}%`
                    : '—'
                  }
                </span>
              </div>
              {data.errors > 0 && (
                <div className="flex items-center gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-600">
                  <AlertTriangle className="w-4 h-4" />
                  <span className="text-sm">{data.errors} ошибок при последнем запуске</span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
