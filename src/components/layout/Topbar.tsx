import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Bell, Briefcase, CheckCircle2, CheckSquare, ChevronRight, CloudUpload, CreditCard, Loader2, Menu as MenuIcon, Moon, Plus, Search, Settings2, Square, StickyNote, Sun, TrendingUp, Users, Wallet, Wifi, WifiOff, X } from "lucide-react";
import { ALL } from "./nav";
import { Button, Input } from "@/components/ui/primitives";
import { CommandPalette } from "./CommandPalette";
import { useStore } from "@/store/store";
import { compute } from "@/store/metrics";
import { formatDuration, useExtras } from "@/lib/workspaceExtras";
import { useAuth } from "@/auth/AuthProvider";
import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { isDeliveryOverdue, isInvoiceOverdue } from "@/lib/digest";
import { toast } from "sonner";

const item = "flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-primary-soft data-[highlighted]:text-primary";
const panel = "glass animate__animated animate__fadeIn z-50 min-w-[200px] rounded-xl p-1.5 shadow-lift";
const profilePanel = "glass animate__animated animate__fadeIn z-50 w-64 rounded-2xl p-2 shadow-lift";
const profileItem = "flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm outline-none transition-colors data-[highlighted]:bg-muted";

const DISMISSED_ALERTS_KEY = "ordinadeck:dismissed-alerts:v1";
function readDismissedAlerts(): Record<string, string> {
  try {
    const today = format(new Date(), "yyyy-MM-dd");
    const raw = JSON.parse(localStorage.getItem(DISMISSED_ALERTS_KEY) || "{}");
    const clean: Record<string, string> = {};
    if (raw && typeof raw === "object") {
      for (const [k, v] of Object.entries(raw)) {
        if (v === today) clean[k] = today;
      }
    }
    return clean;
  } catch {
    return {};
  }
}
function writeDismissedAlerts(map: Record<string, string>) {
  try { localStorage.setItem(DISMISSED_ALERTS_KEY, JSON.stringify(map)); } catch { /* ignore */ }
}

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const { pathname } = useLocation();
  const nav = useNavigate();
  const { data, setSettings, status, online, pendingCount, error } = useStore();
  const auth = useAuth();
  const { extras, stopTimer } = useExtras();
  const avatarUrl = extras.avatarUrl || (auth.session?.user?.user_metadata?.avatar_url as string | undefined) || "";
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  useEffect(() => {
    if (!q.trim()) { setDebouncedQ(""); return; }
    const id = window.setTimeout(() => setDebouncedQ(q), 250);
    return () => window.clearTimeout(id);
  }, [q]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [tick, setTick] = useState(0);
  const [dismissed, setDismissed] = useState<Record<string, string>>(() => readDismissedAlerts());
  const page = ALL.find((n) => (n.to === "/" ? pathname === "/" : pathname.startsWith(n.to)));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      } else if (
        e.key === "/" &&
        !["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName) &&
        !(e.target as HTMLElement)?.isContentEditable
      ) {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!extras.activeTimer) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [extras.activeTimer]);

  const elapsedSec = useMemo(() => {
    if (!extras.activeTimer) return 0;
    void tick;
    return Math.max(0, Math.floor((Date.now() - extras.activeTimer.startedAt) / 1000));
  }, [extras.activeTimer, tick]);

  const results = useMemo(() => {
    const s = debouncedQ.trim().toLowerCase();
    if (s.length < 2) return [];
    const m = (t: string) => t.toLowerCase().includes(s);
    return [
      ...data.orders.filter((o) => m(o.title) || m(o.client)).map((o) => ({ id: o.id, label: o.title, kind: "Order", to: "/orders" })),
      ...data.tasks.filter((t) => m(t.title)).map((t) => ({ id: t.id, label: t.title, kind: "Task", to: "/tasks" })),
      ...data.notes.filter((n) => m(n.title) || m(n.body)).map((n) => ({ id: n.id, label: n.title || "Untitled", kind: "Note", to: "/notes" })),
      ...data.subscriptions.filter((x) => m(x.name)).map((x) => ({ id: x.id, label: x.name, kind: "Subscription", to: "/subscriptions" })),
    ].slice(0, 8);
  }, [debouncedQ, data]);

  const alerts = useMemo(() => {
    const m = compute(data, "month", new Date(), { useConversion: extras.useConversion, exchangeRates: extras.exchangeRates });
    const nowMs = Date.now();
    const recentAcceptedQuotes = extras.quotes.filter(
      (q) => q.acceptedAt && nowMs - new Date(q.acceptedAt).getTime() <= 7 * 86400_000,
    );
    return [
      ...recentAcceptedQuotes.map((q) => ({
        id: `qacc-${q.id}`,
        text: `Quote accepted: ${q.title}${q.client ? ` (${q.client})` : ""}`,
        to: "/orders",
      })),
      ...data.orders.filter((o) => isInvoiceOverdue(o)).map((o) => ({
        id: `inv-${o.id}`,
        text: `Invoice overdue: ${o.title}${o.client ? ` (${o.client})` : ""}`,
        to: "/orders?tab=overdue",
      })),
      ...data.orders.filter((o) => isDeliveryOverdue(o)).map((o) => ({
        id: `deliv-${o.id}`,
        text: `Order overdue: ${o.title}${o.client ? ` (${o.client})` : ""}`,
        to: "/orders?tab=delivery_overdue",
      })),
      ...m.overdueTasks.map((t) => ({ id: `task-${t.id}`, text: `Task overdue: ${t.title}`, to: "/tasks" })),
      ...data.subscriptions.filter((s) => s.status === "active" && differenceInCalendarDays(parseISO(s.nextBilling), new Date()) <= (s.reminderDays ?? 3)).map((s) => ({ id: `sub-${s.id}`, text: differenceInCalendarDays(parseISO(s.nextBilling), new Date()) < 0 ? `${s.name} renewal is overdue` : `${s.name} renews ${format(parseISO(s.nextBilling), "MMM d")}`, to: "/subscriptions" })),
    ].filter((a) => !dismissed[a.id]);
  }, [data, extras.useConversion, extras.exchangeRates, extras.quotes, dismissed]);

  const dismissAlert = (id: string) => {
    const today = format(new Date(), "yyyy-MM-dd");
    const next = { ...dismissed, [id]: today };
    setDismissed(next);
    writeDismissedAlerts(next);
  };
  const clearAllAlerts = () => {
    const today = format(new Date(), "yyyy-MM-dd");
    const next = { ...dismissed };
    for (const a of alerts) next[a.id] = today;
    setDismissed(next);
    writeDismissedAlerts(next);
  };

  const quick = [
    { to: "/orders?new=1", label: "New order", icon: Briefcase }, { to: "/income?new=1", label: "Add income", icon: TrendingUp },
    { to: "/expenses?new=1", label: "Add expense", icon: Wallet }, { to: "/tasks?new=1", label: "New task", icon: CheckSquare },
    { to: "/notes?new=1", label: "New note", icon: StickyNote }, { to: "/subscriptions?new=1", label: "New subscription", icon: CreditCard },
    { to: "/clients", label: "View clients", icon: Users },
  ];
  const syncLabel = status === "local" ? (online ? "Local only" : "Offline · local") : !online ? "Offline" : status === "syncing" ? "Syncing" :
    status === "conflict" ? "Conflict" : status === "error" || status === "offline" ? "Sync paused" : pendingCount ? `${pendingCount} pending` : "Synced";
  const syncTone = !online ? "text-danger" : status === "syncing" || status === "conflict" || pendingCount > 0 ? "text-warn" :
    status === "ready" ? "text-success" : "text-subtle";

  return (
    <header className="glass sticky top-0 z-30 flex h-16 shrink-0 items-center gap-1.5 border-x-0 border-t-0 px-2 md:gap-3 md:px-7">
      <Button variant="ghost" size="icon" className="h-9 w-9 rounded-lg text-subtle hover:bg-muted hover:text-fg focus-visible:ring-2 focus-visible:ring-primary/50 md:hidden" onClick={onMenu} aria-label="Open menu"><MenuIcon className="h-5 w-5" /></Button>
      <nav className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap font-display text-base leading-none sm:flex" aria-label="Breadcrumb">
        <Link to="/" className="group relative inline-grid shrink-0 items-center">
          <span aria-hidden="true" className="invisible col-start-1 row-start-1 font-bold">OrdinaDeck</span>
          <span className="col-start-1 row-start-1 font-normal text-subtle transition-colors group-hover:font-bold group-hover:text-fg">OrdinaDeck</span>
        </Link>
        <ChevronRight className="h-4 w-4 text-subtle/70" />
        <h1 className="truncate font-bold text-fg">{page?.label ?? "Page not found"}</h1>
      </nav>
      <h1 className="min-w-0 flex-1 truncate text-sm font-bold text-fg md:hidden">{page?.label ?? "Page not found"}</h1>
      <button type="button" aria-label="Search" onClick={() => setPaletteOpen(true)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted/70 text-subtle md:hidden"><Search className="h-4 w-4" /></button>
      <div className="relative mx-auto hidden w-full min-w-0 max-w-md md:block">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
        <Input className="h-9 rounded-full bg-muted/60 pl-10 pr-16" placeholder="Search orders, tasks, notes…" value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => setTimeout(() => setQ(""), 150)} />
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          title="Open Command Palette"
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full border border-border/70 bg-surface/80 px-2 py-0.5 text-[12px] font-semibold text-subtle transition-colors hover:text-fg"
        >
          {typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform) ? "⌘K" : "Ctrl K"}
        </button>
        {debouncedQ.trim().length >= 2 && (
          <div className="glass animate__animated animate__fadeInUp absolute z-40 mt-2 w-full rounded-2xl p-1.5 shadow-lift" style={{ ["--animate-duration" as string]: ".2s" }}>
            {results.length === 0 && <p className="px-2 py-3 text-center text-xs text-subtle">No matches</p>}
            {results.map((r) => (
              <button key={r.kind + r.id} onMouseDown={() => nav(r.to)} className="flex w-full items-center justify-between rounded-sm px-2 py-1.5 text-left text-sm hover:bg-muted">
                <span className="truncate">{r.label}</span><span className="ml-2 text-xs text-subtle">{r.kind}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {extras.activeTimer && (
          <button
            type="button"
            onClick={() => {
              const log = stopTimer();
              if (log) toast.success(`Logged ${formatDuration(log.seconds)} on "${log.label}"`);
            }}
            title={`Stop timer for ${extras.activeTimer.label}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-primary/30 bg-primary-soft px-3 text-xs font-semibold text-primary hover:opacity-90"
          >
            <span className="h-2 w-2 animate-pulse rounded-full bg-primary" />
            <span className="max-w-[90px] truncate hidden md:inline">{extras.activeTimer.label}</span>
            <span>{formatDuration(elapsedSec)}</span>
            <Square className="h-3 w-3 fill-current" />
          </button>
        )}
        <Menu.Root><Menu.Trigger asChild><Button variant="primary" size="sm" className="h-9 rounded-full px-3.5"><Plus className="h-4 w-4" /><span className="hidden lg:inline">Quick add</span></Button></Menu.Trigger>
          <Menu.Portal><Menu.Content align="end" sideOffset={6} className={panel}>
            {quick.map(({ to, label, icon: I }) => <Menu.Item key={to} className={item} onSelect={() => nav(to)}><I className="h-4 w-4 text-subtle" />{label}</Menu.Item>)}
          </Menu.Content></Menu.Portal></Menu.Root>
        <span className={`relative flex h-8 w-8 shrink-0 items-center justify-center gap-1.5 rounded-full bg-muted/70 px-0 xl:w-auto xl:px-3 ${syncTone}`} title={error || syncLabel} aria-label={`Connection and sync status: ${syncLabel}`} role="status">
          {!online ? <WifiOff className="h-4 w-4" /> : status === "syncing" ? <Loader2 className="h-4 w-4 animate-spin" /> :
            status === "ready" && pendingCount === 0 ? <CheckCircle2 className="h-4 w-4" /> :
              status === "local" ? <Wifi className="h-4 w-4" /> : <CloudUpload className="h-4 w-4" />}
          <span aria-hidden="true" className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-surface xl:hidden ${!online ? "bg-danger" : status === "syncing" || pendingCount > 0 ? "bg-warn" : "bg-success"}`} />
          <span className="hidden whitespace-nowrap text-xs font-medium xl:inline">{syncLabel}</span>
        </span>
        <span className="hidden h-8 items-center rounded-full bg-muted px-3 text-xs font-semibold text-fg sm:inline-flex" title="Base currency (change in Settings)">{data.settings.currency}</span>
        <Menu.Root><Menu.Trigger asChild>
          <Button variant="ghost" size="icon" aria-label="Notifications" className="relative"><Bell className="h-4 w-4" />{alerts.length > 0 && <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-danger" />}</Button></Menu.Trigger>
          <Menu.Portal><Menu.Content align="end" sideOffset={6} className={panel + " w-80"}>
            <div className="flex items-center justify-between px-2 py-1.5">
              <p className="text-xs font-semibold text-subtle">Notifications</p>
              {alerts.length > 0 && (
                <button
                  type="button"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); clearAllAlerts(); }}
                  className="text-[12px] font-medium text-primary hover:underline"
                >
                  Clear all
                </button>
              )}
            </div>
            {alerts.length === 0 && <p className="px-2 py-4 text-center text-xs text-subtle">You're all caught up</p>}
            {alerts.map((a) => (
              <div key={a.id} className="group flex items-center gap-1 rounded-lg pr-1 hover:bg-primary-soft/60">
                <Menu.Item className={item + " min-w-0 flex-1 hover:bg-transparent"} onSelect={() => nav(a.to)}>
                  <span className="truncate">{a.text}</span>
                </Menu.Item>
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  title="Dismiss for today"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); dismissAlert(a.id); }}
                  className="shrink-0 rounded-md p-1 text-subtle opacity-70 hover:bg-muted hover:text-fg hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </Menu.Content></Menu.Portal></Menu.Root>
        <Menu.Root><Menu.Trigger asChild><Button variant="ghost" size="icon" aria-label="Profile menu">{avatarUrl ? <img src={avatarUrl} alt="Profile" className="h-8 w-8 rounded-full object-cover ring-1 ring-border" /> : <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-accent to-[hsl(24_95%_55%)] text-xs font-bold text-[hsl(200_62%_9%)]">{(data.settings.name[0] || "U").toUpperCase()}</div>}</Button></Menu.Trigger>
          <Menu.Portal><Menu.Content align="end" sideOffset={8} className={profilePanel}>
            <div className="flex items-center gap-3 px-2 py-2">
              {avatarUrl ? <img src={avatarUrl} alt="Profile" className="h-10 w-10 shrink-0 rounded-full object-cover ring-1 ring-border" /> : <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent to-[hsl(24_95%_55%)] text-sm font-bold text-[hsl(200_62%_9%)]">{(data.settings.name[0] || "U").toUpperCase()}</div>}
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{data.settings.name || "Your workspace"}</p>
                <p className="text-xs text-subtle">Account preferences</p>
              </div>
            </div>
            <Menu.Separator className="my-1 h-px bg-border" />
            <Menu.Item className={profileItem} onSelect={() => nav("/settings")}>
              <span className="flex h-8 w-8 items-center justify-center rounded-md bg-muted text-subtle"><Settings2 className="h-4 w-4" /></span>
              <span className="flex-1 font-medium">Settings</span><ChevronRight className="h-4 w-4 text-subtle" />
            </Menu.Item>
            <Menu.Item className={profileItem} onSelect={() => setSettings({ dark: !data.settings.dark })}>
              <span className="flex h-8 w-8 items-center justify-center rounded-md bg-muted text-subtle">{data.settings.dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}</span>
              <span className="flex-1 font-medium">{data.settings.dark ? "Light mode" : "Dark mode"}</span>
              <span className={`h-2 w-2 rounded-full ${data.settings.dark ? "bg-primary" : "bg-subtle/40"}`} />
            </Menu.Item>
          </Menu.Content></Menu.Portal></Menu.Root>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </header>
  );
}