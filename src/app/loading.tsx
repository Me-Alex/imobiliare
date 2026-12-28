export default function Loading() {
  return (
    <div
      className="mx-auto w-full max-w-6xl px-4 py-16"
      role="status"
      aria-label="Se încarcă"
    >
      <div className="h-4 w-32 animate-pulse rounded-sm bg-muted" />
      <div className="mt-6 h-10 w-2/3 max-w-xl animate-pulse rounded-sm bg-muted" />
      <div className="mt-4 h-4 w-1/2 max-w-md animate-pulse rounded-sm bg-muted" />
      <div className="mt-12 grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="bg-card p-5">
            <div className="h-40 animate-pulse rounded-sm bg-muted" />
            <div className="mt-4 h-4 w-3/4 animate-pulse rounded-sm bg-muted" />
            <div className="mt-2 h-4 w-1/2 animate-pulse rounded-sm bg-muted" />
          </div>
        ))}
      </div>
      <span className="sr-only">Se încarcă…</span>
    </div>
  )
}
