import { useNavigate } from 'react-router-dom'
import { cn } from '@/src/lib/utils'

interface MentionSpanProps {
  username: string
  userId?: string
  isSelf?: boolean
}

export default function MentionSpan({ username, userId, isSelf }: MentionSpanProps) {
  const navigate = useNavigate()
  const openUserChat = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (userId) navigate(`/messages/${userId}`)
  }
  return (
    <button
      type="button"
      onClick={openUserChat}
      className={cn(
        'inline-flex items-center px-1.5 py-0.5 rounded font-medium text-[0.92em] transition-colors',
        isSelf
          ? 'bg-primary/20 text-primary hover:bg-primary/30'
          : 'bg-blue-500/10 text-blue-600 hover:bg-blue-500/20 dark:text-blue-300',
      )}
    >
      @{username}
    </button>
  )
}
