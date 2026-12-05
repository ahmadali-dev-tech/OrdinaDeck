import { NavLink, useLocation } from "react-router-dom";
import * as Tooltip from "@radix-ui/react-tooltip";
import { ChevronsLeft, ChevronsRight, X } from "lucide-react";
import { NAV } from "./nav";
import { BrandMark } from "@/components/brand/BrandMark";
import { cn } from "@/lib/utils";
import { useStore } from "@/store/store";

interface Props { collapsed: boolean; onToggle: () => void; mobileOpen: boolean; onClose: () => void }

export function Sidebar({ collapsed, onToggle, mobileOpen, onClose }: Props) {
  const { data } = useStore();
  const { pathname } = useLocation();
  const name = data.settings.name || "Your workspace";
  // Active state is computed here rather than via NavLink's render-prop className:
  // Radix's Tooltip.Trigger (asChild) stringifies function classNames, which would
  // drop the "flex" utility and collapse each row to two stacked lines.
  const isActivePath = (to: string) => (to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(`${to}/`));
  const body = (narrow: boolean) => (
    <div className="flex h-full flex-col">
      <div className={cn("flex h-14 items-center border-b px-4", narrow && "justify-center px-0")}>
        <BrandMark className="h-7 w-7 shrink-0" />
        {!narrow && <span className="ml-2 font-semibold tracking-tight">OrdinaDeck</span>}
      </div>
      <nav className={cn("no-scrollbar flex-1 overflow-y-auto p-2 pt-4", narrow ? "space-y-0.5" : "space-y-5")}>
        {NAV.map((g) => (
          <div key={g.group}>
            {!narrow && <p className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-subtle">{g.group}</p>}
            <div className="space-y-0.5">
              {g.items.map(({ to, label, icon: Icon }) => (
                <Tooltip.Root key={to} delayDuration={100}>
                  <Tooltip.Trigger asChild>
                    <NavLink to={to} end={to === "/"} onClick={onClose}
                      className={cn("flex h-9 items-center gap-3 rounded-md px-2.5 text-sm text-subtle transition-colors hover:bg-muted hover:text-fg",
                        narrow && "justify-center px-0", isActivePath(to) && "bg-primary-soft font-medium text-primary hover:bg-primary-soft hover:text-primary")}>
                      <Icon className="h-4 w-4 shrink-0" />
                      {!narrow && label}
                    </NavLink>
                  </Tooltip.Trigger>
                  {narrow && (
                    <Tooltip.Portal><Tooltip.Content side="right" sideOffset={8} className="z-50 rounded-md bg-fg px-2 py-1 text-xs text-bg">{label}</Tooltip.Content></Tooltip.Portal>
                  )}
                </Tooltip.Root>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className={cn("flex items-center gap-2 border-t p-3", narrow && "justify-center")}>
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">{name[0]?.toUpperCase()}</div>
        {!narrow && <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{name}</p><p className="text-xs text-subtle">Local workspace</p></div>}
      </div>
    </div>
  );
  return (
    <Tooltip.Provider>
      <aside className={cn("hidden shrink-0 border-r bg-surface transition-[width] duration-200 md:block", collapsed ? "w-[60px]" : "w-60")}>
        <div className="relative h-full">
          {body(collapsed)}
          <button onClick={onToggle} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="absolute -right-3 top-4 flex h-6 w-6 items-center justify-center rounded-full border bg-surface text-subtle hover:text-fg">
            {collapsed ? <ChevronsRight className="h-3.5 w-3.5" /> : <ChevronsLeft className="h-3.5 w-3.5" />}
          </button>
        </div>
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={onClose} />
          <aside className="absolute inset-y-0 left-0 w-64 border-r bg-surface shadow-xl">
            <button onClick={onClose} aria-label="Close menu" className="absolute right-2 top-3 rounded p-1 text-subtle hover:bg-muted"><X className="h-4 w-4" /></button>
            {body(false)}
          </aside>
        </div>
      )}
    </Tooltip.Provider>
  );
}
