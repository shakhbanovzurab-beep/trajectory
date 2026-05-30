import { useState, useEffect, useRef } from 'react'
import { api, Vacancy } from '@/src/lib/api'
import { Button } from '@/src/components/ui/button'
import { X, Search, Briefcase, MapPin, DollarSign } from 'lucide-react'
import { encodeVacancyCard } from './VacancyCard.codec'

const EXP_LABELS: Record<string, string> = {
  noExperience: 'Без опыта',
  between1And3: '1–3 года',
  between3And6: '3–6 лет',
  moreThan6: '6+ лет',
}

function formatSalary(v: Vacancy): string {
  const { salary_from, salary_to, salary_currency } = v
  if (!salary_from && !salary_to) return ''
  const cur = salary_currency === 'USD' ? '$' : salary_currency === 'EUR' ? '€' : '₽'
  if (salary_from && salary_to) return `${salary_from.toLocaleString()}–${salary_to.toLocaleString()} ${cur}`
  if (salary_from) return `от ${salary_from.toLocaleString()} ${cur}`
  return `до ${salary_to!.toLocaleString()} ${cur}`
}

function buildVacancyCard(v: Vacancy): string {
  return encodeVacancyCard({
    title: v.title,
    company: v.company,
    area: v.area,
    exp: EXP_LABELS[v.experience] || v.experience,
    salary: formatSalary(v),
    url: v.url,
  })
}

interface Props {
  onSelect: (text: string) => void
  onClose: () => void
}

export default function VacancyPickerModal({ onSelect, onClose }: Props) {
  const [query, setQuery] = useState('')
  const [vacancies, setVacancies] = useState<Vacancy[]>([])
  const [loading, setLoading] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const search = (q: string) => {
    setLoading(true)
    api.getVacancies({ search: q, limit: 15, sort_by: 'date' })
      .then(res => setVacancies(res.data))
      .catch(() => setVacancies([]))
      .finally(() => setLoading(false))
  }

  // Load initial list
  // react-doctor-disable-next-line react-doctor/no-initialize-state -- async/derived server data or DOM measurement, not statically initialisable
  useEffect(() => { search('') }, [])

  const handleChange = (val: string) => {
    setQuery(val)
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => search(val), 350)
  }

  return (
    <dialog
      open
      className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center"
    >
      <button type="button" aria-label="Закрыть" className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div
        className="relative bg-card rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md max-h-[75vh] flex flex-col shadow-2xl"
        aria-labelledby="vpm-title"
      >
        <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b">
          <h3 id="vpm-title" className="font-semibold text-sm">Поделиться вакансией</h3>
          <button type="button" onClick={onClose} className="p-1 rounded-full hover:bg-muted">
            <X className="size-4" />
          </button>
        </div>

        <div className="px-4 py-3 border-b">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <input aria-label="Поиск вакансий..."
  
              className="w-full bg-muted rounded-lg pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              placeholder="Поиск вакансий..."
              value={query}
              onChange={e => handleChange(e.target.value)}
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading && (
            <div className="flex justify-center py-8">
              <div className="animate-spin rounded-full size-6 border-b-2 border-primary" />
            </div>
          )}
          {!loading && vacancies.length === 0 && (
            <div className="flex flex-col items-center justify-center py-10 text-muted-foreground">
              <Briefcase className="size-10 opacity-20 mb-2" />
              <p className="text-sm">Ничего не найдено</p>
            </div>
          )}
          {!loading && vacancies.map(v => (
            <button type="button"
              key={v.id}
              onClick={() => { onSelect(buildVacancyCard(v)); onClose() }}
              className="w-full flex flex-col gap-1 px-4 py-3 border-b last:border-b-0 text-left hover:bg-accent/50 transition-colors"
            >
              <span className="text-sm font-medium line-clamp-1">{v.title}</span>
              <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                <span className="font-medium text-foreground/70">{v.company}</span>
                <span className="flex items-center gap-1">
                  <MapPin className="size-3" />{v.area}
                </span>
                {formatSalary(v) && (
                  <span className="flex items-center gap-1">
                    <DollarSign className="size-3" />{formatSalary(v)}
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>

        <div className="px-4 py-3 border-t">
          <Button variant="outline" className="w-full" onClick={onClose}>Отмена</Button>
        </div>
      </div>
    </dialog>
  )
}
