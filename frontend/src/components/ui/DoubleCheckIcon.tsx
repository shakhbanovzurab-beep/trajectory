import type { SVGProps } from 'react'

/** Двойная галочка прочтения: две идентичные V-шки с длинным правым «хвостом»
 *  (левый луч 4×4, правый 9×9, скат ±1). Задняя смещена диагонально (+6, −4)
 *  и пересекает переднюю в точке (12,12) — классический «X»-узел. */
export function DoubleCheckIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M3 13 L7 17 L16 8" />
      <path d="M9 9 L13 13 L22 4" />
    </svg>
  )
}
