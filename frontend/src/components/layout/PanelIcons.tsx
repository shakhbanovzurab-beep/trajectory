interface IconProps {
  className?: string
}

/** qwe.svg — панель со стрелкой вправо (раскрыть). */
export function PanelOpenIcon({ className }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="20"
      height="20"
      viewBox="0 0 17.55422 16.86741"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.5"
      aria-hidden="true"
      className={className}
    >
      <rect x="0.75" y="0.75" width="16.05422" height="15.36741" rx="2.86006" />
      <line x1="5.76255" y1="3.99053" x2="5.76255" y2="12.87688" />
      <line x1="9.75817" y1="6.19909" x2="13.22551" y2="8.29991" />
      <line x1="13.19458" y1="8.61091" x2="9.75817" y2="10.90535" />
    </svg>
  )
}

/** qwe2.svg — панель без стрелки (нейтральное состояние). */
export function PanelIdleIcon({ className }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="20"
      height="20"
      viewBox="0 0 17.55422 16.86741"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.5"
      aria-hidden="true"
      className={className}
    >
      <rect x="0.75" y="0.75" width="16.05422" height="15.36741" rx="2.86006" />
      <line x1="5.76255" y1="3.99053" x2="5.76255" y2="12.87688" />
    </svg>
  )
}

/** qwe3.svg — панель со стрелкой влево (свернуть). */
export function PanelCloseIcon({ className }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="20"
      height="20"
      viewBox="0 0 17.55422 16.86741"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.5"
      aria-hidden="true"
      className={className}
    >
      <rect x="0.75" y="0.75" width="16.05422" height="15.36741" rx="2.86006" />
      <line x1="5.76255" y1="3.99053" x2="5.76255" y2="12.87688" />
      <line x1="12.16829" y1="10.78684" x2="8.70096" y2="8.68602" />
      <line x1="8.73188" y1="8.37502" x2="12.16829" y2="6.08057" />
    </svg>
  )
}
