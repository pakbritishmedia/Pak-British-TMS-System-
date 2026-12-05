/** Shown instantly while a portal page loads, so navigation feels immediate. */
export function PageSkeleton() {
  return (
    <div className="animate-pulse" role="status" aria-label="Loading">
      <div className="mb-2 h-7 w-56 rounded-md bg-line" />
      <div className="mb-8 h-4 w-80 max-w-full rounded-md bg-line/70" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 rounded-xl border border-line bg-surface" />
        ))}
      </div>
      <div className="mt-6 h-72 rounded-xl border border-line bg-surface" />
    </div>
  );
}
