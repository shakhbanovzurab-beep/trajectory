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
        viewBox="50 65 225 230"
        fill="currentColor"
      >
        <g transform="translate(-9.8 -8.05)">
          <path d="M92.12,270.83c.82-4.33,1.52-7.87,2.14-11.42,3.5-19.99,6.28-40.15,10.62-59.95,8.33-37.94,29.54-66.84,63.45-86.14a121.11,121.11,0,0,1,50-15.96c3.15-.27,3.86-1.75,3.8-4.51-.11-5.07-.03-10.14-.03-16.43,16.81,10.61,32.36,20.43,48.79,30.8-16.33,10.14-32.12,19.95-48.76,30.29V117.74c-10.6-.17-20.04,2.34-29.14,6.02q-57.55,23.26-69.42,84.3c-2.24,11.6-4.37,23.21-6.51,34.83-.41,2.24-.65,4.51-.96,6.71,12.32,2.65,25.01-2.27,29.45-13.01,3.95-9.58,6.27-19.95,8.31-30.17,3.26-16.32,5.53-32.83,8.61-49.19a13.99,13.99,0,0,1,4.65-7.71c5.51-4.39,11.57-8.09,17.42-12.06l1.15,1.03c-.71,4.54-1.34,9.1-2.14,13.63-4.57,25.72-9,51.48-13.83,77.15-4.7,24.95-24.23,41.16-49.56,41.55C111.06,270.95,101.95,270.83,92.12,270.83Z" />
          <path d="M176.74,97.42c-9.89,6.08-19.72,12.22-29.66,18.17a10.67,10.67,0,0,1-5.16,1.19c-11.49.14-22.99.02-34.48.19-10.8.17-21.64,7.88-24.25,16.99a19.4,19.4,0,0,0-.3,2.49h41.52c-4.69,6.81-8.72,12.77-12.91,18.63-.45.62-1.78.85-2.71.85q-24.49.02-48.97-.09c-.43-0-.86-.39-1.6-.73,2.29-12.21,3.23-24.78,10.15-35.66,8.33-13.08,20.41-21.19,35.71-21.77C128.34,96.74,152.67,97.42,176.74,97.42Z" />
        </g>
      </svg>
    )
  }
  // Temporary wordmark: «ТраекториYa» — the «Ya» in Yandex Cloud blue (#2A9FFF,
  // the colour of the YC logo mark), a nod to our Yandex Cloud infrastructure.
  // Matches the static /logo-black|white.svg files.
  return (
    <svg
      role="img"
      aria-label="ТраекториYa"
      className={`text-foreground ${className}`}
      viewBox="0 0 1180 220"
      fill="currentColor"
    >
      <text
        x="0"
        y="190"
        fontFamily='"Inter", system-ui, -apple-system, "Segoe UI", sans-serif'
        fontSize={170}
        fontWeight={900}
        textLength={1120}
        lengthAdjust="spacingAndGlyphs"
      >
        <tspan>Траектори</tspan>
        <tspan fill="#2A9FFF">Ya</tspan>
      </text>
    </svg>
  )
}
