import { NavLink, useLocation } from "react-router-dom";
import { LayoutDashboard, Briefcase, Sparkles, CheckSquare, Settings } from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { to: "/", label: "Home", icon: LayoutDashboard },
  { to: "/orders", label: "Orders", icon: Briefcase },
  { to: "/assistant", label: "AI", icon: Sparkles },
  { to: "/tasks", label: "Tasks", icon: CheckSquare },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function MobileNav() {
  const { pathname } = useLocation();
  const isActive = (to: string) => (to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(`${to}/`));

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-border bg-surface/95 px-2 backdrop-blur md:hidden"
    >
      {ITEMS.map(({ to, label, icon: Icon }) => {
        const active = isActive(to);
        return (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            className={cn(
              "flex flex-1 flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold transition-colors",
              active ? "text-primary" : "text-subtle hover:text-fg"
            )}
          >
            <Icon className={cn("h-4 w-4", active && "text-primary")} />
            <span>{label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
