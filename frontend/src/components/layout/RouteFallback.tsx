export function RouteFallback() {
  return (
    <div className="grid min-h-[60vh] place-items-center bg-background">
      <div className="flex flex-col items-center gap-3 text-muted-foreground">
        <span
          aria-hidden
          className="h-6 w-6 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      </div>
    </div>
  );
}
