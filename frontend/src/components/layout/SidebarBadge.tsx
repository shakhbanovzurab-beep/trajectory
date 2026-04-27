import { cn } from '@/src/lib/utils'

interface SidebarBadgeProps {
  count: number
  isActive: boolean
  sidebarOpen: boolean
  mentionDot?: boolean
}

export default function SidebarBadge({ count, isActive, sidebarOpen, mentionDot }: SidebarBadgeProps) {
  if (count <= 0 && !mentionDot) return null
  const display = count > 99 ? '99+' : String(count)
  return (
    <>
      {count > 0 && (
        <span className={cn(
          'flex items-center justify-center text-[10px] font-bold rounded-full min-w-[18px] h-[18px] px-1',
          isActive
            ? 'bg-primary-foreground text-primary'
            : 'bg-red-500 dark:bg-yellow-500 text-white dark:text-black',
          sidebarOpen
            ? 'ml-auto'
            : 'absolute -top-1.5 -right-2.5 ring-2 ring-card',
        )}>
          {display}
        </span>
      )}
      {mentionDot && count <= 0 && (
        <span className={cn(
          'w-2 h-2 rounded-full bg-red-500',
          sidebarOpen
            ? 'ml-auto'
            : 'absolute -top-0.5 -right-0.5 ring-2 ring-card',
        )} />
      )}
    </>
  )
}
