import { toast } from 'sonner'
import { Button } from '@/src/components/ui/button'
import { internshipsApi, InternshipApplication } from '@/src/lib/internshipsApi'

interface Props {
  items: InternshipApplication[]
  onChanged: () => void
}

const STATUS_LABEL: Record<string, string> = {
  pending: 'Ожидает решения',
  accepted: 'Принята',
  rejected: 'Отклонена',
  withdrawn: 'Отозвана',
  auto_rejected: 'Авто-отклонена',
}

export default function StudentApplicationsList({ items, onChanged }: Props) {
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">Заявок пока нет</p>
  }

  async function withdraw(id: string) {
    try {
      await internshipsApi.withdrawApplication(id)
      toast.success('Заявка отозвана')
      onChanged()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    }
  }

  async function accept(id: string) {
    try {
      await internshipsApi.acceptApplication(id)
      toast.success('Приглашение принято — подпишите соглашение')
      onChanged()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    }
  }

  return (
    <ul className="space-y-2">
      {items.map((a) => (
        <li
          key={a.id}
          className="rounded-lg border p-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="space-y-1">
            <p className="text-sm font-medium">
              {a.direction === 'student_apply'
                ? 'Заявка студента'
                : 'Приглашение компании'}{' '}
              · {STATUS_LABEL[a.status]}
            </p>
            <p className="text-xs text-muted-foreground">
              Подана {new Date(a.applied_at).toLocaleDateString('ru')}
            </p>
            {a.rejection_reason && (
              <p className="text-xs text-destructive">Причина: {a.rejection_reason}</p>
            )}
          </div>
          <div className="flex gap-2">
            {a.status === 'pending' && a.direction === 'student_apply' && (
              <Button size="sm" variant="outline" onClick={() => withdraw(a.id)}>
                Отозвать
              </Button>
            )}
            {a.status === 'pending' && a.direction === 'company_invite' && (
              <Button size="sm" onClick={() => accept(a.id)}>
                Принять приглашение
              </Button>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}
