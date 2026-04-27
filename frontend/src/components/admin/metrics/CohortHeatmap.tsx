import type { CohortMatrix } from '@/src/lib/adminApi'

interface Props { data: CohortMatrix }

function cellOpacity(val: number | null): number {
  if (val === null) return 0
  return Math.min(val / 100, 1)
}

function cellLabel(val: number | null): string {
  if (val === null) return '–'
  return `${val}%`
}

interface CellEntry { monthIdx: number; val: number | null }
interface RowEntry { cohort: string; size: number; cells: CellEntry[] }

function buildRows(cohorts: string[], matrix: (number | null)[][], sizes: number[]): RowEntry[] {
  return cohorts.map((cohort, ci) => ({
    cohort,
    size: sizes[ci] ?? 0,
    cells: (matrix[ci] ?? []).map((val, ai) => ({ monthIdx: ai, val })),
  }))
}

export default function CohortHeatmap({ data }: Props) {
  const { cohorts, matrix, sizes } = data
  const maxAge = matrix[0]?.length ?? 0
  const monthHeaders: number[] = Array.from({ length: maxAge }, (_, k) => k)
  const rows = buildRows(cohorts, matrix, sizes)

  return (
    <div className="overflow-x-auto">
      <table className="text-xs border-collapse w-full min-w-[480px]">
        <thead>
          <tr>
            <th className="text-left p-2 text-muted-foreground font-medium whitespace-nowrap">Когорта</th>
            <th className="p-2 text-muted-foreground font-medium">Размер</th>
            {monthHeaders.map((m) => (
              <th key={`W${m}`} className="p-2 text-muted-foreground font-medium text-center">
                Нед.{m}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.cohort} className="border-t border-border/30">
              <td className="p-2 font-medium whitespace-nowrap">{row.cohort}</td>
              <td className="p-2 text-center text-muted-foreground">{row.size}</td>
              {row.cells.map((cell) => (
                <td
                  key={`${row.cohort}-M${cell.monthIdx}`}
                  className="p-2 text-center rounded font-medium"
                  style={{
                    backgroundColor: `hsl(var(--primary) / ${cellOpacity(cell.val) * 0.8})`,
                    color: cellOpacity(cell.val) > 0.5 ? 'hsl(var(--primary-foreground))' : 'hsl(var(--foreground))',
                  }}
                  title={`${row.cohort} / Нед.${cell.monthIdx}: ${cell.val ?? 'нет данных'}`}
                >
                  {cellLabel(cell.val)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
