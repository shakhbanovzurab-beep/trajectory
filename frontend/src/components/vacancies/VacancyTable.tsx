import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
  getPaginationRowModel,
} from '@tanstack/react-table'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/src/components/ui/table'
import { Button } from '@/src/components/ui/button'
import { Badge } from '@/src/components/ui/badge'
import { Vacancy } from '@/src/lib/api'
import { format } from 'date-fns'
import { ChevronLeft, ChevronRight, ArrowUpDown, ArrowUp, ArrowDown, Heart } from 'lucide-react'
import { useAppStore } from '@/src/lib/store'
import { api } from '@/src/lib/api'
import { cn, formatSalary } from '@/src/lib/utils'

const EXP_MAP_RU: Record<string, string> = {
  noExperience: 'Без опыта',
  between1And3: '1–3 года',
  between3And6: '3–6 лет',
  moreThan6: '6+ лет',
}

const EXP_MAP_EN: Record<string, string> = {
  noExperience: 'No experience',
  between1And3: '1–3 years',
  between3And6: '3–6 years',
  moreThan6: '6+ years',
}

// Maps sort header clicks to backend sort_by values
const SORT_KEYS = {
  salary: { asc: 'salary_asc', desc: 'salary_desc' },
  experience: { asc: 'experience_asc', desc: 'experience_desc' },
  published_at: { asc: 'date_asc', desc: 'date' },
} as const

type SortColumn = keyof typeof SORT_KEYS

function parseSortBy(sortBy: string): { column: SortColumn; dir: 'asc' | 'desc' } | null {
  if (sortBy === 'salary_desc') return { column: 'salary', dir: 'desc' }
  if (sortBy === 'salary_asc') return { column: 'salary', dir: 'asc' }
  if (sortBy === 'experience_desc') return { column: 'experience', dir: 'desc' }
  if (sortBy === 'experience_asc') return { column: 'experience', dir: 'asc' }
  if (sortBy === 'date_asc') return { column: 'published_at', dir: 'asc' }
  if (sortBy === 'date') return { column: 'published_at', dir: 'desc' }
  return null
}

function SortHeader({ label, column, sortBy, onSort }: {
  label: string
  column: SortColumn
  sortBy: string
  onSort: (sortBy: string) => void
}) {
  const current = parseSortBy(sortBy)
  const isActive = current?.column === column
  const dir = isActive ? current.dir : null

  const handleClick = () => {
    if (!isActive || dir === 'asc') {
      onSort(SORT_KEYS[column].desc)
    } else {
      onSort(SORT_KEYS[column].asc)
    }
  }

  return (
    <button type="button"
      onClick={handleClick}
      className="flex items-center gap-1 hover:text-foreground transition-colors -ml-1 px-1 py-0.5 rounded"
    >
      {label}
      {!isActive && <ArrowUpDown className="size-3 opacity-40" />}
      {isActive && dir === 'desc' && <ArrowDown className="size-3 text-primary" />}
      {isActive && dir === 'asc' && <ArrowUp className="size-3 text-primary" />}
    </button>
  )
}

interface VacancyTableProps {
  data: Vacancy[]
  total: number
  page: number
  limit: number
  setPage: (page: number) => void
  onRowClick: (vacancy: Vacancy) => void
  sortBy: string
  onSort: (sortBy: string) => void
}

export default function VacancyTable({ data, total, page, limit, setPage, onRowClick, sortBy, onSort }: VacancyTableProps) {
  const { favoriteIds, addFavoriteId, removeFavoriteId, language } = useAppStore()
  const ru = language === 'ru'
  const EXP_MAP = ru ? EXP_MAP_RU : EXP_MAP_EN

  const handleToggleFavorite = (e: React.MouseEvent, vacancyId: string) => {
    e.stopPropagation()
    const isFav = favoriteIds.includes(vacancyId)
    if (isFav) {
      removeFavoriteId(vacancyId)
      api.removeFavorite(vacancyId)
    } else {
      addFavoriteId(vacancyId)
      api.addFavorite(vacancyId)
    }
  }

  const columns: ColumnDef<Vacancy>[] = [
    {
      id: 'favorite',
      header: '',
      size: 40,
      cell: ({ row }) => {
        const isFav = favoriteIds.includes(row.original.id)
        return (
          <button type="button"
            onClick={(e) => handleToggleFavorite(e, row.original.id)}
            className="p-1 rounded hover:bg-accent transition-colors"
            title={isFav ? (ru ? 'Убрать из избранного' : 'Remove from favorites') : (ru ? 'В избранное' : 'Add to favorites')}
          >
            <Heart className={cn("size-4", isFav ? "fill-red-500 text-red-500" : "text-muted-foreground")} />
          </button>
        )
      },
    },
    {
      accessorKey: 'title',
      header: ru ? 'Должность' : 'Position',
      cell: ({ row }) => <span className="font-medium">{row.original.title}</span>,
    },
    {
      accessorKey: 'company',
      header: ru ? 'Компания' : 'Company',
      cell: ({ row }) => row.original.company,
    },
    {
      accessorKey: 'salary',
      header: () => (
        <SortHeader label={ru ? 'Зарплата' : 'Salary'} column="salary" sortBy={sortBy} onSort={onSort} />
      ),
      cell: ({ row }) => {
        const v = row.original
        if (!v.salary_from && !v.salary_to) return <span className="text-muted-foreground">–</span>
        const parts = []
        const fmt = (n: number) => formatSalary(n, v.salary_currency)
        if (v.salary_from) parts.push(`${ru ? 'от' : 'from'} ${fmt(v.salary_from)}`)
        if (v.salary_to) parts.push(`${ru ? 'до' : 'to'} ${fmt(v.salary_to)}`)
        const period = v.salary_period === 'year' ? (ru ? '/год' : '/yr') : ''
        return <span className="whitespace-nowrap">{parts.join(' ')}{period}</span>
      },
    },
    {
      accessorKey: 'experience',
      header: () => (
        <SortHeader label={ru ? 'Опыт' : 'Experience'} column="experience" sortBy={sortBy} onSort={onSort} />
      ),
      cell: ({ row }) => (
        <Badge variant="outline" className="whitespace-nowrap">
          {EXP_MAP[row.original.experience] || row.original.experience}
        </Badge>
      ),
    },
    {
      accessorKey: 'direction',
      header: ru ? 'Направление' : 'Direction',
      cell: ({ row }) => (
        <Badge variant="secondary" className="text-xs whitespace-nowrap">
          {row.original.direction}
        </Badge>
      ),
    },
    {
      accessorKey: 'area',
      header: ru ? 'Локация' : 'Location',
      cell: ({ row }) => <span className="whitespace-nowrap">{row.original.area}</span>,
    },
    {
      accessorKey: 'published_at',
      header: () => (
        <SortHeader label={ru ? 'Дата' : 'Date'} column="published_at" sortBy={sortBy} onSort={onSort} />
      ),
      cell: ({ row }) => (
        <span className="whitespace-nowrap">
          {format(new Date(row.original.published_at), 'dd.MM.yy')}
        </span>
      ),
    },
  ]

  const totalPages = Math.ceil(total / limit)

  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    manualPagination: true,
    pageCount: totalPages,
  })

  const startItem = Math.min(total, (page - 1) * limit + 1)
  const endItem = Math.min(total, page * limit)

  return (
    <div className="space-y-4">
      <div className="rounded-md border bg-card overflow-x-auto">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id} className="whitespace-nowrap">
                    {header.isPlaceholder
                      ? null
                      : flexRender(
                          header.column.columnDef.header,
                          header.getContext()
                        )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows?.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  className="cursor-pointer hover:bg-muted/50"
                  onClick={() => onRowClick(row.original)}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-24 text-center">
                  {ru ? 'Нет результатов.' : 'No results.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-between px-2">
        <div className="text-sm text-muted-foreground">
          {total > 0
            ? (ru
                ? `Показано ${startItem.toLocaleString()} — ${endItem.toLocaleString()} из ${total.toLocaleString()}`
                : `Showing ${startItem.toLocaleString()} — ${endItem.toLocaleString()} of ${total.toLocaleString()}`)
            : (ru ? 'Нет результатов' : 'No results')}
        </div>
        {totalPages > 1 && (
          <div className="flex items-center gap-x-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage(Math.max(1, page - 1))}
              disabled={page === 1}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <div className="text-sm font-medium">
              {page} / {totalPages}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage(Math.min(totalPages, page + 1))}
              disabled={page >= totalPages}
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
