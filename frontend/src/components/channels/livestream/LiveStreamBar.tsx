import { Users } from 'lucide-react'

interface Props {
  title: string
  viewerCount: number
  ru: boolean
  onClick: () => void
}

export default function LiveStreamBar({ title, viewerCount, ru, onClick }: Props) {
  return (
    <button type="button"
      onClick={onClick}
      className="w-full flex items-center gap-3 px-4 py-2.5 bg-green-500/10 border-b hover:bg-green-500/15 transition-colors"
    >
      <div className="equalizer-icon">
        <span /><span /><span /><span />
      </div>
      <div className="flex-1 text-left min-w-0">
        <p className="text-sm font-semibold text-foreground truncate">{title}</p>
        <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
          <Users className="size-3" />
          <span>{viewerCount} {ru ? 'смотрят' : 'watching'}</span>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-500/90 text-white text-[10px] font-bold">
          <div className="size-1.5 rounded-full bg-white animate-pulse" />
          LIVE
        </div>
        <span className="px-3 py-1 rounded-full bg-primary text-primary-foreground text-xs font-medium">
          {ru ? 'Подключиться' : 'Join'}
        </span>
      </div>
    </button>
  )
}
