export function AdminContentSkeleton() {
  return (
    <div className="w-full animate-pulse space-y-6">
      {/* Top Page Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="h-7 w-44 rounded-lg bg-[var(--admin-border,#334155)] opacity-40" />
          <div className="h-4 w-64 rounded-md bg-[var(--admin-border,#334155)] opacity-25" />
        </div>
        <div className="flex gap-2">
          <div className="h-9 w-24 rounded-lg bg-[var(--admin-border,#334155)] opacity-30" />
          <div className="h-9 w-28 rounded-lg bg-[var(--admin-border,#334155)] opacity-30" />
        </div>
      </div>

      {/* KPI Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="rounded-xl border border-[var(--admin-border,#334155)] bg-[var(--admin-card-bg,#1e293b)] p-5"
          >
            <div className="flex items-center justify-between">
              <div className="h-4 w-20 rounded bg-[var(--admin-border,#334155)] opacity-30" />
              <div className="h-8 w-8 rounded-lg bg-[var(--admin-border,#334155)] opacity-25" />
            </div>
            <div className="mt-4 space-y-2">
              <div className="h-6 w-32 rounded bg-[var(--admin-border,#334155)] opacity-40" />
              <div className="h-3 w-16 rounded bg-[var(--admin-border,#334155)] opacity-20" />
            </div>
          </div>
        ))}
      </div>

      {/* Data Table Skeleton */}
      <div className="rounded-xl border border-[var(--admin-border,#334155)] bg-[var(--admin-card-bg,#1e293b)] p-6">
        <div className="flex items-center justify-between border-b border-[var(--admin-border,#334155)] pb-4">
          <div className="h-5 w-32 rounded bg-[var(--admin-border,#334155)] opacity-35" />
          <div className="h-8 w-48 rounded-lg bg-[var(--admin-border,#334155)] opacity-25" />
        </div>
        <div className="mt-4 space-y-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="flex items-center justify-between border-b border-[var(--admin-border,#334155)]/40 py-3 last:border-b-0"
            >
              <div className="h-4 w-28 rounded bg-[var(--admin-border,#334155)] opacity-30" />
              <div className="h-4 w-36 rounded bg-[var(--admin-border,#334155)] opacity-30" />
              <div className="h-4 w-24 rounded bg-[var(--admin-border,#334155)] opacity-25" />
              <div className="h-6 w-16 rounded-full bg-[var(--admin-border,#334155)] opacity-35" />
              <div className="h-4 w-12 rounded bg-[var(--admin-border,#334155)] opacity-25" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
