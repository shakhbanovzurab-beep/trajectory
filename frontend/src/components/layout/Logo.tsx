import { useAppStore } from '@/src/lib/store'

interface LogoProps {
  className?: string
  icon?: boolean
}

export default function Logo({ className = 'h-8', icon = false }: LogoProps) {
  const { theme } = useAppStore()
  const src = icon
    ? (theme === 'dark' ? '/icon-white.svg' : '/icon-black.svg')
    : (theme === 'dark' ? '/logo-white.svg' : '/logo-black.svg')
  return (
    <img
      src={src}
      alt="Datrix"
      className={className}
    />
  )
}
