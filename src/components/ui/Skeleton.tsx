import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse rounded-xl bg-muted/80", className)}
    />
  );
}

/** Content-area skeleton shown inside AppShell when switching lazy-loaded pages. */
export function PageSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading page">
      {/* Page header / toolbar row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-3.5 w-72 max-w-[80vw]" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-24 rounded-xl" />
          <Skeleton className="h-9 w-28 rounded-xl" />
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-3 h-7 w-20" />
            <Skeleton className="mt-2 h-2.5 w-32" />
          </div>
        ))}
      </div>

      {/* Main list / table card */}
      <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2 pb-1">
          <Skeleton className="h-9 w-56 max-w-[60vw]" />
          <Skeleton className="h-9 w-28" />
        </div>
        <div className="space-y-2.5 pt-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center justify-between gap-4 border-t border-border/50 pt-3">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <Skeleton className="h-9 w-9 shrink-0 rounded-xl" />
                <div className="space-y-1.5 flex-1 max-w-sm">
                  <Skeleton className="h-3.5 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
              <Skeleton className="hidden sm:block h-6 w-20 rounded-full" />
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Full-viewport skeleton matching the OrdinaDeck sidebar + topbar layout (adapts to light/dark theme). */
export function AppShellSkeleton() {
  return (
    <div className="flex min-h-screen bg-bg text-fg" role="status" aria-label="Loading OrdinaDeck">
      {/* Desktop sidebar skeleton */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-border bg-surface p-4 md:flex">
        <div className="mb-6 flex items-center gap-3 px-1">
          <Skeleton className="h-9 w-9 rounded-xl" />
          <Skeleton className="h-5 w-28" />
        </div>
        <div className="space-y-2">
          <Skeleton className="mb-2 h-2.5 w-16" />
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="flex items-center gap-3 px-2 py-2">
              <Skeleton className="h-4 w-4 rounded-md" />
              <Skeleton className="h-3.5 w-28" />
            </div>
          ))}
        </div>
        <div className="mt-6 space-y-2">
          <Skeleton className="mb-2 h-2.5 w-16" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3 px-2 py-2">
              <Skeleton className="h-4 w-4 rounded-md" />
              <Skeleton className="h-3.5 w-24" />
            </div>
          ))}
        </div>
      </aside>

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar skeleton */}
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-border bg-surface px-4 md:px-7">
          <div className="flex items-center gap-3">
            <Skeleton className="h-8 w-8 rounded-lg md:hidden" />
            <Skeleton className="h-5 w-32" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-9 rounded-xl" />
            <Skeleton className="h-9 w-9 rounded-xl" />
            <Skeleton className="h-9 w-9 rounded-full" />
          </div>
        </header>

        {/* Page content skeleton */}
        <main className="flex-1 p-4 md:p-7">
          <div className="mx-auto max-w-7xl">
            <PageSkeleton />
          </div>
        </main>
      </div>
    </div>
  );
}
