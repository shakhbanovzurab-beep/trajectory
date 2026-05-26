import { Mic, MicOff, Video, VideoOff, Hand, UserPlus, UserMinus } from 'lucide-react'
import type { LiveParticipant } from './useLiveStream'

interface Props {
  participants: LiveParticipant[]
  raisedHands: { userId: string; userName: string }[]
  isHost: boolean
  currentUserId: string
  onPromote: (userId: string) => void
  onDemote: (userId: string) => void
  onDismissHand: (userId: string) => void
  ru: boolean
}

export default function LiveStreamViewers({
  participants, raisedHands, isHost, currentUserId,
  onPromote, onDemote, onDismissHand, ru,
}: Props) {
  const handIds = new Set(raisedHands.map(h => h.userId))

  return (
    <div className="px-3 py-2 space-y-1">
      {raisedHands.length > 0 && isHost && (
        <div className="mb-2">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">
            {ru ? 'Хотят говорить' : 'Raised hands'}
          </p>
          {raisedHands.map(h => (
            <div key={h.userId} className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-yellow-500/10">
              <Hand className="size-3.5 text-yellow-500" />
              <span className="text-xs flex-1 truncate">{h.userName}</span>
              <button type="button"
                onClick={() => { onPromote(h.userId); onDismissHand(h.userId) }}
                className="text-[10px] px-2 py-0.5 rounded bg-primary/10 text-primary hover:bg-primary/20"
              >
                {ru ? 'В эфир' : 'Add'}
              </button>
              <button type="button"
                onClick={() => onDismissHand(h.userId)}
                className="text-[10px] px-2 py-0.5 rounded bg-muted text-muted-foreground hover:bg-muted/80"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
        {ru ? 'Участники' : 'Participants'} ({participants.length})
      </p>

      {participants.map(p => (
        <div key={p.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-muted/50">
          <div className="size-7 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-bold text-primary">
            {p.name.charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1">
              <span className="text-xs font-medium truncate">{p.name}</span>
              {p.id === currentUserId && <span className="text-[9px] text-muted-foreground">({ru ? 'вы' : 'you'})</span>}
              {p.isHost && <span className="text-[9px] text-primary font-medium">HOST</span>}
              {handIds.has(p.id) && <Hand className="size-3 text-yellow-500" />}
            </div>
          </div>
          <div className="flex items-center gap-1">
            {p.audioOn ? <Mic className="size-3 text-green-500" /> : <MicOff className="size-3 text-muted-foreground" />}
            {p.videoOn ? <Video className="size-3 text-green-500" /> : <VideoOff className="size-3 text-muted-foreground" />}
          </div>
          {isHost && !p.isHost && p.id !== currentUserId && (
            <button type="button"
              onClick={() => onDemote(p.id)}
              className="size-5 flex items-center justify-center rounded text-muted-foreground hover:text-red-500"
              title={ru ? 'Убрать из эфира' : 'Remove from speakers'}
            >
              <UserMinus className="size-3" />
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
