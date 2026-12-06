import { NavLink, useLocation } from "react-router-dom";
import { LayoutDashboard, Briefcase, Sparkles, CheckSquare, Settings } from "lucide-react";
import { motion } from "framer-motion";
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
      className="glass fixed inset-x-3 bottom-3 z-30 flex h-16 items-center justify-around rounded-2xl px-1.5 shadow-lift md:hidden"
    >
      {ITEMS.map(({ to, label, icon: Icon }) => {
        const active = isActive(to);
        return (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            className={cn(
              "relative flex flex-1 flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold transition-colors",
              active ? "text-primary" : "text-subtle hover:text-fg"
            )}
          >
            {active && <motion.span layoutId="mnav" className="absolute inset-0 rounded-xl bg-primary-soft" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
            <Icon className="relative h-[18px] w-[18px]" />
            <span className="relative">{label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
