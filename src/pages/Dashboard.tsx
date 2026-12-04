import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { format, getDaysInMonth, parseISO } from "date-fns";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Sparkles, BarChart3, Briefcase, CheckSquare, CreditCard, Inbox, StickyNote, Wallet } from "lucide-react";
import { Badge, Button, EmptyState } from "@/components/ui/primitives";
import { Section, Stat } from "@/components/dashboard/widgets";
import { useStore } from "@/store/store";
import { compute, type Period } from "@/store/metrics";
import { useExtras } from "@/lib/workspaceExtras";
import { money } from "@/lib/utils";
import { sampleData } from "@/lib/sample";
import type { Data } from "@/store/types";
import { toast } from "sonner";
import { Modal } from "@/components/ui/dialog";
import { VoiceButton, VoicePanel } from "@/components/ai/Voice";
import { useVoice } from "@/lib/useVoice";
import { cloudEnabled } from "@/lib/supabase";

const PERIODS: Period[] = ["week", "month", "quarter", "year"];
const COLORS = ["hsl(var(--primary))", "hsl(var(--success))", "hsl(var(--warn))", "hsl(var(--danger))", "hsl(var(--subtle))"];
const tip = { contentStyle: { background: "hsl(var(--surface))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 } };
const tone = (s: string) => (["completed", "paid"].includes(s) ? "success" : ["cancelled", "unpaid"].includes(s) ? "danger" : s === "active" ? "primary" : "warn") as "success" | "danger" | "primary" | "warn";

export default function Dashboard() {
  const { data, setSettings } = useStore();
  const { extras } = useExtras();
  const navigate = useNavigate();
  const [cmd, setCmd] = useState("");
  const lang = data.settings.voiceLang || "en-US"; const v = useVoice(lang);
  const [period, setPeriod] = useState<Period>("month");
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

  const summary = hasData
    ? `${m.counts.active} active order${m.counts.active === 1 ? "" : "s"}, ${m.overdueTasks.length} overdue task${m.overdueTasks.length === 1 ? "" : "s"}, ${money(m.outstanding, c)} outstanding.`
    : "Your workspace is empty. Add your first order, income or task to get started.";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-subtle">{format(new Date(), "EEEE, MMMM d, yyyy")}</p>
          <h2 className="text-xl font-semibold tracking-tight">{greet}{data.settings.name ? `, ${data.settings.name}` : ""}</h2>
          <p className="mt-0.5 text-sm text-subtle">{summary}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {[["/orders?new=1", "New order"], ["/income?new=1", "Add income"], ["/tasks?new=1", "New task"]].map(([to, l]) => (
            <Link key={to} to={to} className="inline-flex h-8 items-center rounded-md border bg-surface px-3 text-sm font-medium hover:bg-muted">{l}</Link>
          ))}
        </div>
      </div>

      <form className="flex items-center gap-2 rounded-lg border bg-surface p-2 pl-3" onSubmit={(e) => { e.preventDefault(); if (cmd.trim()) navigate("/assistant", { state: { prompt: cmd.trim() } }); }}>
        <Sparkles className="h-4 w-4 shrink-0 text-primary" />
        <input value={cmd} onChange={(e) => setCmd(e.target.value)} maxLength={1000} aria-label="AI command" placeholder='Try: "Received $500 from Upwork, renewed Figma for $15, remind me to submit the project tomorrow"' className="h-8 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-subtle" />
        <VoiceButton v={v} lang={lang} />
        <Button size="sm" variant="primary" type="submit" disabled={!cmd.trim()}>Ask AI</Button>
      </form>
      <Modal open={v.state !== "idle"} onOpenChange={(o) => !o && v.cancel()} title="Voice command" description="Speak, review the transcript, then send it to the AI assistant.">
        <VoicePanel v={v} lang={lang} onSubmit={(t) => navigate("/assistant", { state: { prompt: t, source: "voice" } })} />
      </Modal>

      {!data.settings.name && (
        <NamePrompt onSave={(n) => { setSettings({ name: n }); toast.success("Welcome, " + n); }} />
      )}

      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Financial overview</h2>
        <div className="inline-flex rounded-md border bg-surface p-0.5" role="tablist">
          {PERIODS.map((p) => (
            <button key={p} role="tab" aria-selected={p === period} onClick={() => setPeriod(p)}
              className={"rounded px-3 py-1 text-xs font-medium capitalize " + (p === period ? "bg-primary text-primary-fg" : "text-subtle hover:text-fg")}>{p}</button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Total earnings" value={m.earn} prev={m.earnP} currency={c} />
        <Stat label="Total expenses" value={m.spend} prev={m.spendP} currency={c} invert />
        <Stat label="Net profit" value={m.profit} prev={m.profitP} currency={c} />
        <Stat label="Outstanding payments" value={m.outstanding} prev={0} currency={c} noCompare />
        <Stat label="Monthly subscriptions" value={m.subMonthly} prev={0} currency={c} noCompare />
      </div>
      {extras.taxRatePct > 0 && (
        <p className="text-xs text-subtle">
          Estimated tax set-aside ({extras.taxRatePct}%): <span className="font-medium text-warn">{money(m.taxEstimate, c)}</span> · After-tax profit: <span className="font-medium text-success">{money(m.afterTaxProfit, c)}</span>
        </p>
      )}
      {m.otherCurrency > 0 && <p className="text-xs text-subtle">{m.otherCurrency} transaction(s) in other currencies are excluded from totals until currency conversion is enabled in Settings.</p>}

            {(extras.monthlyRevenueGoal > 0 || extras.monthlyHoursGoal > 0) && (() => {
        const now = new Date();
        const daysLeft = Math.max(1, getDaysInMonth(now) - now.getDate() + 1);
        const revPct = extras.monthlyRevenueGoal > 0 ? Math.min(100, (m.monthEarn / extras.monthlyRevenueGoal) * 100) : 0;
        const hrsPct = extras.monthlyHoursGoal > 0 ? Math.min(100, (m.monthHours / extras.monthlyHoursGoal) * 100) : 0;
        const revNeed = Math.max(0, extras.monthlyRevenueGoal - m.monthEarn);
        const hrsNeed = Math.max(0, extras.monthlyHoursGoal - m.monthHours);
        return (
          <div className="grid gap-3 sm:grid-cols-2">
            {extras.monthlyRevenueGoal > 0 && (
              <div className="rounded-lg border bg-surface p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-subtle">Monthly revenue goal</span>
                  <span className="font-semibold">{money(m.monthEarn, c)} / {money(extras.monthlyRevenueGoal, c)} ({revPct.toFixed(0)}%)</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${revPct}%` }} /></div>
                <p className="text-[11px] text-subtle">{revNeed === 0 ? "Goal reached this month!" : `${money(revNeed / daysLeft, c)}/day needed across ${daysLeft} remaining day(s)`}</p>
              </div>
            )}
            {extras.monthlyHoursGoal > 0 && (
              <div className="rounded-lg border bg-surface p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-subtle">Monthly billable hours goal</span>
                  <span className="font-semibold">{m.monthHours.toFixed(1)}h / {extras.monthlyHoursGoal}h ({hrsPct.toFixed(0)}%)</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-success transition-all" style={{ width: `${hrsPct}%` }} /></div>
                <p className="text-[11px] text-subtle">{hrsNeed === 0 ? "Hours target reached!" : `${(hrsNeed / daysLeft).toFixed(1)}h/day needed across ${daysLeft} remaining day(s)`}</p>
              </div>
            )}
          </div>
        );
      })()}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[["Active orders", m.counts.active, ""], ["Completed", m.counts.completed, ""], ["Pending payments", m.counts.pendingPay, ""], ["Overdue orders", m.counts.overdue, m.counts.overdue ? "text-danger" : ""]].map(([l, v, cls]) => (
          <div key={l as string} className="rounded-lg border bg-surface px-4 py-3"><p className="text-xs text-subtle">{l}</p><p className={"text-2xl font-semibold " + cls}>{v}</p></div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Section title="Income vs expenses" className="lg:col-span-2">
          <div className="h-60">
            <ResponsiveContainer><BarChart data={m.series} barGap={2}>
              <CartesianGrid vertical={false} stroke="hsl(var(--border))" /><XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} /><YAxis tickLine={false} axisLine={false} fontSize={11} width={44} />
              <Tooltip {...tip} cursor={false} formatter={(v: number) => money(v, c)} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="income" name="Income" fill="hsl(var(--success))" radius={[3, 3, 0, 0]} /><Bar dataKey="expense" name="Expenses" fill="hsl(var(--danger))" radius={[3, 3, 0, 0]} />
            </BarChart></ResponsiveContainer>
          </div>
        </Section>
        <Section title="Earnings by platform">
          {m.platforms.length === 0 ? <EmptyState icon={BarChart3} title="No income in this period" /> : (
            <div className="space-y-3">
              {m.platforms.slice(0, 5).map((p, i) => {
                const max = m.platforms[0].value;
                return (<div key={p.name}><div className="flex justify-between text-xs"><span>{p.name}</span><span className="font-medium">{money(p.value, c)}</span></div>
                  <div className="mt-1 h-1.5 rounded bg-muted"><div className="h-full rounded" style={{ width: `${(p.value / max) * 100}%`, background: COLORS[i % COLORS.length] }} /></div></div>);
              })}
            </div>
          )}
        </Section>
        <Section title="Monthly profit (last 6 months)" className="lg:col-span-2">
          <div className="h-52">
            <ResponsiveContainer><LineChart data={m.monthlyProfit}>
              <CartesianGrid vertical={false} stroke="hsl(var(--border))" /><XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} /><YAxis tickLine={false} axisLine={false} fontSize={11} width={44} />
              <Tooltip {...tip} cursor={false} formatter={(v: number) => money(v, c)} /><Line type="monotone" dataKey="profit" name="Profit" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 3 }} />
            </LineChart></ResponsiveContainer>
          </div>
        </Section>
        <Section title="Recent transactions">
          {m.transactions.length === 0 ? <EmptyState icon={Wallet} title="No transactions yet" /> : (
            <ul className="divide-y">{m.transactions.map((t) => (
              <li key={t.type + t.id} className="flex items-center justify-between py-2 text-sm">
                <div><p className="font-medium">{t.label}</p><p className="text-xs text-subtle">{format(parseISO(t.date), "MMM d")}</p></div>
                <span className={t.type === "income" ? "font-medium text-success" : "font-medium text-danger"}>{t.type === "income" ? "+" : "−"}{money(t.amount, c)}</span>
              </li>))}</ul>
          )}
        </Section>
      </div>

      <Section title="Recent orders" action={<Link to="/orders" className="text-xs text-primary hover:underline">View all</Link>}>
        {m.recentOrders.length === 0 ? <EmptyState icon={Briefcase} title="No orders yet" hint="Orders you create will appear here with fee and net earnings." /> : (
          <div className="overflow-x-auto"><table className="w-full text-left text-sm">
            <thead className="text-xs text-subtle"><tr>{["Order", "Client", "Platform", "Net", "Due", "Status", "Payment"].map((h) => <th key={h} className="pb-2 pr-4 font-medium">{h}</th>)}</tr></thead>
            <tbody className="divide-y">{m.recentOrders.map((o) => (
              <tr key={o.id}><td className="py-2 pr-4 font-medium">{o.title}</td><td className="pr-4">{o.client}</td><td className="pr-4">{o.marketplace}</td>
                <td className="pr-4">{money(o.net, o.currency)}</td><td className="pr-4">{o.dueDate ? format(parseISO(o.dueDate), "MMM d") : "—"}</td>
                <td className="pr-4"><Badge tone={tone(o.delivery)}>{o.delivery}</Badge></td><td><Badge tone={tone(o.payment)}>{o.payment}</Badge></td></tr>))}</tbody>
          </table></div>
        )}
      </Section>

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
          {m.renewals.length === 0 ? <EmptyState icon={CreditCard} title="No renewals soon" /> : <ul className="space-y-2">{m.renewals.map((s) => <li key={s.id} className="flex justify-between text-sm"><span>{s.name}</span><span className="text-xs text-subtle">{format(parseISO(s.nextBilling), "MMM d")} · {money(s.amount, s.currency)}</span></li>)}</ul>}
        </Section>
      </div>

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
    <form className="flex flex-wrap items-center gap-2 rounded-lg border bg-primary-soft px-4 py-3" onSubmit={(e) => { e.preventDefault(); if (v.trim()) onSave(v.trim()); }}>
      <span className="text-sm">What should we call you?</span>
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder="Your name" className="h-8 rounded-md border bg-surface px-3 text-sm" />
      <Button size="sm" variant="primary" type="submit" disabled={!v.trim()}>Save</Button>
    </form>
  );
}
