import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/src/components/ui/button'
import {
  internshipsApi,
  InternshipAgreement,
  InternshipHandshake,
} from '@/src/lib/internshipsApi'
import { useAppStore } from '@/src/lib/store'
import { useTr } from '@/src/lib/internshipsT'
import InternshipHandshakeBanner from '@/src/components/internships/InternshipHandshakeBanner'
import ReviewDialog from '@/src/components/internships/ReviewDialog'
import AgreementChat from '@/src/components/internships/AgreementChat'

interface Props {
  items: InternshipAgreement[]
  onChanged: () => void
}

const STATUS_LABEL: Record<string, string> = {
  pending_signatures: 'Ожидает подписания НЭП',
  active: 'Идёт',
  completed: 'Завершена',
  terminated: 'Расторгнута',
}

export default function StudentAgreementsList({ items, onChanged }: Props) {
  const t = useTr()
  const { user } = useAppStore()
  const [handshakes, setHandshakes] = useState<Record<string, InternshipHandshake[]>>({})
  const [reviewFor, setReviewFor] = useState<string | null>(null)

  useEffect(() => {
    Promise.all(
      items
        .filter((i) => i.status === 'pending_signatures' || i.status === 'active')
        .map((i) =>
          internshipsApi.listHandshakes(i.id).then((hs) => [i.id, hs] as const),
        ),
    )
      .then((rows) => {
        const map: Record<string, InternshipHandshake[]> = {}
        rows.forEach(([id, hs]) => {
          map[id] = hs
        })
        setHandshakes(map)
      })
      .catch(() => undefined)
  }, [items])

  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">Активных стажировок нет</p>
  }

  async function generateTrajectory(agreementId: string) {
    try {
      await internshipsApi.generateTrajectory(agreementId)
      toast.success('Траектория формируется — мы пришлём уведомление')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    }
  }

  return (
    <ul className="space-y-3">
      {items.map((ag) => (
        <li key={ag.id} className="rounded-lg border p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <p className="text-sm font-semibold">
                {new Date(ag.starts_at).toLocaleDateString('ru')} —{' '}
                {new Date(ag.ends_at).toLocaleDateString('ru')}
              </p>
              <p className="text-xs text-muted-foreground">{STATUS_LABEL[ag.status]}</p>
            </div>
            {ag.status === 'completed' && (
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setReviewFor(ag.id)}>
                  Оставить отзыв
                </Button>
                <Button size="sm" onClick={() => generateTrajectory(ag.id)}>
                  Сформировать траекторию
                </Button>
              </div>
            )}
          </div>
          {ag.status === 'pending_signatures' && handshakes[ag.id] && user && (
            <InternshipHandshakeBanner
              agreement={ag}
              party="student"
              handshakes={handshakes[ag.id]}
              userEmail={user.email}
              onSigned={onChanged}
            />
          )}
          {(ag.status === 'active' || ag.status === 'completed') && (
            <details className="rounded-lg border bg-muted/20">
              <summary className="cursor-pointer text-sm font-medium px-3 py-2">
                {t('chat_title')}
              </summary>
              <div className="p-2">
                <AgreementChat agreementId={ag.id} active />
              </div>
            </details>
          )}
        </li>
      ))}
      {reviewFor && (
        <ReviewDialog
          agreementId={reviewFor}
          raterRole="student"
          open={!!reviewFor}
          onClose={() => setReviewFor(null)}
          onSubmitted={onChanged}
        />
      )}
    </ul>
  )
}
