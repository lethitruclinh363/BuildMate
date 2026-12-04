import { cn } from '@/lib/cn';

interface PageContentSkeletonProps {
  variant?: 'customer' | 'contractor' | 'store' | 'public';
  className?: string;
}

export function PageContentSkeleton({ variant: _variant = 'customer', className }: PageContentSkeletonProps) {
  return (
    <div className={cn('w-full animate-pulse space-y-6', className)}>
      {/* Top Header Placeholder */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="h-7 w-48 rounded-lg bg-navy-800/10" />
          <div className="h-4 w-72 rounded-md bg-navy-800/6" />
        </div>
        <div className="flex gap-2">
          <div className="h-9 w-24 rounded-lg bg-navy-800/8" />
          <div className="h-9 w-28 rounded-lg bg-navy-800/8" />
        </div>
      </div>

      {/* Metric Cards or Summary Pills */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="flex flex-col justify-between rounded-2xl border border-navy-800/8 bg-white p-5 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <div className="h-4 w-20 rounded bg-navy-800/8" />
              <div className="h-8 w-8 rounded-full bg-navy-800/6" />
            </div>
            <div className="mt-4 space-y-1.5">
              <div className="h-7 w-28 rounded bg-navy-800/12" />
              <div className="h-3 w-16 rounded bg-navy-800/6" />
            </div>
          </div>
        ))}
      </div>

      {/* Main Content Card / Table / List Placeholder */}
      <div className="rounded-2xl border border-navy-800/8 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between border-b border-navy-800/6 pb-4">
          <div className="h-5 w-36 rounded bg-navy-800/10" />
          <div className="h-8 w-44 rounded-lg bg-navy-800/6" />
        </div>
        <div className="mt-6 space-y-4">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center justify-between py-2 border-b border-navy-800/4 last:border-b-0">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-navy-800/8" />
                <div className="space-y-1.5">
                  <div className="h-4 w-40 rounded bg-navy-800/10" />
                  <div className="h-3 w-24 rounded bg-navy-800/6" />
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="h-6 w-20 rounded-full bg-navy-800/8" />
                <div className="h-4 w-16 rounded bg-navy-800/6" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
