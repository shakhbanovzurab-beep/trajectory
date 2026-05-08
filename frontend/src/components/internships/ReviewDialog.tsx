import { useReducer } from 'react'
import { Star } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Textarea } from '@/src/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog'
import { internshipsApi } from '@/src/lib/internshipsApi'

interface Props {
  agreementId: string
  raterRole: 'student' | 'company'
  open: boolean
  onClose: () => void
  onSubmitted: () => void
}

interface SkillRow {
  id: number
  name: string
  level: number
}

interface State {
  busy: boolean
  score: number
  comment: string
  responsibility: number
  competence: number
  communication: number
  skills: SkillRow[]
  skillName: string
  skillLevel: number
}

type Action =
  | { type: 'set'; field: keyof State; value: number | string }
  | { type: 'addSkill' }
  | { type: 'busy'; v: boolean }

const INITIAL: State = {
  busy: false,
  score: 5,
  comment: '',
  responsibility: 5,
  competence: 5,
  communication: 5,
  skills: [],
  skillName: '',
  skillLevel: 3,
}

function reducer(state: State, action: Action): State {
  if (action.type === 'busy') return { ...state, busy: action.v }
  if (action.type === 'addSkill') {
    const trimmed = state.skillName.trim()
    if (!trimmed) return state
    return {
      ...state,
      skills: [
        ...state.skills,
        { id: state.skills.length + 1, name: trimmed, level: state.skillLevel },
      ],
      skillName: '',
      skillLevel: 3,
    }
  }
  return { ...state, [action.field]: action.value } as State
}

function StarPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => onChange(n)}
          className="p-1"
          aria-label={`Оценка ${n}`}
        >
          <Star
            className={`w-6 h-6 ${
              n <= value ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground'
            }`}
          />
        </button>
      ))}
    </div>
  )
}

export default function ReviewDialog({
  agreementId,
  raterRole,
  open,
  onClose,
  onSubmitted,
}: Props) {
  const [state, dispatch] = useReducer(reducer, INITIAL)

  async function submit() {
    dispatch({ type: 'busy', v: true })
    try {
      const skill_assessment =
        raterRole === 'company'
          ? {
              responsibility: state.responsibility,
              competence: state.competence,
              communication: state.communication,
              skills: state.skills.map((s) => ({ name: s.name, level: s.level })),
            }
          : undefined
      await internshipsApi.createReview(agreementId, {
        score: state.score,
        comment: state.comment.trim() || undefined,
        skill_assessment,
      })
      toast.success('Отзыв сохранён')
      onSubmitted()
      onClose()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Не удалось сохранить отзыв')
    } finally {
      dispatch({ type: 'busy', v: false })
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {raterRole === 'student' ? 'Отзыв о компании' : 'Характеристика стажёра'}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <p className="text-sm font-medium mb-1">Общая оценка</p>
            <StarPicker
              value={state.score}
              onChange={(v) => dispatch({ type: 'set', field: 'score', value: v })}
            />
          </div>
          <div>
            <p className="text-sm font-medium mb-1">Комментарий</p>
            <Textarea
              value={state.comment}
              onChange={(e) =>
                dispatch({ type: 'set', field: 'comment', value: e.target.value })
              }
              rows={3}
              placeholder="Что понравилось, что улучшить"
            />
          </div>
          {raterRole === 'company' && (
            <div className="space-y-3 border-t pt-3">
              <p className="text-sm font-medium">Оценка по компетенциям</p>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <p className="text-xs text-muted-foreground">Ответственность</p>
                  <StarPicker
                    value={state.responsibility}
                    onChange={(v) =>
                      dispatch({ type: 'set', field: 'responsibility', value: v })
                    }
                  />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Компетенции</p>
                  <StarPicker
                    value={state.competence}
                    onChange={(v) =>
                      dispatch({ type: 'set', field: 'competence', value: v })
                    }
                  />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Коммуникация</p>
                  <StarPicker
                    value={state.communication}
                    onChange={(v) =>
                      dispatch({ type: 'set', field: 'communication', value: v })
                    }
                  />
                </div>
              </div>
              <div>
                <p className="text-xs text-muted-foreground mb-1">Навыки (1–5)</p>
                <div className="flex gap-2">
                  <Input
                    value={state.skillName}
                    onChange={(e) =>
                      dispatch({ type: 'set', field: 'skillName', value: e.target.value })
                    }
                    placeholder="Например, Revit"
                  />
                  <Input
                    type="number"
                    min={1}
                    max={5}
                    value={state.skillLevel}
                    onChange={(e) =>
                      dispatch({
                        type: 'set',
                        field: 'skillLevel',
                        value: Number(e.target.value),
                      })
                    }
                    className="w-20"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => dispatch({ type: 'addSkill' })}
                  >
                    Добавить
                  </Button>
                </div>
                {state.skills.length > 0 && (
                  <ul className="mt-2 space-y-1 text-sm">
                    {state.skills.map((s) => (
                      <li key={s.id} className="flex justify-between">
                        <span>{s.name}</span>
                        <span className="text-muted-foreground">{s.level}/5</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={state.busy}>
            Отмена
          </Button>
          <Button onClick={submit} disabled={state.busy}>
            {state.busy ? 'Сохранение…' : 'Сохранить'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
