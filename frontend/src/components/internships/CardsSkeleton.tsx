interface Props {
  count?: number
}

export default function CardsSkeleton({ count = 4 }: Props) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {Array.from({ length: count }, (_, i) => `skeleton-${i}`).map((id) => (
        <div key={id} className="rounded-lg border bg-card p-4 space-y-2">
          <div className="h-4 w-2/3 rounded bg-muted animate-pulse" />
          <div className="h-3 w-1/2 rounded bg-muted animate-pulse" />
          <div className="h-3 w-3/4 rounded bg-muted animate-pulse" />
        </div>
      ))}
    </div>
  )
}
