import type { SVGProps } from 'react'

/** Двойная галочка прочтения в стиле Telegram: две идентичные V-шки,
 *  смещённые диагонально (+8, −6), без пересечений. Левый луч 4×4, правый
 *  «хвост» 6×6, обе со скатами ±1. */
export function DoubleCheckIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M3 14 L7 18 L13 12" />
      <path d="M11 8 L15 12 L21 6" />
    </svg>
  )
}
