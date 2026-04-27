import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Check, X, ChevronDown, ChevronUp, ExternalLink } from 'lucide-react'
import { adminApi, AdminPendingVacancy } from '@/src/lib/adminApi'
import { Card, CardContent } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { Badge } from '@/src/components/ui/badge'
import { Skeleton } from '@/src/components/ui/skeleton'

const LIMIT = 20

function fmtSalary(v: AdminPendingVacancy): string {
  if (!v.salary_from && !v.salary_to) return '—'
  const parts: string[] = []
  if (v.salary_from) parts.push(`от ${v.salary_from.toLocaleString()}`)
  if (v.salary_to) parts.push(`до ${v.salary_to.toLocaleString()}`)
  return parts.join(' ') + ' ₽'
}

function PendingRow({
  v, expanded, onToggle, onModerate, busy,
}: {
  v: AdminPendingVacancy
  expanded: boolean
  onToggle: () => void
  onModerate: (action: 'approve' | 'reject') => void
  busy: boolean
}) {
  return (
    <div className="border-b last:border-b-0">
      <div className="flex items-start gap-3 p-4 hover:bg-muted/30 transition-colors">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-medium truncate">{v.title}</h3>
            <Badge variant="secondary">{v.direction}</Badge>
            {v.forward_from && (
              <Badge variant="outline" className="text-xs">via {v.forward_from}</Badge>
            )}
          </div>
          <div className="text-xs text-muted-foreground mt-1">
            {v.company || '—'} · {v.area || '—'} · {fmtSalary(v)}
          </div>
          {!!v.key_skills?.length && (
            <div className="flex flex-wrap gap-1 mt-2">
              {v.key_skills.slice(0, 8).map(s => (
                <Badge key={s} variant="outline" className="text-xs">{s}</Badge>
              ))}
            </div>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
            <a href={v.url} target="_blank" rel="noopener noreferrer" aria-label="Открыть пост">
              <ExternalLink className="w-4 h-4" />
            </a>
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onToggle} aria-label="Показать текст">
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-green-600 hover:text-green-700"
            disabled={busy}
            onClick={() => onModerate('approve')}
            aria-label="Одобрить"
          >
            <Check className="w-4 h-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-red-600 hover:text-red-700"
            disabled={busy}
            onClick={() => onModerate('reject')}
            aria-label="Отклонить"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>
      </div>
      {expanded && (
        <div className="px-4 pb-4">
          <pre className="whitespace-pre-wrap text-sm bg-muted rounded p-3 max-h-80 overflow-y-auto">
            {v.raw_text || '(нет исходного текста)'}
          </pre>
        </div>
      )}
    </div>
  )
}

export default function PendingVacanciesPanel() {
  const qc = useQueryClient()
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState<string | null>(null)

  const { data, isLoading } = useQuery({
    queryKey: ['admin-vacancies-pending', page],
    queryFn: () => adminApi.getPendingVacancies({ page, limit: LIMIT }),
    placeholderData: (prev) => prev,
  })

  const moderateMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'approve' | 'reject' }) =>
      adminApi.moderateVacancy(id, action),
    onSuccess: (_res, vars) => {
      toast.success(vars.action === 'approve' ? 'Вакансия одобрена' : 'Вакансия отклонена')
      qc.invalidateQueries({ queryKey: ['admin-vacancies-pending'] })
      qc.invalidateQueries({ queryKey: ['admin-vacancies'] })
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const total = data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / LIMIT))

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          Вакансии из Telegram, ожидающие модерации: <span className="font-medium">{total}</span>
        </p>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-4 space-y-3">
              {['s1', 's2', 's3'].map(k => <Skeleton key={k} className="h-16" />)}
            </div>
          ) : data?.data.length ? (
            data.data.map(v => (
              <PendingRow
                key={v.id}
                v={v}
                expanded={expanded === v.id}
                onToggle={() => setExpanded(expanded === v.id ? null : v.id)}
                onModerate={(action) => moderateMutation.mutate({ id: v.id, action })}
                busy={moderateMutation.isPending}
              />
            ))
          ) : (
            <div className="p-8 text-center text-muted-foreground">
              Нет вакансий на модерации
            </div>
          )}
        </CardContent>
      </Card>

      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <Button variant="outline" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>
            Назад
          </Button>
          <span className="text-sm text-muted-foreground">{page} / {totalPages}</span>
          <Button variant="outline" size="sm" onClick={() => setPage(p => p + 1)} disabled={page >= totalPages}>
            Далее
          </Button>
        </div>
      )}
    </div>
  )
}
