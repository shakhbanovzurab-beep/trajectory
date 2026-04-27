import { Briefcase, MapPin, Clock, ExternalLink } from 'lucide-react'
import { cn } from '@/src/lib/utils'

const VACANCY_PREFIX = '__VACANCY__'

export interface VacancyCardData {
  title: string
  company: string
  area: string
  exp: string
  salary: string
  url: string
}

export function encodeVacancyCard(data: VacancyCardData): string {
  return VACANCY_PREFIX + JSON.stringify(data)
}

export function decodeVacancyCard(text: string): VacancyCardData | null {
  if (!text.startsWith(VACANCY_PREFIX)) return null
  try {
    return JSON.parse(text.slice(VACANCY_PREFIX.length)) as VacancyCardData
  } catch {
    return null
  }
}

interface Props {
  data: VacancyCardData
  isOwn: boolean
}

export default function VacancyCard({ data, isOwn }: Props) {
  return (
    <div className={cn(
      "rounded-xl overflow-hidden border bg-card min-w-[220px] max-w-[280px]",
      isOwn ? "border-primary/30" : "border-border"
    )}>
      <div className="px-3.5 pt-3 pb-2.5 space-y-1.5">
        <div className="flex items-start gap-2">
          <div className="rounded-lg p-1.5 shrink-0 mt-0.5 bg-primary/10">
            <Briefcase className="w-3.5 h-3.5 text-primary" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold leading-tight line-clamp-2 text-card-foreground">{data.title}</p>
            <p className="text-xs mt-0.5 font-medium text-muted-foreground">{data.company}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
          {data.area && (
            <span className="flex items-center gap-1">
              <MapPin className="w-3 h-3 shrink-0" />{data.area}
            </span>
          )}
          {data.exp && (
            <span className="flex items-center gap-1">
              <Clock className="w-3 h-3 shrink-0" />{data.exp}
            </span>
          )}
        </div>

        {data.salary && (
          <p className="text-xs font-semibold text-card-foreground">{data.salary}</p>
        )}
      </div>

      <a
        href={data.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={e => e.stopPropagation()}
        className="flex items-center justify-center gap-1.5 w-full py-2 text-xs font-medium border-t border-border bg-primary/5 hover:bg-primary/10 text-primary transition-colors"
      >
        <ExternalLink className="w-3 h-3" />
        Открыть вакансию
      </a>
    </div>
  )
}
