interface LogoProps {
  className?: string
  icon?: boolean
}

export default function Logo({ className = 'h-8', icon = false }: LogoProps) {
  if (icon) {
    return (
      <svg
        role="img"
        aria-label="Траектория"
        className={`text-foreground ${className}`}
        viewBox="0 0 100 100"
        fill="currentColor"
      >
        <polygon points="8,10 43,10 92,90 57,90" />
        <polygon points="78,10 92,10 22,90 8,90" />
      </svg>
    )
  }
  return (
    <svg
      role="img"
      aria-label="Траектория"
      className={`text-foreground ${className}`}
      viewBox="0 0 1080 220"
      fill="currentColor"
    >
      <text
        x="0"
        y="190"
        fontFamily='"Inter", system-ui, -apple-system, "Segoe UI", sans-serif'
        fontSize={170}
        fontWeight={900}
        textLength={1000}
        lengthAdjust="spacingAndGlyphs"
      >
        Траектория
      </text>
      <polyline
        points="899,78 944,40 989,78"
        fill="none"
        stroke="currentColor"
        strokeWidth={22}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
