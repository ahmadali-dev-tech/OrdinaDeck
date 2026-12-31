import { BarChart3, Briefcase, CalendarCheck2, CalendarDays, CheckSquare, CircleHelp, CreditCard, FileCheck2, FileSignature, Kanban, LayoutDashboard, MessageSquareQuote, Settings, Wand2, Sparkles, StickyNote, TrendingUp, Users, UsersRound, Wallet } from "lucide-react";
export interface NavItem { to: string; label: string; icon: React.ElementType }
export const NAV: { group: string; items: NavItem[] }[] = [
  { group: "Workspace", items: [
    { to: "/", label: "Dashboard", icon: LayoutDashboard },
    { to: "/orders", label: "Orders", icon: Briefcase },
    { to: "/leads", label: "Leads", icon: Kanban },
    { to: "/quotes", label: "Quotes", icon: FileCheck2 },
    { to: "/contracts", label: "Contracts", icon: FileSignature },
    { to: "/reviews", label: "Reviews", icon: MessageSquareQuote },
    { to: "/bookings", label: "Bookings", icon: CalendarCheck2 },
    { to: "/team", label: "Team", icon: UsersRound },
    { to: "/clients", label: "Clients", icon: Users },
    { to: "/tasks", label: "Tasks", icon: CheckSquare },
    { to: "/calendar", label: "Calendar", icon: CalendarDays },
    { to: "/notes", label: "Notes", icon: StickyNote },
  ]},
  { group: "Finances", items: [
    { to: "/income", label: "Income", icon: TrendingUp },
    { to: "/expenses", label: "Expenses", icon: Wallet },
    { to: "/subscriptions", label: "Subscriptions", icon: CreditCard },
  ]},
  { group: "Intelligence", items: [
    { to: "/assistant", label: "AI Assistant", icon: Sparkles },
    { to: "/smart-tools", label: "Smart Tools", icon: Wand2 },
    { to: "/insights", label: "Insights", icon: BarChart3 },
  ]},
  { group: "Preferences", items: [
    { to: "/settings", label: "Settings", icon: Settings },
    { to: "/help", label: "Help & Support", icon: CircleHelp },
  ]},
];
export const ALL = NAV.flatMap((g) => g.items);
