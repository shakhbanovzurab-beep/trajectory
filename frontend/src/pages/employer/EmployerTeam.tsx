import { useEffect, useReducer } from 'react'
import { Users, ShieldCheck, Clock, UserPlus, Trash2, Loader2, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/src/components/ui/button'
import { employerApi, TeamMember, TeamContext } from '@/src/lib/employerApi'
import { useAppStore } from '@/src/lib/store'

interface State {
  members: TeamMember[]
  ctx: TeamContext | null
  loading: boolean
  email: string
  busy: boolean
}

type Action =
  | { type: 'data'; payload: Partial<State> }
  | { type: 'email'; v: string }
  | { type: 'busy'; v: boolean }
  | { type: 'loading'; v: boolean }

const INITIAL: State = { members: [], ctx: null, loading: true, email: '', busy: false }

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'data': return { ...state, ...action.payload }
    case 'email': return { ...state, email: action.v }
    case 'busy': return { ...state, busy: action.v }
    case 'loading': return { ...state, loading: action.v }
    default: return state
  }
}


interface StatProps {
  label: string
  value: string
  hint?: string
  icon: typeof Sparkles
  tone: 'amber' | 'violet' | 'emerald'
}

const TONE_BG: Record<StatProps['tone'], string> = {
  amber: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  violet: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  emerald: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
}

function StatCard({ label, value, hint, icon: Icon, tone }: StatProps) {
  return (
    <div className="rounded-2xl border border-border/70 bg-card p-5 hover:border-border transition-colors">
      <div className="flex items-center justify-between">
        <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium">{label}</p>
        <span className={`flex items-center justify-center size-7 rounded-lg ${TONE_BG[tone]}`}>
          <Icon className="size-3.5" />
        </span>
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground tabular-nums">{value}</p>
      {hint && <p className="text-[12px] text-muted-foreground mt-0.5">{hint}</p>}
    </div>
  )
}


function MemberRow({
  member, canRemove, removeLabel, adminLabel, activeLabel, invitedLabel, busy, onRemove,
}: {
  member: TeamMember
  canRemove: boolean
  removeLabel: string
  adminLabel: string
  activeLabel: string
  invitedLabel: string
  busy: boolean
  onRemove: (m: TeamMember) => void
}) {
  const isAdmin = member.role === 'admin'
  const isInvited = member.status === 'invited'
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card px-4 py-3.5 hover:border-border transition-colors">
      <div className="flex items-center gap-3 min-w-0">
        <span className={`flex items-center justify-center size-9 rounded-xl shrink-0 ${isAdmin ? TONE_BG.violet : 'bg-muted text-muted-foreground'}`}>
          {isAdmin ? <ShieldCheck className="size-4" /> : <Users className="size-4" />}
        </span>
        <div className="min-w-0">
          <p className="text-[14px] font-medium text-foreground truncate">{member.name || member.email}</p>
          <p className="text-[12px] text-muted-foreground truncate">{member.email}</p>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <span className={`hidden sm:inline-flex items-center px-2 h-6 rounded-md text-[11px] font-medium ${isAdmin ? TONE_BG.violet : 'bg-muted text-muted-foreground'}`}>
          {isAdmin ? adminLabel : 'HR'}
        </span>
        <span className={`inline-flex items-center gap-1 px-2 h-6 rounded-md text-[11px] font-medium ${isInvited ? TONE_BG.amber : TONE_BG.emerald}`}>
          {isInvited ? <Clock className="size-3" /> : null}
          {isInvited ? invitedLabel : activeLabel}
        </span>
        {canRemove && (
          <Button size="icon" variant="ghost" className="size-8" disabled={busy}
            onClick={() => onRemove(member)} title={removeLabel} aria-label={removeLabel}>
            <Trash2 className="size-4 text-destructive" />
          </Button>
        )}
      </div>
    </div>
  )
}


export default function EmployerTeam() {
  const { language } = useAppStore()
  const ru = language === 'ru'
  const [state, dispatch] = useReducer(reducer, INITIAL)

  const t = {
    title: ru ? 'Команда' : 'Team',
    subtitle: ru
      ? 'Пригласите HR-сотрудников — они получат доступ к платформе от имени вашей компании.'
      : 'Invite HR colleagues — they get platform access on behalf of your company.',
    statMembers: ru ? 'Сотрудники' : 'Members',
    statMembersHint: ru ? 'в команде компании' : 'in the company',
    statAdmins: ru ? 'Администраторы' : 'Admins',
    statAdminsHint: ru ? 'управляют доступами' : 'manage access',
    statPending: ru ? 'Ожидают' : 'Pending',
    statPendingHint: ru ? 'не приняли приглашение' : 'invitation not accepted',
    invitePlaceholder: 'email@company.com',
    invite: ru ? 'Пригласить' : 'Invite',
    admin: ru ? 'Админ' : 'Admin',
    active: ru ? 'Активен' : 'Active',
    invited: ru ? 'Приглашён' : 'Invited',
    remove: ru ? 'Удалить' : 'Remove',
    onlyAdmin: ru ? 'Управлять командой может только администратор.' : 'Only the admin can manage the team.',
    invitedOk: ru ? 'Приглашение отправлено' : 'Invitation sent',
    removedOk: ru ? 'Сотрудник удалён' : 'Member removed',
    failed: ru ? 'Не удалось выполнить действие' : 'Action failed',
    empty: ru ? 'В команде пока только вы.' : 'Just you on the team so far.',
  }

  useEffect(() => {
    let alive = true
    Promise.all([employerApi.getTeamContext(), employerApi.getTeamMembers()])
      .then(([ctx, members]) => {
        if (alive) dispatch({ type: 'data', payload: { ctx, members } })
      })
      .catch(() => { /* ignore */ })
      .finally(() => alive && dispatch({ type: 'loading', v: false }))
    return () => { alive = false }
  }, [])

  const isAdmin = state.ctx?.is_admin ?? false
  const adminCount = state.members.filter(m => m.role === 'admin').length
  const pendingCount = state.members.filter(m => m.status === 'invited').length

  const reload = async () => {
    const members = await employerApi.getTeamMembers()
    dispatch({ type: 'data', payload: { members } })
  }

  const handleInvite = async () => {
    if (!state.email.trim() || state.busy) return
    dispatch({ type: 'busy', v: true })
    try {
      await employerApi.inviteTeamMember(state.email.trim())
      dispatch({ type: 'email', v: '' })
      await reload()
      toast.success(t.invitedOk)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t.failed)
    } finally {
      dispatch({ type: 'busy', v: false })
    }
  }

  const handleRemove = async (member: TeamMember) => {
    if (state.busy) return
    dispatch({ type: 'busy', v: true })
    try {
      await employerApi.removeTeamMember(member.id)
      await reload()
      toast.success(t.removedOk)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t.failed)
    } finally {
      dispatch({ type: 'busy', v: false })
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:p-8 lg:py-10 space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">{t.title}</h1>
          <p className="text-[14px] text-muted-foreground mt-1">{t.subtitle}</p>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard label={t.statMembers} value={String(state.members.length)} hint={t.statMembersHint} icon={Users} tone="violet" />
          <StatCard label={t.statAdmins} value={String(adminCount)} hint={t.statAdminsHint} icon={ShieldCheck} tone="amber" />
          <StatCard label={t.statPending} value={String(pendingCount)} hint={t.statPendingHint} icon={Clock} tone="emerald" />
        </div>

        {isAdmin && (
          <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
            <div className="relative">
              <UserPlus className="size-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="email"
                aria-label={t.invite}
                value={state.email}
                onChange={(e) => dispatch({ type: 'email', v: e.target.value })}
                onKeyDown={(e) => { if (e.key === 'Enter') handleInvite() }}
                placeholder={t.invitePlaceholder}
                disabled={state.busy}
                className="w-full h-11 pl-10 pr-3 rounded-xl bg-card border border-border/70 placeholder:text-muted-foreground text-[14px] text-foreground focus:outline-none focus:border-border transition-colors"
              />
            </div>
            <Button className="h-11 rounded-xl" onClick={handleInvite} disabled={state.busy || !state.email.trim()}>
              {state.busy ? <Loader2 className="size-4 mr-2 animate-spin" /> : <UserPlus className="size-4 mr-2" />}
              {t.invite}
            </Button>
          </div>
        )}

        {state.loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="size-6 animate-spin text-muted-foreground" />
          </div>
        ) : state.members.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center py-16 px-4 rounded-2xl border border-border/70 bg-card">
            <span className="flex items-center justify-center size-12 rounded-2xl bg-muted mb-4">
              <Users className="size-5 text-muted-foreground" />
            </span>
            <p className="text-[15px] font-medium text-foreground">{t.empty}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {state.members.map((m) => (
              <MemberRow
                key={m.id}
                member={m}
                canRemove={isAdmin && m.role !== 'admin'}
                removeLabel={t.remove}
                adminLabel={t.admin}
                activeLabel={t.active}
                invitedLabel={t.invited}
                busy={state.busy}
                onRemove={handleRemove}
              />
            ))}
          </div>
        )}

        {!state.loading && !isAdmin && (
          <p className="text-[12px] text-muted-foreground">{t.onlyAdmin}</p>
        )}
      </div>
    </div>
  )
}
