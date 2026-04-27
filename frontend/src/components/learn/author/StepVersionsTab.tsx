import { useEffect, useReducer } from 'react'
import { FlaskConical, Archive, Loader2, Plus } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import {
  learnExtApi, type StepVersion, type VersionMetrics,
} from '@/src/lib/learnApiExt'
import { toast } from 'sonner'

interface State {
  versions: StepVersion[]
  metrics: VersionMetrics[]
  loading: boolean
  newLabel: string
  busy: boolean
}

type Action =
  | { type: 'loaded'; versions: StepVersion[]; metrics: VersionMetrics[] }
  | { type: 'label'; value: string }
  | { type: 'busy'; value: boolean }
  | { type: 'append'; version: StepVersion }
  | { type: 'update-weight'; id: number; weight: number }
  | { type: 'archive'; id: number }

const _initial: State = {
  versions: [], metrics: [], loading: true, newLabel: '', busy: false,
}

function _reduce(state: State, action: Action): State {
  switch (action.type) {
    case 'loaded': return {
      ...state, versions: action.versions, metrics: action.metrics, loading: false,
    }
    case 'label': return { ...state, newLabel: action.value }
    case 'busy': return { ...state, busy: action.value }
    case 'append': return {
      ...state, versions: [...state.versions, action.version],
      newLabel: '', busy: false,
    }
    case 'update-weight': return {
      ...state, versions: state.versions.map((v) =>
        v.id === action.id ? { ...v, weight: action.weight } : v,
      ),
    }
    case 'archive': return {
      ...state, versions: state.versions.map((v) =>
        v.id === action.id ? { ...v, is_active: false } : v,
      ),
    }
  }
}

interface Props {
  stepId: number
  baseContent: Record<string, unknown>
}

export default function StepVersionsTab({ stepId, baseContent }: Props) {
  const [state, dispatch] = useReducer(_reduce, _initial)

  const reload = async () => {
    const [versions, metrics] = await Promise.all([
      learnExtApi.listVersions(stepId),
      learnExtApi.versionMetrics(stepId).catch(() => []),
    ])
    dispatch({ type: 'loaded', versions, metrics })
  }

  useEffect(() => { reload() }, [stepId])  // eslint-disable-line react-hooks/exhaustive-deps

  const create = async () => {
    const label = state.newLabel.trim() || `вариант ${state.versions.length + 1}`
    dispatch({ type: 'busy', value: true })
    try {
      const v = await learnExtApi.createVersion(
        stepId, label, baseContent,
        100, state.versions.length === 0,
      )
      dispatch({ type: 'append', version: v })
      toast.success('Версия создана')
    } catch (e) {
      dispatch({ type: 'busy', value: false })
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    }
  }

  const changeWeight = async (id: number, weight: number) => {
    dispatch({ type: 'update-weight', id, weight })
    try {
      await learnExtApi.setVersionWeight(id, weight)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    }
  }

  const archive = async (id: number) => {
    try {
      await learnExtApi.archiveVersion(id)
      dispatch({ type: 'archive', id })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    }
  }

  const metricById = new Map(state.metrics.map((m) => [m.version_id, m]))

  return (
    <div className="space-y-4 p-4 border-t border-border">
      <div className="flex items-center gap-2">
        <FlaskConical className="w-4 h-4 text-purple-500" />
        <h3 className="font-medium text-sm">A/B-эксперимент</h3>
      </div>

      {state.loading ? (
        <div className="text-sm text-muted-foreground">Загрузка…</div>
      ) : (
        <ul className="space-y-2">
          {state.versions.map((v) => {
            const m = metricById.get(v.id)
            return (
              <li key={v.id} className={
                'flex items-center gap-3 rounded border p-3 ' +
                (v.is_active ? 'border-border' : 'border-dashed border-muted opacity-50')
              }>
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-sm">{v.label}</div>
                  {m && (
                    <div className="text-xs text-muted-foreground">
                      {m.users_exposed} видело · {m.users_completed} прошли
                      {' · '}{(m.completion_rate * 100).toFixed(1)}%
                      {m.avg_score != null && ` · ср. ${m.avg_score.toFixed(1)}`}
                    </div>
                  )}
                </div>
                <Input
                  type="number"
                  className="w-20 text-right"
                  value={v.weight}
                  onChange={(e) => changeWeight(v.id, Number(e.target.value))}
                  min={0}
                  max={1000}
                />
                <span className="text-xs text-muted-foreground">вес</span>
                {v.is_active && (
                  <Button size="sm" variant="ghost"
                    className="text-rose-500"
                    onClick={() => archive(v.id)}>
                    <Archive className="w-3.5 h-3.5" />
                  </Button>
                )}
              </li>
            )
          })}
          {state.versions.length === 0 && (
            <p className="text-xs text-muted-foreground">
              Создайте варианты, чтобы запустить A/B-тест. Студенты будут
              равномерно распределяться по весам.
            </p>
          )}
        </ul>
      )}

      <div className="flex items-center gap-2">
        <Input
          placeholder="Название варианта (например, «с подсказкой»)"
          value={state.newLabel}
          onChange={(e) => dispatch({ type: 'label', value: e.target.value })}
        />
        <Button size="sm" onClick={create} disabled={state.busy}>
          {state.busy ? (
            <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
          ) : (
            <Plus className="w-3.5 h-3.5 mr-1" />
          )}
          Добавить
        </Button>
      </div>
    </div>
  )
}
