export function ChatSkeleton() {
  return (
    <div className="flex h-[calc(100vh-7.5rem)] min-h-[28rem] animate-pulse overflow-hidden rounded-[22px] border border-navy-800/8 bg-paper-50 shadow-card">
      {/* Left Conversation List Skeleton */}
      <aside className="hidden w-72 shrink-0 border-r border-navy-800/8 bg-white p-4 md:block">
        <div className="mb-4 h-6 w-32 rounded bg-navy-800/10" />
        <div className="space-y-3">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex h-[88px] items-center gap-3 px-3.5 border-b border-slate-100/90">
              <div className="h-10 w-10 shrink-0 rounded-full bg-navy-800/8" />
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="h-4 w-28 rounded bg-navy-800/10" />
                  <div className="h-3 w-10 rounded bg-navy-800/6" />
                </div>
                <div className="h-3 w-40 rounded bg-navy-800/6" />
                <div className="flex items-center justify-between gap-2">
                  <div className="h-3 w-16 rounded bg-navy-800/6" />
                  <div className="h-4 w-16 rounded-full bg-emerald-500/10" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </aside>

      {/* Right Message Pane Skeleton */}
      <section className="flex flex-1 flex-col bg-paper-50">
        <header className="flex h-14 items-center border-b border-navy-800/8 bg-white px-5">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-full bg-navy-800/8" />
            <div className="space-y-1.5">
              <div className="h-4 w-32 rounded bg-navy-800/10" />
              <div className="h-3 w-20 rounded bg-navy-800/6" />
            </div>
          </div>
        </header>

        <div className="flex-1 space-y-4 p-5">
          <div className="flex items-start gap-2">
            <div className="h-8 w-8 rounded-full bg-navy-800/8" />
            <div className="h-12 w-48 rounded-2xl bg-white shadow-xs" />
          </div>
          <div className="flex justify-end">
            <div className="h-10 w-56 rounded-2xl bg-navy-800/10" />
          </div>
          <div className="flex items-start gap-2">
            <div className="h-8 w-8 rounded-full bg-navy-800/8" />
            <div className="h-16 w-64 rounded-2xl bg-white shadow-xs" />
          </div>
        </div>

        <div className="border-t border-navy-800/8 bg-white p-3">
          <div className="h-12 w-full rounded-xl bg-paper-100" />
        </div>
      </section>
    </div>
  );
}
