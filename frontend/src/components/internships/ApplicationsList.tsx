import { Mail, MailQuestion, UserCircle2 } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import {
  ApplicationStatus,
  InternshipApplication,
} from '@/src/lib/internshipsApi'
import { useTr, type TranslationKey } from '@/src/lib/internshipsT'

interface Props {
  items: InternshipApplication[]
  viewerRole: 'student' | 'employer'
  onAccept?: (id: string) => void
  onReject?: (id: string) => void
  onWithdraw?: (id: string) => void
}

export default function ApplicationsList({
  items,
  viewerRole,
  onAccept,
  onReject,
  onWithdraw,
}: Props) {
  const t = useTr()
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('empty_applications')}</p>
  }
  return (
    <ul className="space-y-2">
      {items.map((a) => (
        <Item
          key={a.id}
          app={a}
          viewerRole={viewerRole}
          onAccept={onAccept}
          onReject={onReject}
          onWithdraw={onWithdraw}
        />
      ))}
    </ul>
  )
}

function Item({
  app,
  viewerRole,
  onAccept,
  onReject,
  onWithdraw,
}: {
  app: InternshipApplication
  viewerRole: 'student' | 'employer'
  onAccept?: (id: string) => void
  onReject?: (id: string) => void
  onWithdraw?: (id: string) => void
}) {
  const t = useTr()
  const isInvitation = app.direction === 'company_invite'
  const counterpartyLabel = pickCounterpartyLabel(viewerRole, isInvitation)
  const Icon = isInvitation ? MailQuestion : Mail
  const canAccept =
    app.status === 'pending' &&
    ((viewerRole === 'employer' && app.direction === 'student_apply') ||
      (viewerRole === 'student' && app.direction === 'company_invite'))
  const canReject = canAccept
  const canWithdraw =
    app.status === 'pending' &&
    ((viewerRole === 'employer' && app.direction === 'company_invite') ||
      (viewerRole === 'student' && app.direction === 'student_apply'))
  return (
    <li className="rounded-lg border p-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-start gap-3">
        <Avatar url={app.counterparty_avatar_url} />
        <div className="min-w-0">
          <p className="text-sm font-medium flex items-center gap-2">
            <Icon className="size-3.5 text-muted-foreground" />
            {isInvitation ? t('appl_kind_invitation') : t('appl_kind_student')}
          </p>
          <p className="text-sm">
            {t(counterpartyLabel)}:{' '}
            <span className="font-medium">
              {app.counterparty_name || t('emdash')}
            </span>
          </p>
          <p className="text-xs text-muted-foreground">
            {new Date(app.applied_at).toLocaleDateString()} ·{' '}
            <StatusPill status={app.status} />
          </p>
          {app.cover_note && (
            <p className="text-xs text-muted-foreground mt-1">«{app.cover_note}»</p>
          )}
          {app.rejection_reason && (
            <p className="text-xs text-amber-600 mt-1">
              {t('appl_status_rejected')}: {app.rejection_reason}
            </p>
          )}
        </div>
      </div>
      <div className="flex gap-2">
        {canAccept && onAccept && (
          <Button size="sm" onClick={() => onAccept(app.id)}>
            {t('btn_accept')}
          </Button>
        )}
        {canReject && onReject && (
          <Button size="sm" variant="outline" onClick={() => onReject(app.id)}>
            {t('btn_reject')}
          </Button>
        )}
        {canWithdraw && onWithdraw && (
          <Button size="sm" variant="ghost" onClick={() => onWithdraw(app.id)}>
            {t('btn_withdraw')}
          </Button>
        )}
      </div>
    </li>
  )
}

function pickCounterpartyLabel(
  viewerRole: 'student' | 'employer',
  isInvitation: boolean,
): TranslationKey {
  if (viewerRole === 'student') {
    return isInvitation ? 'appl_from_company' : 'appl_from_company'
  }
  return 'appl_from_student'
}

function Avatar({ url }: { url: string | null }) {
  if (!url) {
    return (
      <div className="size-8 rounded-full bg-muted flex items-center justify-center text-muted-foreground shrink-0">
        <UserCircle2 className="size-5" />
      </div>
    )
  }
  return (
    <img
      src={url}
      alt=""
      className="size-8 rounded-full object-cover shrink-0"
      loading="lazy"
    />
  )
}

const STATUS_PILL_MAP: Record<ApplicationStatus, TranslationKey> = {
  pending: 'appl_status_pending',
  accepted: 'appl_status_accepted',
  rejected: 'appl_status_rejected',
  withdrawn: 'appl_status_withdrawn',
  auto_rejected: 'appl_status_auto_rejected',
}

function StatusPill({ status }: { status: ApplicationStatus }) {
  const t = useTr()
  return <span className="text-xs">{t(STATUS_PILL_MAP[status])}</span>
}
