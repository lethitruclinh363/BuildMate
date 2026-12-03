import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from '@/layouts/Sidebar';
import { Topbar } from '@/layouts/Topbar';
import { AdminContentSkeleton } from '@/components/AdminContentSkeleton';

export function AdminLayout() {
  return (
    <div className="admin-shell flex h-screen overflow-hidden bg-[var(--admin-bg)] text-[var(--admin-text)]">
      <Sidebar />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--admin-surface)]">
        <Topbar />
        <main className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <Suspense fallback={<AdminContentSkeleton />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
