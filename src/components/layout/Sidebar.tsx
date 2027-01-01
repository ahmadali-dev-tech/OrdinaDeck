import { NavLink, useLocation } from "react-router-dom";
import * as Tooltip from "@radix-ui/react-tooltip";
import { ChevronsLeft, ChevronsRight, X } from "lucide-react";
import { motion } from "framer-motion";
import { NAV } from "./nav";
import { BrandMark } from "@/components/brand/BrandMark";
import { cn } from "@/lib/utils";
import { useStore } from "@/store/store";
import { useAuth } from "@/auth/AuthProvider";
import { useExtras } from "@/lib/workspaceExtras";

interface Props { collapsed: boolean; onToggle: () => void; mobileOpen: boolean; onClose: () => void }

export function Sidebar({ collapsed, onToggle, mobileOpen, onClose }: Props) {
  const { data } = useStore();
  const auth = useAuth();
  const { extras } = useExtras();
  const { pathname } = useLocation();
  const name = data.settings.name || "Your workspace";
  const avatarUrl = extras.avatarUrl || (auth.session?.user?.user_metadata?.avatar_url as string | undefined) || "";
  // Active state is computed here rather than via NavLink's render-prop className:
  // Radix's Tooltip.Trigger (asChild) stringifies function classNames, which would
  // drop the "flex" utility and collapse each row to two stacked lines.
  const isActivePath = (to: string) => (to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(`${to}/`));
  const body = (narrow: boolean) => (
    <div className="flex h-full flex-col text-[hsl(190_25%_92%)]" style={{ backgroundImage: "url(/bg/sidebar-topo.svg)", backgroundSize: "cover", backgroundPosition: "bottom" }}>
      <div className={cn("flex h-16 items-center px-4", narrow && "justify-center px-0")}>
        <BrandMark className="h-9 w-9 shrink-0 drop-shadow-[0_6px_14px_rgba(20,184,166,.45)]" />
        {!narrow && <span className="font-display ml-2.5 text-lg font-bold tracking-tight text-white">Ordina<span className="text-[hsl(var(--accent))]">Deck</span></span>}
      </div>
      <nav className={cn("no-scrollbar flex-1 overflow-y-auto p-2 pt-4", narrow ? "space-y-0.5" : "space-y-4")}>
        {NAV.map((g) => (
          <div key={g.group}>
            {!narrow && <p className="mb-1 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-[hsl(190_20%_58%)]">{g.group}</p>}
            <div className="space-y-0.5">
              {g.items.map(({ to, label, icon: Icon }) => (
                <Tooltip.Root key={to} delayDuration={100}>
                  <Tooltip.Trigger asChild>
                    <NavLink to={to} end={to === "/"} onClick={onClose}
                      className={cn("group relative flex h-10 items-center gap-3 rounded-xl px-2.5 text-sm text-[hsl(190_18%_72%)] transition-colors hover:bg-white/[.07] hover:text-white",
                        narrow && "justify-center px-0", isActivePath(to) && "font-semibold text-white")}>
                      {isActivePath(to) && <motion.span layoutId={narrow ? "nav-pill-n" : "nav-pill"} className="absolute inset-0 rounded-xl bg-gradient-to-r from-[hsl(176_72%_40%/.38)] to-[hsl(189_94%_30%/.12)] ring-1 ring-inset ring-[hsl(176_80%_55%/.35)]" transition={{ type: "spring", stiffness: 400, damping: 34 }} />}
                      {isActivePath(to) && !narrow && <span className="absolute -left-2 h-5 w-1 rounded-full bg-[hsl(var(--accent))] shadow-[0_0_12px_hsl(var(--accent))]" />}
                      <Icon className={cn("relative h-[18px] w-[18px] shrink-0 transition-transform group-hover:scale-110", isActivePath(to) && "text-[hsl(176_85%_62%)]")} />
                      {!narrow && <span className="relative">{label}</span>}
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
      <div className={cn(
        "m-3 flex items-center gap-2.5 rounded-2xl bg-white/[.06] backdrop-blur",
        narrow ? "h-9 w-9 justify-center overflow-hidden rounded-xl border-0 p-0" : "border border-white/10 p-2.5",
      )}>
        {avatarUrl ? (
          <img src={avatarUrl} alt="Profile" className="h-9 w-9 shrink-0 rounded-xl object-cover" />
        ) : (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[hsl(var(--accent))] to-[hsl(24_95%_55%)] text-sm font-bold text-[hsl(200_62%_9%)]">{name[0]?.toUpperCase()}</div>
        )}
        {!narrow && <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-white">{name}</p><p className="flex items-center gap-1.5 text-xs text-[hsl(190_20%_66%)]"><i className="h-1.5 w-1.5 rounded-full bg-[hsl(156_70%_55%)] animate-pulse" />Workspace</p></div>}
      </div>
    </div>
  );
  return (
    <Tooltip.Provider>
      <aside className={cn("hidden shrink-0 border-r bg-surface transition-[width] duration-200 md:block", collapsed ? "w-[60px]" : "w-60")}>
        <div className="relative h-full">
          {body(collapsed)}
          <button onClick={onToggle} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="absolute -right-3 top-5 z-40 flex h-6 w-6 items-center justify-center rounded-full border bg-surface text-subtle shadow-md hover:text-primary">
            {collapsed ? <ChevronsRight className="h-3.5 w-3.5" /> : <ChevronsLeft className="h-3.5 w-3.5" />}
          </button>
        </div>
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
          <aside className="animate__animated animate__slideInLeft absolute inset-y-0 left-0 w-64 bg-[hsl(var(--ink))] shadow-2xl" style={{ ["--animate-duration" as string]: ".25s" }}>
            <button onClick={onClose} aria-label="Close menu" className="absolute right-2 top-4 z-10 rounded p-1 text-white/70 hover:bg-white/10"><X className="h-4 w-4" /></button>
            {body(false)}
          </aside>
        </div>
      )}
    </Tooltip.Provider>
  );
}
