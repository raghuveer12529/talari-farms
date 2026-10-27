/** Shown the moment a ledger page is opened, while its data loads. */
export default function Loading() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading">
      <div className="h-9 w-40 rounded-xl bg-muted" />
      <div className="h-16 rounded-2xl bg-muted/70" />
      <div className="flex gap-2">
        <div className="h-9 w-48 rounded-full bg-muted" />
        <div className="h-9 w-16 rounded-full bg-muted" />
        <div className="h-9 w-24 rounded-full bg-muted" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-28 rounded-2xl bg-muted/70" />
        ))}
      </div>
    </div>
  );
}
