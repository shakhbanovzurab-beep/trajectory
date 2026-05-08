import { useEffect, useState, useCallback } from 'react'
import { Trash2, UserPlus } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { sideJobApi, SideJob, SideJobAssignee } from '@/src/lib/sideJobApi'
import StudentPicker, { StudentHit } from './StudentPicker'
import { toast } from 'sonner'

interface Props {
  job: SideJob
  isEmployer: boolean
}

interface AddFormProps {
  jobId: string
  onAdded: () => void
}

function AddMemberForm({ jobId, onAdded }: AddFormProps) {
  const [student, setStudent] = useState<StudentHit | null>(null)
  const [role, setRole] = useState('')
  const [share, setShare] = useState('')
  const [busy, setBusy] = useState(false)

  const add = async () => {
    if (!student) return toast.error('Выберите студента')
    setBusy(true)
    try {
      await sideJobApi.addAssignee(jobId, {
        student_id: student.id,
        role: role || null,
        share_pct: share ? Number(share) : null,
      })
      setStudent(null); setRole(''); setShare('')
      onAdded()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Ошибка') }
    finally { setBusy(false) }
  }

  return (
    <div className="rounded-lg border p-3 space-y-2">
      <p className="text-sm font-medium">Добавить участника</p>
      <StudentPicker selected={student} onSelect={setStudent} />
      <div className="grid grid-cols-2 gap-2">
        <Input value={role} onChange={e => setRole(e.target.value)} placeholder="Роль (расчёты, выезд…)" />
        <Input
          type="number"
          value={share}
          onChange={e => setShare(e.target.value)}
          placeholder="Доля, %"
        />
      </div>
      <Button size="sm" onClick={add} disabled={busy}>
        <UserPlus className="w-3.5 h-3.5 mr-1" />Добавить
      </Button>
    </div>
  )
}

export default function AssigneesPanel({ job, isEmployer }: Props) {
  const [list, setList] = useState<SideJobAssignee[]>([])
  const [loading, setLoading] = useState(true)

  const reload = useCallback(async () => {
    const items = await sideJobApi.listAssignees(job.id).catch(() => [])
    setList(items)
    setLoading(false)
  }, [job.id])

  useEffect(() => { reload() }, [reload])

  const remove = async (studentId: string) => {
    try {
      await sideJobApi.removeAssignee(job.id, studentId)
      reload()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Ошибка') }
  }

  if (loading && !list.length) {
    return (
      <div className="space-y-2 animate-pulse">
        <div className="h-12 rounded-lg border bg-muted/30" />
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {!list.length && (
        <p className="text-sm text-muted-foreground rounded-lg border border-dashed p-4 text-center">
          Участников пока нет.
        </p>
      )}
      {list.map(m => (
        <div key={m.id} className="flex items-center justify-between gap-2 rounded-lg border p-3 text-sm">
          <div>
            <p className="font-medium">Студент {m.student_id.slice(0, 8)}…</p>
            <p className="text-xs text-muted-foreground">
              {m.role ?? 'без роли'}{m.share_pct != null && ` · ${m.share_pct}%`}
              {' · '}с {new Date(m.joined_at).toLocaleDateString('ru')}
            </p>
          </div>
          {isEmployer && (
            <Button variant="ghost" size="sm" onClick={() => remove(m.student_id)}>
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>
      ))}
      {isEmployer && job.assignment_kind === 'group' && <AddMemberForm jobId={job.id} onAdded={reload} />}
    </div>
  )
}
