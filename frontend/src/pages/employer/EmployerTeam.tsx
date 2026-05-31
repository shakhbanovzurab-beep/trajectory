import { useEffect, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { Badge } from '@/src/components/ui/badge'
import { Input } from '@/src/components/ui/input'
import { Label } from '@/src/components/ui/label'
import { UserPlus, Trash2, ShieldCheck, Clock, Loader2 } from 'lucide-react'
import { employerApi, TeamMember, TeamContext } from '@/src/lib/employerApi'
import { useAppStore } from '@/src/lib/store'
import { toast } from 'sonner'

export default function EmployerTeam() {
  const { language } = useAppStore()
  const ru = language === 'ru'

  const t = {
    title: ru ? 'Команда' : 'Team',
    subtitle: ru
      ? 'Пригласите HR-сотрудников — они получат доступ к платформе от имени вашей компании.'
      : 'Invite HR colleagues — they get access to the platform on behalf of your company.',
    invitePlaceholder: ru ? 'email@company.com' : 'email@company.com',
    inviteLabel: ru ? 'Пригласить сотрудника' : 'Invite a colleague',
    invite: ru ? 'Пригласить' : 'Invite',
    admin: ru ? 'Администратор' : 'Admin',
    hr: 'HR',
    active: ru ? 'Активен' : 'Active',
    invited: ru ? 'Приглашён' : 'Invited',
    remove: ru ? 'Удалить' : 'Remove',
    onlyAdmin: ru ? 'Только администратор может управлять командой.' : 'Only the admin can manage the team.',
    invited_ok: ru ? 'Приглашение отправлено' : 'Invitation sent',
    removed_ok: ru ? 'Сотрудник удалён' : 'Member removed',
    failed: ru ? 'Не удалось выполнить действие' : 'Action failed',
    empty: ru ? 'В команде пока только вы.' : 'Just you on the team so far.',
  }

  const [members, setMembers] = useState<TeamMember[]>([])
  const [ctx, setCtx] = useState<TeamContext | null>(null)
  const [loading, setLoading] = useState(true)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)

  const reload = async () => {
    const list = await employerApi.getTeamMembers()
    setMembers(list)
  }

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const [context, list] = await Promise.all([
          employerApi.getTeamContext(),
          employerApi.getTeamMembers(),
        ])
        if (active) {
          setCtx(context)
          setMembers(list)
        }
      } catch {
        /* ignore */
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => { active = false }
  }, [])

  const isAdmin = ctx?.is_admin ?? false

  const handleInvite = async () => {
    if (!email.trim() || busy) return
    setBusy(true)
    try {
      await employerApi.inviteTeamMember(email.trim())
      setEmail('')
      await reload()
      toast.success(t.invited_ok)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t.failed)
    } finally {
      setBusy(false)
    }
  }

  const handleRemove = async (member: TeamMember) => {
    if (busy) return
    setBusy(true)
    try {
      await employerApi.removeTeamMember(member.id)
      await reload()
      toast.success(t.removed_ok)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t.failed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold">{t.title}</h1>
        <p className="text-sm text-muted-foreground mt-1">{t.subtitle}</p>
      </div>

      {isAdmin && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t.inviteLabel}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
              <div className="flex-1 space-y-1.5">
                <Label htmlFor="invite-email">Email</Label>
                <Input
                  id="invite-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleInvite() }}
                  placeholder={t.invitePlaceholder}
                  disabled={busy}
                />
              </div>
              <Button onClick={handleInvite} disabled={busy || !email.trim()}>
                {busy ? <Loader2 className="size-4 mr-2 animate-spin" /> : <UserPlus className="size-4 mr-2" />}
                {t.invite}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center h-32">
              <Loader2 className="size-6 animate-spin text-primary" />
            </div>
          ) : members.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground text-sm">{t.empty}</div>
          ) : (
            <ul className="divide-y">
              {members.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{m.name || m.email}</p>
                    <p className="text-xs text-muted-foreground truncate">{m.email}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {m.role === 'admin' ? (
                      <Badge className="bg-violet-500/10 text-violet-600 border-violet-200">
                        <ShieldCheck className="size-3 mr-1" />{t.admin}
                      </Badge>
                    ) : (
                      <Badge variant="outline">{t.hr}</Badge>
                    )}
                    {m.status === 'invited' ? (
                      <Badge variant="secondary" className="text-amber-600">
                        <Clock className="size-3 mr-1" />{t.invited}
                      </Badge>
                    ) : (
                      <Badge variant="secondary">{t.active}</Badge>
                    )}
                    {isAdmin && m.role !== 'admin' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleRemove(m)}
                        disabled={busy}
                        title={t.remove}
                        aria-label={t.remove}
                      >
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {!loading && !isAdmin && (
        <p className="text-xs text-muted-foreground">{t.onlyAdmin}</p>
      )}
    </div>
  )
}
