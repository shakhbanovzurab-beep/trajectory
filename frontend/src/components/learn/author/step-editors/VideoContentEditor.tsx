import { Input } from '@/src/components/ui/input'
import type { VideoContent } from '@/src/components/learn/author/stepRegistry'

interface Props {
  value: VideoContent
  onChange: (value: VideoContent) => void
}

export default function VideoContentEditor({ value, onChange }: Props) {
  return (
    <div className="space-y-4">
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted-foreground">
          URL видео (MP4 или S3 presigned)
        </span>
        <Input
          value={value.url}
          onChange={(e) => onChange({ ...value, url: e.target.value })}
          placeholder="https://s3.datrix.tech/videos/intro.mp4"
        />
      </label>
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted-foreground">
          Обложка (poster URL, необязательно)
        </span>
        <Input
          value={value.poster}
          onChange={(e) => onChange({ ...value, poster: e.target.value })}
          placeholder="https://…/poster.jpg"
        />
      </label>
      {value.url && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">Предпросмотр</p>
          <video
            src={value.url}
            poster={value.poster || undefined}
            controls
            className="w-full max-w-2xl rounded-md bg-zinc-950"
          />
        </div>
      )}
    </div>
  )
}
