import type { SVGProps } from 'react'

/** Двойная галочка прочтения: оба чека одинаковой длины (в отличие от
 *  lucide CheckCheck, где задний короче). Чек идёт от (3,12) до (16,5)
 *  через нижнюю точку (8,17); второй чек — точно та же фигура, смещённая
 *  вправо на 5px. */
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
      <path d="M3 12 L8 17 L16 5" />
      <path d="M8 12 L13 17 L21 5" />
    </svg>
  )
}
