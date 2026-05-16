import type { ReactNode } from 'react'
import { type LucideIcon } from 'lucide-react'

interface Props {
  icon: LucideIcon
  title: string
  hint: string
  required?: boolean
  count?: number
  children: ReactNode
}

/** Onboarding section header: icon badge, title, optional required mark + counter. */
export default function Section({ icon: Icon, title, hint, required, count, children }: Props) {
  return (
    <section className="space-y-3">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
          <Icon className="w-[18px] h-[18px]" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-semibold">{title}</h3>
            {required && (
              <span className="text-[10px] font-medium uppercase tracking-wide text-primary bg-primary/10 px-1.5 py-0.5 rounded">
                обязательно
              </span>
            )}
            {count !== undefined && count > 0 && (
              <span className="text-xs text-muted-foreground">· выбрано {count}</span>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>
        </div>
      </div>
      <div className="sm:pl-12">{children}</div>
    </section>
  )
}
