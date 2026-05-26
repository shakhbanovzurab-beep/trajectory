import type { SVGProps } from 'react'

/** Двойная галочка прочтения — точная геометрия из дизайн-исходника. */
export function DoubleCheckIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 15.67996 10.07125"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <line x1="1" y1="5.50245" x2="3.96632" y2="8.73361" />
      <line x1="10.58756" y1="1" x2="3.96632" y2="8.73361" />
      <line x1="14.67996" y1="1.32802" x2="8.05048" y2="9.07125" />
      <line x1="7.14716" y1="8.34685" x2="7.96495" y2="9.00267" />
    </svg>
  )
}
