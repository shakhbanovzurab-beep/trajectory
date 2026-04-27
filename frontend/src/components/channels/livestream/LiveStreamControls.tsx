import {
  Mic, MicOff, Video, VideoOff, MonitorUp, MonitorOff,
  Phone, Hand,
} from 'lucide-react'
import { cn } from '@/src/lib/utils'

interface Props {
  isHost: boolean
  audioOn: boolean
  videoOn: boolean
  screenSharing: boolean
  onToggleAudio: () => void
  onToggleVideo: () => void
  onToggleScreenShare: () => void
  onLeave: () => void
  onEndStream: () => void
  onRaiseHand: () => void
  handRaised: boolean
  ru: boolean
}

export default function LiveStreamControls({
  isHost, audioOn, videoOn, screenSharing,
  onToggleAudio, onToggleVideo, onToggleScreenShare,
  onLeave, onEndStream, onRaiseHand, handRaised, ru,
}: Props) {
  return (
    <div className="flex items-center justify-center gap-2 py-3">
      {isHost && (
        <>
          <ControlBtn
            active={audioOn}
            icon={audioOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5 text-red-500" />}
            onClick={onToggleAudio}
          />
          <ControlBtn
            active={videoOn}
            icon={videoOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5 text-muted-foreground" />}
            onClick={onToggleVideo}
          />
          <ControlBtn
            active={screenSharing}
            icon={screenSharing ? <MonitorOff className="w-5 h-5 text-primary" /> : <MonitorUp className="w-5 h-5" />}
            onClick={onToggleScreenShare}
          />
          <button
            onClick={onEndStream}
            className="w-12 h-12 rounded-full bg-red-500 flex items-center justify-center hover:bg-red-600 transition-colors"
            title={ru ? 'Завершить эфир' : 'End stream'}
          >
            <Phone className="w-5 h-5 text-white rotate-[135deg]" />
          </button>
        </>
      )}

      {!isHost && (
        <>
          <ControlBtn
            active={handRaised}
            icon={<Hand className={cn("w-5 h-5", handRaised && "text-yellow-500")} />}
            onClick={onRaiseHand}
            title={ru ? 'Поднять руку' : 'Raise hand'}
          />
          <button
            onClick={onLeave}
            className="px-4 py-2 rounded-full bg-muted text-sm font-medium hover:bg-muted/80 transition-colors"
          >
            {ru ? 'Покинуть' : 'Leave'}
          </button>
        </>
      )}
    </div>
  )
}

function ControlBtn({ active, icon, onClick, title }: {
  active: boolean; icon: React.ReactNode; onClick: () => void; title?: string
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={cn(
        "w-12 h-12 rounded-full flex items-center justify-center transition-colors",
        active ? "bg-muted hover:bg-muted/80" : "bg-muted/60 hover:bg-muted/80",
      )}
    >
      {icon}
    </button>
  )
}
