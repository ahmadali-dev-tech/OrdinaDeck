import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { format, getDaysInMonth, parseISO } from "date-fns";
import {
  AlertTriangle, ArrowDown, ArrowDownLeft, ArrowUp, ArrowUpRight, BarChart3, Briefcase,
  CheckCheck, CheckCircle2, CheckSquare, Circle, Clock3, CreditCard, Eye, EyeOff, GripVertical,
  Inbox, PiggyBank, Receipt, RotateCcw, SlidersHorizontal, Sparkles, StickyNote, Target,
  TrendingDown, TrendingUp, Wallet, X,
} from "lucide-react";
import { Badge, Button, Card, EmptyState, Input, Segmented, ctl } from "@/components/ui/primitives";
import { AreaGlow, Donut, ForecastChart, GradientBars, Gauge } from "@/components/charts/charts";
import { BrandName } from "@/components/ui/BrandIcon";
import { Section, Stat } from "@/components/dashboard/widgets";
import { WeeklySummary } from "@/components/dashboard/WeeklySummary";
import { useStore } from "@/store/store";
import { compute, type Period } from "@/store/metrics";
import { calcBankTakeHome, convertAmount } from "@/lib/currency";
import { useExtras } from "@/lib/workspaceExtras";
import { money, cn } from "@/lib/utils";
import { sampleData } from "@/lib/sample";
import type { Data } from "@/store/types";
import { toast } from "sonner";
import { Modal } from "@/components/ui/dialog";
import { VoiceButton, VoicePanel } from "@/components/ai/Voice";
import { useVoice } from "@/lib/useVoice";
import { cloudEnabled } from "@/lib/supabase";

const PERIODS: Period[] = ["week", "month", "quarter", "year"];
const tone = (s: string) => (["completed", "paid"].includes(s) ? "success" : ["cancelled", "unpaid"].includes(s) ? "danger" : s === "active" ? "primary" : "warn") as "success" | "danger" | "primary" | "warn";

type WidgetId = "kpis" | "forecast" | "order_counts" | "charts_main" | "profit_tx" | "recent_orders" | "bottom_lists";
const DEFAULT_WIDGETS: { id: WidgetId; label: string }[] = [
  { id: "kpis", label: "KPI summary cards" },
  { id: "forecast", label: "Profit goal & month-end forecast" },
  { id: "order_counts", label: "Order status counters" },
  { id: "charts_main", label: "Income vs expenses & platforms" },
  { id: "profit_tx", label: "Monthly profit & recent transactions" },
  { id: "recent_orders", label: "Recent orders table" },
  { id: "bottom_lists", label: "Tasks, notes & renewals" },
];
const LAYOUT_KEY = "ordinadeck:dashboard-layout:v1";
const ONBOARDING_KEY = "ordinadeck:onboarding-dismissed:v1";

function loadLayout(): { order: WidgetId[]; hidden: WidgetId[] } {
  const defOrder = DEFAULT_WIDGETS.map((w) => w.id);
  try {
    const raw = JSON.parse(localStorage.getItem(LAYOUT_KEY) || "{}");
    const valid = new Set(defOrder);
    const savedOrder = Array.isArray(raw.order) ? raw.order.filter((id: WidgetId) => valid.has(id)) : [];
    const mergedOrder = [...savedOrder, ...defOrder.filter((id) => !savedOrder.includes(id))];
    const hidden = Array.isArray(raw.hidden) ? raw.hidden.filter((id: WidgetId) => valid.has(id)) : [];
    return { order: mergedOrder, hidden };
  } catch {
    return { order: defOrder, hidden: [] };
  }
}

export default function Dashboard() {
  const { data, setSettings } = useStore();
  const { extras, setGoals } = useExtras();
  const navigate = useNavigate();
  const [cmd, setCmd] = useState("");
  const lang = data.settings.voiceLang || "en-US"; const v = useVoice(lang);
  const [period, setPeriod] = useState<Period>("month");

  const [customizing, setCustomizing] = useState(false);
  const [layout, setLayout] = useState<{ order: WidgetId[]; hidden: WidgetId[] }>(loadLayout);
  const [dragId, setDragId] = useState<WidgetId | null>(null);
  const [onboardingDismissed, setOnboardingDismissed] = useState(() => localStorage.getItem(ONBOARDING_KEY) === "1");
  const [goalModal, setGoalModal] = useState(false);
  const [goalInput, setGoalInput] = useState(() => String(extras.monthlyRevenueGoal || ""));

  const saveLayout = (next: { order: WidgetId[]; hidden: WidgetId[] }) => {
    setLayout(next);
    try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(next)); } catch {}
  };

  const toggleWidget = (id: WidgetId) => {
    const hidden = layout.hidden.includes(id) ? layout.hidden.filter((x) => x !== id) : [...layout.hidden, id];
    saveLayout({ ...layout, hidden });
  };

  const moveWidget = (id: WidgetId, dir: -1 | 1) => {
    const idx = layout.order.indexOf(id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= layout.order.length) return;
    const next = [...layout.order];
    [next[idx], next[target]] = [next[target], next[idx]];
    saveLayout({ ...layout, order: next });
  };

  const m = useMemo(
    () => compute(data, period, new Date(), { useConversion: extras.useConversion, exchangeRates: extras.exchangeRates, taxRatePct: extras.taxRatePct, orderPayments: extras.orderPayments, timeLogs: extras.timeLogs }),
    [data, period, extras.useConversion, extras.exchangeRates, extras.taxRatePct, extras.orderPayments, extras.timeLogs]
  );
  const c = data.settings.currency;
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const hasData = data.orders.length + data.income.length + data.expenses.length + data.tasks.length + data.subscriptions.length + data.notes.length > 0;
  const loadSample = () => {
    const next: Data = sampleData(data);
    localStorage.setItem("ordinadeck:v1", JSON.stringify(next)); location.reload();
  };
  const clearAll = () => {
    if (!confirm("Delete all local data? This cannot be undone.")) return;
    localStorage.removeItem("ordinadeck:v1"); location.reload();
  };

  // Month-end forecast series
  const forecast = useMemo(() => {
    const now = new Date();
    const totalDays = getDaysInMonth(now);
    const todayDay = now.getDate();
    const ym = format(now, "yyyy-MM");
    const val = (amt: number, cur: string) =>
      extras.useConversion ? convertAmount(amt, cur, c, extras.exchangeRates) : cur === c ? amt : 0;

    const dailyNet = Array.from({ length: totalDays }, () => 0);
    data.income.forEach((i) => {
      if (i.date.startsWith(ym)) {
        const d = Number(i.date.slice(8, 10));
        if (d >= 1 && d <= totalDays) dailyNet[d - 1] += val(i.amount, i.currency);
      }
    });
    data.expenses.forEach((e) => {
      if (e.date.startsWith(ym)) {
        const d = Number(e.date.slice(8, 10));
        if (d >= 1 && d <= totalDays) dailyNet[d - 1] -= val(e.amount, e.currency);
      }
    });

    let running = 0;
    const mtdActuals: number[] = [];
    for (let d = 0; d < todayDay; d++) {
      running += dailyNet[d];
      mtdActuals.push(Math.round(running * 100) / 100);
    }
    const currentProfit = mtdActuals[todayDay - 1] ?? 0;
    const dailyPace = todayDay > 0 ? currentProfit / todayDay : 0;
    const projectedEnd = Math.round(dailyPace * totalDays * 100) / 100;

    const series = Array.from({ length: totalDays }, (_, idx) => {
      const dayNum = idx + 1;
      const isPastOrToday = dayNum <= todayDay;
      const isProjection = dayNum >= todayDay;
      return {
        day: `${dayNum}`,
        actual: isPastOrToday ? mtdActuals[idx] : null,
        projected: isProjection ? Math.round((currentProfit + dailyPace * (dayNum - todayDay)) * 100) / 100 : null,
      };
    });

    return { series, currentProfit, projectedEnd, dailyPace, totalDays, todayDay };
  }, [data.income, data.expenses, c, extras.useConversion, extras.exchangeRates]);

  // Onboarding checklist
  const onboardingSteps = [
    { id: "profile", label: "Add your name & profile", done: !!data.settings.name.trim(), to: "/settings", cta: "Open Settings" },
    { id: "order", label: "Create your first order", done: data.orders.length > 0, to: "/orders?new=1", cta: "New order" },
    { id: "messaging", label: "Connect Telegram or WhatsApp", done: !!(extras.telegramChatId.trim() || extras.whatsappPhone.trim()), to: "/settings", cta: "Connect" },
    { id: "goal", label: "Set a monthly profit/revenue goal", done: extras.monthlyRevenueGoal > 0, to: "", cta: "Set goal" },
  ];
  const completedSteps = onboardingSteps.filter((s) => s.done).length;
  const [checklistOpen, setChecklistOpen] = useState(() => window.innerWidth >= 640);
  const showOnboarding = !onboardingDismissed && completedSteps < onboardingSteps.length;

  const summary = hasData
    ? `${m.counts.active} active order${m.counts.active === 1 ? "" : "s"}, ${m.overdueTasks.length} overdue task${m.overdueTasks.length === 1 ? "" : "s"}, ${money(m.outstanding, c)} outstanding.`
    : "Your workspace is empty. Add your first order, income or task to get started.";

  const renderWidget = (id: WidgetId) => {
    switch (id) {
      case "kpis":
        return (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold">Financial overview</h2>
              <Segmented id="period" value={period} onChange={setPeriod} options={PERIODS.map((p) => [p, p] as [Period, string])} />
            </div>
            <div className="stagger grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
              <Stat label="Total earnings" value={m.earn} prev={m.earnP} currency={c} icon={TrendingUp} accent="hsl(var(--success))" series={m.series.map((x: any) => x.income)} />
              <Stat label="Total expenses" value={m.spend} prev={m.spendP} currency={c} invert icon={TrendingDown} accent="hsl(var(--danger))" series={m.series.map((x: any) => x.expense)} />
              <Stat label="Net profit" value={m.profit} prev={m.profitP} currency={c} icon={PiggyBank} accent="hsl(var(--primary))" series={m.series.map((x: any) => x.income - x.expense)} />
              <Stat label="Outstanding payments" value={m.outstanding} prev={0} currency={c} noCompare icon={Receipt} accent="hsl(var(--accent))" />
              <Stat label="Monthly subscriptions" value={m.subMonthly} prev={0} currency={c} noCompare icon={CreditCard} accent="hsl(200 90% 55%)" />
            </div>
            {extras.taxRatePct > 0 && (
              <p className="text-xs text-subtle">
                Estimated tax set-aside ({extras.taxRatePct}%): <span className="font-medium text-warn">{money(m.taxEstimate, c)}</span> · After-tax profit: <span className="font-medium text-success">{money(m.afterTaxProfit, c)}</span>
              </p>
            )}
            {m.otherCurrency > 0 && <p className="text-xs text-subtle">{m.otherCurrency} transaction(s) in other currencies are excluded from totals until currency conversion is enabled in Settings.</p>}
          </div>
        );

      case "forecast": {
        const now = new Date();
        const daysLeft = Math.max(1, getDaysInMonth(now) - now.getDate() + 1);
        const revPct = extras.monthlyRevenueGoal > 0 ? Math.min(100, (m.monthEarn / extras.monthlyRevenueGoal) * 100) : 0;
        const hrsPct = extras.monthlyHoursGoal > 0 ? Math.min(100, (m.monthHours / extras.monthlyHoursGoal) * 100) : 0;
        const revNeed = Math.max(0, extras.monthlyRevenueGoal - m.monthEarn);
        const hrsNeed = Math.max(0, extras.monthlyHoursGoal - m.monthHours);
        return (
          <div className="space-y-4">
            <Section
              title="Profit goal & month-end forecast"
              action={
                <Button size="sm" onClick={() => { setGoalInput(String(extras.monthlyRevenueGoal || "")); setGoalModal(true); }}>
                  <Target className="h-3.5 w-3.5" />{extras.monthlyRevenueGoal > 0 ? "Edit target" : "Set monthly target"}
                </Button>
              }
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-subtle">
                <span>
                  Current month profit: <strong className="text-fg">{money(forecast.currentProfit, c)}</strong> · At this pace ({money(forecast.dailyPace, c)}/day), month-end:{" "}
                  <strong className={forecast.projectedEnd >= (extras.monthlyRevenueGoal || 0) ? "text-success" : "text-primary"}>{money(forecast.projectedEnd, c)}</strong>
                </span>
                {extras.monthlyRevenueGoal > 0 && (
                  <span>Target: <strong className="text-success">{money(extras.monthlyRevenueGoal, c)}</strong></span>
                )}
              </div>
              <ForecastChart data={forecast.series} target={extras.monthlyRevenueGoal} currency={c} height={220} />
            </Section>

            {(extras.monthlyRevenueGoal > 0 || extras.monthlyHoursGoal > 0) && (
              <div className="grid gap-4 sm:grid-cols-2">
                {extras.monthlyRevenueGoal > 0 && (
                  <Card spotlight className="flex items-center gap-5 p-5">
                    <Gauge pct={revPct} color="hsl(var(--primary))" label="of goal" />
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-semibold text-subtle">Monthly revenue goal</p>
                      <p className="font-display text-lg font-bold">{money(m.monthEarn, c)} <span className="text-sm font-medium text-subtle">/ {money(extras.monthlyRevenueGoal, c)}</span></p>
                      <p className="text-xs text-subtle">{revNeed === 0 ? "Goal reached this month!" : `${money(revNeed / daysLeft, c)}/day needed across ${daysLeft} remaining day(s)`}</p>
                    </div>
                  </Card>
                )}
                {extras.monthlyHoursGoal > 0 && (
                  <Card spotlight className="flex items-center gap-5 p-5">
                    <Gauge pct={hrsPct} color="hsl(var(--accent))" label="of goal" />
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-semibold text-subtle">Monthly billable hours goal</p>
                      <p className="font-display text-lg font-bold">{m.monthHours.toFixed(1)}h <span className="text-sm font-medium text-subtle">/ {extras.monthlyHoursGoal}h</span></p>
                      <p className="text-xs text-subtle">{hrsNeed === 0 ? "Hours target reached!" : `${(hrsNeed / daysLeft).toFixed(1)}h/day needed across ${daysLeft} remaining day(s)`}</p>
                    </div>
                  </Card>
                )}
              </div>
            )}
          </div>
        );
      }

      case "order_counts":
        return (
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {([["Active orders", m.counts.active, Briefcase, "hsl(var(--primary))"], ["Completed", m.counts.completed, CheckCheck, "hsl(var(--success))"], ["Pending payments", m.counts.pendingPay, Clock3, "hsl(var(--accent))"], ["Overdue orders", m.counts.overdue, AlertTriangle, "hsl(var(--danger))"]] as [string, number, React.ElementType, string][]).map(([l, valNum, I, col]) => (
              <Card key={l} spotlight className="flex items-center gap-3 px-4 py-3.5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ background: `color-mix(in srgb, ${col} 16%, transparent)`, color: col }}><I className="h-5 w-5" /></span>
                <div><p className="text-xs font-semibold text-subtle">{l}</p><p className="font-display text-2xl font-bold leading-tight">{valNum}</p></div>
              </Card>
            ))}
          </div>
        );

      case "charts_main":
        return (
          <div className="grid gap-4 lg:grid-cols-3">
            <Section title="Income vs expenses" className="lg:col-span-2">
              <GradientBars data={m.series} xKey="label" currency={c} height={250}
                series={[{ key: "income", name: "Income", color: "hsl(var(--primary))" }, { key: "expense", name: "Expenses", color: "hsl(var(--accent))" }]} />
            </Section>
            <Section title="Earnings by platform">
              {m.platforms.length === 0 ? <EmptyState icon={BarChart3} title="No income in this period" /> : (
                <div className="space-y-4">
                  <Donut items={m.platforms.slice(0, 5)} currency={c} center="Total" />
                  <div className="space-y-2 border-t pt-3">
                    {m.platforms.slice(0, 5).map((p) => (
                      <div key={p.name} className="flex items-center justify-between text-xs"><BrandName name={p.name} size={24} /><span className="font-bold">{money(p.value, c)}</span></div>
                    ))}
                  </div>
                </div>
              )}
            </Section>
          </div>
        );

      case "profit_tx":
        return (
          <div className="grid gap-4 lg:grid-cols-3">
            <Section title="Monthly profit (last 6 months)" className="lg:col-span-2">
              <AreaGlow data={m.monthlyProfit} xKey="label" currency={c} height={230} series={[{ key: "profit", name: "Profit", color: "hsl(var(--success))" }]} />
            </Section>
            <Section title="Recent transactions">
              {m.transactions.length === 0 ? <EmptyState icon={Wallet} title="No transactions yet" /> : (
                <ul className="space-y-1">{m.transactions.map((t) => (
                  <li key={t.type + t.id} className="flex items-center gap-3 rounded-xl p-2 text-sm transition hover:bg-muted/60">
                    <span className={"flex h-9 w-9 shrink-0 items-center justify-center rounded-xl " + (t.type === "income" ? "bg-success/10 text-success" : "bg-danger/10 text-danger")}>{t.type === "income" ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}</span>
                    <div className="min-w-0 flex-1"><p className="truncate font-semibold">{t.label}</p><p className="text-xs text-subtle">{format(parseISO(t.date), "MMM d")}</p></div>
                    <span className={t.type === "income" ? "font-bold text-success" : "font-bold text-danger"}>{t.type === "income" ? "+" : "−"}{money(t.amount, c)}</span>
                  </li>))}</ul>
              )}
            </Section>
          </div>
        );

      case "recent_orders":
        return (
          <Section title="Recent orders" action={<Link to="/orders" className="rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary transition hover:bg-primary/15">View all</Link>}>
            {m.recentOrders.length === 0 ? <EmptyState icon={Briefcase} title="No orders yet" hint="Orders you create will appear here with fee and net earnings." /> : (
              <div className="overflow-x-auto"><table className="w-full text-left text-sm">
                <thead className="text-xs text-subtle"><tr>{["Order", "Client", "Platform", "Deductions & Net", "Local Payout", "Due", "Status", "Payment"].map((h) => <th key={h} className="pb-2 pr-4 font-medium">{h}</th>)}</tr></thead>
                <tbody className="divide-y">{m.recentOrders.map((o) => {
                  const th = calcBankTakeHome(o.net, o.currency, c, extras.exchangeRates, {
                    withdrawalFeePct: extras.withdrawalFeePct,
                    withdrawalFixedFee: extras.withdrawalFixedFee,
                    fxSpreadPct: extras.fxSpreadPct,
                  });
                  return (
                    <tr key={o.id}>
                      <td className="py-2 pr-4 font-medium">{o.title}</td>
                      <td className="pr-4">{o.client}</td>
                      <td className="pr-4"><BrandName name={o.marketplace} size={22} /></td>
                      <td className="pr-4">
                        <div className="font-medium">{money(o.net, o.currency)}</div>
                        <div className="text-[12px] text-subtle">
                          Gross {money(o.gross, o.currency)}
                          {o.fee > 0 ? ` · Fee −${money(o.fee, o.currency)} (${o.feePct}%)` : " · 0% platform fee"}
                        </div>
                      </td>
                      <td className="pr-4">
                        <div className="font-semibold text-success">{money(th.bankAmount, c)}</div>
                        <div className="text-[12px] text-subtle">
                          {th.withdrawalFee > 0 ? `−${money(th.withdrawalFee, o.currency)} payout` : "0 payout fee"}
                          {o.currency !== c ? ` · FX ${th.effectiveFxRate}${extras.fxSpreadPct > 0 ? ` (−${extras.fxSpreadPct}% cut)` : ""}` : ""}
                        </div>
                      </td>
                      <td className="pr-4">{o.dueDate ? format(parseISO(o.dueDate), "MMM d") : "—"}</td>
                      <td className="pr-4"><Badge tone={tone(o.delivery)}>{o.delivery}</Badge></td>
                      <td><Badge tone={tone(o.payment)}>{o.payment}</Badge></td>
                    </tr>
                  );
                })}</tbody>
              </table></div>
            )}
          </Section>
        );

      case "bottom_lists":
        return (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Section title="Upcoming tasks">
              {m.upcomingTasks.length === 0 ? <EmptyState icon={CheckSquare} title="Nothing upcoming" /> : <ul className="space-y-2">{m.upcomingTasks.map((t) => <li key={t.id} className="flex justify-between text-sm"><span className="truncate">{t.title}</span><span className="ml-2 text-xs text-subtle">{format(parseISO(t.due!), "MMM d")}</span></li>)}</ul>}
            </Section>
            <Section title="Overdue tasks">
              {m.overdueTasks.length === 0 ? <EmptyState icon={CheckSquare} title="No overdue tasks" /> : <ul className="space-y-2">{m.overdueTasks.slice(0, 5).map((t) => <li key={t.id} className="flex justify-between text-sm"><span className="truncate">{t.title}</span><span className="ml-2 text-xs text-danger">{format(parseISO(t.due!), "MMM d")}</span></li>)}</ul>}
            </Section>
            <Section title="Recent notes">
              {m.recentNotes.length === 0 ? <EmptyState icon={StickyNote} title="No notes yet" /> : <ul className="space-y-2">{m.recentNotes.map((n) => <li key={n.id} className="truncate text-sm">{n.title || "Untitled"}</li>)}</ul>}
            </Section>
            <Section title="Upcoming renewals (14 days)">
              {m.renewals.length === 0 ? <EmptyState icon={CreditCard} title="No renewals soon" /> : <ul className="space-y-2">{m.renewals.map((s) => <li key={s.id} className="flex items-center justify-between gap-2 text-sm"><BrandName name={s.name} size={24} /><span className="text-xs text-subtle">{format(parseISO(s.nextBilling), "MMM d")} · {money(s.amount, s.currency)}</span></li>)}</ul>}
            </Section>
          </div>
        );
    }
  };

  return (
    <div className="stagger space-y-6">
      <section className="relative overflow-hidden rounded-3xl p-6 text-white shadow-lift md:p-8" style={{ backgroundImage: "url(/bg/hero-waves.svg)", backgroundSize: "cover", backgroundPosition: "center" }}>
        <div className="pointer-events-none absolute -right-10 top-4 hidden h-40 w-40 animate-floaty rounded-full bg-[hsl(var(--accent))] opacity-90 blur-[1px] md:block" style={{ boxShadow: "0 0 80px 20px hsl(var(--accent) / .45)" }} />
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-white/70">{format(new Date(), "EEEE, MMMM d, yyyy")}</p>
            <h2 className="font-display mt-1 text-3xl font-extrabold tracking-tight md:text-4xl">{greet}{data.settings.name ? `, ${data.settings.name}` : ""}</h2>
            <p className="mt-2 max-w-xl text-sm text-white/80">{summary}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[["/orders?new=1", "New order", Briefcase], ["/income?new=1", "Add income", TrendingUp], ["/tasks?new=1", "New task", CheckSquare]].map(([to, l, I]) => {
              const Ic = I as React.ElementType;
              return <Link key={to as string} to={to as string} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 text-sm font-semibold backdrop-blur transition hover:-translate-y-px hover:bg-white/20"><Ic className="h-4 w-4" />{l as string}</Link>;
            })}
          </div>
        </div>
        <form className="relative z-10 mt-6 flex items-center gap-2 rounded-2xl border border-white/20 bg-white/10 p-2 pl-4 backdrop-blur-md transition focus-within:border-white/50 focus-within:bg-white/20" onSubmit={(e) => { e.preventDefault(); if (cmd.trim()) navigate("/assistant", { state: { prompt: cmd.trim() } }); }}>
          <Sparkles className="h-5 w-5 shrink-0 text-[hsl(var(--accent))]" />
          <input value={cmd} onChange={(e) => setCmd(e.target.value)} maxLength={1000} aria-label="AI command" placeholder='Try: "Received $500 from Upwork, renewed Figma for $15, remind me to submit the project tomorrow"' className="h-10 min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-white/60" />
          <div className="[&_button]:border-white/25 [&_button]:bg-white/15 [&_button]:text-white [&_button:hover]:bg-white/25 [&_button:hover]:text-white"><VoiceButton v={v} lang={lang} /></div>
          <Button size="sm" variant="accent" type="submit" disabled={!cmd.trim()} className="h-9 rounded-xl px-4">Ask AI</Button>
        </form>
      </section>
      <Modal open={v.state !== "idle"} onOpenChange={(o) => !o && v.cancel()} title="Voice command" description="Speak, review the transcript, then send it to the AI assistant.">
        <VoicePanel v={v} lang={lang} onSubmit={(t) => navigate("/assistant", { state: { prompt: t, source: "voice" } })} />
      </Modal>

      {!data.settings.name && !showOnboarding && (
        <NamePrompt onSave={(n) => { setSettings({ name: n }); toast.success("Welcome, " + n); }} />
      )}

      <WeeklySummary />

      {showOnboarding && (
        <Card className="p-4 sm:p-5 border-primary/25 bg-primary-soft/25">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="font-display text-sm font-bold">Getting started checklist</h3>
              <p className="text-xs text-subtle">{completedSteps} of {onboardingSteps.length} completed</p>
            </div>
            <div className="flex items-center gap-3">
              <button type="button" aria-expanded={checklistOpen} onClick={() => setChecklistOpen((o) => !o)} className="text-xs font-semibold text-primary hover:underline">{checklistOpen ? "Hide steps" : "Show steps"}</button>
              <div className="h-2 w-28 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(completedSteps / onboardingSteps.length) * 100}%` }} />
              </div>
              <button
                type="button"
                aria-label="Dismiss checklist"
                className="text-subtle hover:text-fg"
                onClick={() => { localStorage.setItem(ONBOARDING_KEY, "1"); setOnboardingDismissed(true); }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          {checklistOpen && !data.settings.name && <div className="mb-2"><NamePrompt onSave={(n) => { setSettings({ name: n }); toast.success("Welcome, " + n); }} /></div>}
          <div className={cn("grid gap-2 sm:grid-cols-2", !checklistOpen && "hidden")}>
            {onboardingSteps.map((step) => (
              <div key={step.id} className={cn("flex items-center justify-between gap-2 rounded-xl border bg-surface px-3 py-2.5 text-xs", step.done && "opacity-75")}>
                <span className="flex min-w-0 items-center gap-2">
                  {step.done ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" /> : <Circle className="h-4 w-4 shrink-0 text-subtle" />}
                  <span className={cn("font-medium", step.done && "line-through text-subtle")}>{step.label}</span>
                </span>
                {!step.done && (
                  step.to ? (
                    <Link to={step.to} className="shrink-0 font-semibold text-primary hover:underline">{step.cta}</Link>
                  ) : (
                    <button type="button" onClick={() => setGoalModal(true)} className="shrink-0 font-semibold text-primary hover:underline">{step.cta}</button>
                  )
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-subtle">
          {customizing ? "Drag widgets to reorder, or toggle visibility." : ""}
        </span>
        <div className="flex items-center gap-2 ml-auto">
          {customizing && (
            <Button size="sm" variant="ghost" onClick={() => { saveLayout({ order: DEFAULT_WIDGETS.map((w) => w.id), hidden: [] }); toast.success("Dashboard layout reset"); }}>
              <RotateCcw className="h-3.5 w-3.5" />Reset layout
            </Button>
          )}
          <Button size="sm" variant={customizing ? "primary" : "outline"} onClick={() => setCustomizing((x) => !x)}>
            <SlidersHorizontal className="h-3.5 w-3.5" />{customizing ? "Done customizing" : "Customize widgets"}
          </Button>
        </div>
      </div>

      {layout.order.map((id, idx) => {
        const isHidden = layout.hidden.includes(id);
        if (isHidden && !customizing) return null;
        const meta = DEFAULT_WIDGETS.find((w) => w.id === id)!;
        return (
          <div
            key={id}
            draggable={customizing}
            onDragStart={() => customizing && setDragId(id)}
            onDragOver={(e) => { if (customizing) e.preventDefault(); }}
            onDrop={() => {
              if (!customizing || !dragId || dragId === id) return;
              const next = [...layout.order];
              const from = next.indexOf(dragId);
              const to = next.indexOf(id);
              next.splice(from, 1);
              next.splice(to, 0, dragId);
              saveLayout({ ...layout, order: next });
              setDragId(null);
            }}
            className={cn(
              customizing && "rounded-2xl border border-dashed border-primary/40 p-3 transition",
              isHidden && "opacity-45",
            )}
          >
            {customizing && (
              <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-primary cursor-grab">
                  <GripVertical className="h-4 w-4" />{meta.label}
                </span>
                <div className="flex items-center gap-1">
                  <Button size="iconSm" variant="ghost" disabled={idx === 0} onClick={() => moveWidget(id, -1)} aria-label="Move widget up"><ArrowUp className="h-3.5 w-3.5" /></Button>
                  <Button size="iconSm" variant="ghost" disabled={idx === layout.order.length - 1} onClick={() => moveWidget(id, 1)} aria-label="Move widget down"><ArrowDown className="h-3.5 w-3.5" /></Button>
                  <Button size="sm" variant="ghost" onClick={() => toggleWidget(id)}>
                    {isHidden ? <><Eye className="h-3.5 w-3.5" />Show</> : <><EyeOff className="h-3.5 w-3.5" />Hide</>}
                  </Button>
                </div>
              </div>
            )}
            {!isHidden && renderWidget(id)}
          </div>
        );
      })}

      <Modal open={goalModal} onOpenChange={setGoalModal} title="Monthly profit / revenue target" description="Track your daily pace against your target on the forecast chart.">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const valNum = Math.max(0, Number(goalInput) || 0);
            setGoals(valNum, extras.monthlyHoursGoal);
            setGoalModal(false);
            toast.success("Monthly goal updated");
          }}
        >
          <Input type="number" min="0" step="1" placeholder={`Target in ${c}`} value={goalInput} onChange={(e) => setGoalInput(e.target.value)} autoFocus />
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={() => setGoalModal(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Save target</Button>
          </div>
        </form>
      </Modal>

      {!cloudEnabled && (
        <div className="flex items-center justify-end gap-2 pt-2 text-xs text-subtle">
          <Inbox className="h-3.5 w-3.5" /> Local mode testing aid:
          <button className="underline hover:text-fg" onClick={loadSample}>Load sample data</button>
          {hasData && <button className="underline hover:text-danger" onClick={clearAll}>Clear all data</button>}
        </div>
      )}
    </div>
  );
}

function NamePrompt({ onSave }: { onSave: (n: string) => void }) {
  const [v, setV] = useState("");
  return (
    <form className="flex flex-wrap items-center gap-2 rounded-2xl border border-primary/20 bg-primary-soft px-4 py-3" onSubmit={(e) => { e.preventDefault(); if (v.trim()) onSave(v.trim()); }}>
      <span className="text-sm">What should we call you?</span>
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder="Your name" className={cn(ctl, "h-9")} />
      <Button size="sm" variant="primary" type="submit" disabled={!v.trim()}>Save</Button>
    </form>
  );
}
