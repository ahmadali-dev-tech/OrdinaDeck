import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3, Download, MessageCircle, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, EmptyState, Input } from "@/components/ui/primitives";
import { Section, Stat } from "@/components/dashboard/widgets";
import { BarList, StatCard } from "@/components/finance/parts";
import { useStore } from "@/store/store";
import { computeInsights, insightsCsv, presetRange, type Preset } from "@/store/insights";
import { useExtras } from "@/lib/workspaceExtras";
import { buildWeeklyDigest } from "@/lib/digest";
import { digestWhatsAppMessage, openWhatsApp } from "@/lib/whatsapp";
import { downloadFile, toCsv } from "@/lib/csv";
import { money } from "@/lib/utils";
import { EXPORTS, exportCollection, stamp } from "@/lib/exportData";

const PRESETS: [Preset, string][] = [["month", "This month"], ["30d", "Last 30 days"], ["quarter", "This quarter"], ["year", "This year"], ["12m", "Last 12 months"], ["custom", "Custom"]];
const tip = { contentStyle: { background: "hsl(var(--surface))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 } };
const MAX_DAYS = 3660;

export default function Insights() {
  const { data } = useStore();
  const { extras } = useExtras();
  const nav = useNavigate();
  const [preset, setPreset] = useState<Preset>("12m");
  const [custom, setCustom] = useState(presetRange("year"));
  const range = preset === "custom" ? custom : presetRange(preset);
  const invalid = !range.from || !range.to || range.from > range.to || (new Date(range.to).getTime() - new Date(range.from).getTime()) / 864e5 > MAX_DAYS;
  const safe = invalid ? presetRange("12m") : range;
  const ins = useMemo(
    () => computeInsights(data, safe, { useConversion: extras.useConversion, exchangeRates: extras.exchangeRates, taxRatePct: extras.taxRatePct, timeLogs: extras.timeLogs, orderPayments: extras.orderPayments }),
    [data, safe.from, safe.to, extras.useConversion, extras.exchangeRates, extras.taxRatePct, extras.timeLogs, extras.orderPayments] // eslint-disable-line
  );
  const c = ins.currency;
  const growthLast = ins.months.length > 1 ? ins.months[ins.months.length - 1].growth : null;

  function exportReport(kind: "monthly" | "marketplaces") {
    const { headers, rows } = insightsCsv(ins)[kind];
    if (!rows.length) return toast.error("Nothing to export for this period");
    downloadFile(`ordinadeck-${kind}-${safe.from}_to_${safe.to}.csv`, toCsv(headers, rows)); toast.success("CSV downloaded");
  }
  function exportTransactions() {
    const rows = [
      ...data.income.filter((i) => i.date.slice(0, 10) >= safe.from && i.date.slice(0, 10) <= safe.to).map((i) => [i.date, "Income", i.source || i.category, i.marketplace, i.currency, i.amount, i.notes]),
      ...data.expenses.filter((e) => e.date.slice(0, 10) >= safe.from && e.date.slice(0, 10) <= safe.to).map((e) => [e.date, "Expense", e.category, e.method, e.currency, -e.amount, e.notes]),
    ].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    if (!rows.length) return toast.error("No transactions in this period");
    downloadFile(`ordinadeck-transactions-${safe.from}_to_${safe.to}.csv`, toCsv(["Date", "Type", "Description", "Marketplace / method", "Currency", "Amount (expenses negative)", "Notes"], rows)); toast.success("CSV downloaded");
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex max-w-full flex-wrap gap-1 rounded-md border bg-surface p-0.5" role="tablist" aria-label="Report period">
          {PRESETS.map(([p, l]) => (
            <button key={p} role="tab" aria-selected={p === preset} onClick={() => setPreset(p)}
              className={"rounded px-3 py-1 text-xs font-medium " + (p === preset ? "bg-primary text-primary-fg" : "text-subtle hover:text-fg")}>{l}</button>))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="primary" onClick={() => { const d = buildWeeklyDigest(data, extras); nav("/assistant", { state: { prompt: d.prompt } }); }}><Sparkles className="h-4 w-4" />Weekly Digest</Button>
          <Button size="sm" onClick={() => openWhatsApp(extras.whatsappPhone, digestWhatsAppMessage(buildWeeklyDigest(data, extras)))}><MessageCircle className="h-4 w-4 text-success" />WhatsApp Digest</Button>
          <Button size="sm" onClick={() => exportReport("monthly")}><Download className="h-4 w-4" />Monthly</Button>
          <Button size="sm" onClick={() => exportReport("marketplaces")}><Download className="h-4 w-4" />Marketplaces</Button>
          <Button size="sm" onClick={exportTransactions}><Download className="h-4 w-4" />Transactions</Button>
        </div>
      </div>
      {preset === "custom" && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-2">From<Input type="date" className="w-40" value={custom.from} max={custom.to || undefined} onChange={(e) => setCustom({ ...custom, from: e.target.value })} /></label>
          <label className="flex items-center gap-2">To<Input type="date" className="w-40" value={custom.to} min={custom.from || undefined} onChange={(e) => setCustom({ ...custom, to: e.target.value })} /></label>
          {invalid && <span role="alert" className="text-xs text-danger">Choose a valid range (start before end, at most 10 years). Showing the last 12 months meanwhile.</span>}
        </div>
      )}
      <p className="text-xs text-subtle">Showing {safe.from} to {safe.to} in {c}{extras.useConversion ? " (multi-currency converted)" : ""}. Comparisons use the previous period of equal length ({ins.prev.from} to {ins.prev.to}).</p>
      {ins.excluded > 0 && <p className="text-xs text-subtle">{ins.excluded} record(s) in other currencies are excluded from these figures.</p>}

      {ins.empty ? <Card><EmptyState icon={BarChart3} title="No data in this period" hint="Add orders, income or expenses, or pick a wider date range." /></Card> : (<>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Income" value={ins.income} prev={ins.incomeP} currency={c} />
          <Stat label="Expenses" value={ins.spend} prev={ins.spendP} currency={c} invert />
          <Stat label="Net profit" value={ins.profit} prev={ins.profitP} currency={c} />
          <StatCard label="Platform fees paid" value={money(ins.fees, c)} sub={ins.gross ? `${((ins.fees / ins.gross) * 100).toFixed(1)}% of ${money(ins.gross, c)} gross orders` : "No orders in this period"} tone="text-warn" />
          <StatCard label="Highest earning platform" value={ins.topPlatform?.name ?? "—"} sub={ins.topPlatform ? money(ins.topPlatform.value, c) + " income" : "No income yet"} />
          <StatCard label="Latest monthly income growth" value={growthLast === null ? "—" : `${growthLast >= 0 ? "+" : "−"}${Math.abs(growthLast).toFixed(1)}%`} sub="Last month in range vs the month before" tone={growthLast === null ? "" : growthLast >= 0 ? "text-success" : "text-danger"} />
          <StatCard label="Effective hourly rate" value={ins.hourlyRate !== null ? `${money(ins.hourlyRate, c)}/hr` : "—"} sub={ins.totalHours > 0 ? `${ins.totalHours.toFixed(1)} hrs tracked in period` : "Track time on tasks or orders"} tone="text-primary" />
          {extras.taxRatePct > 0 ? (
            <StatCard label={`Est. tax set-aside (${extras.taxRatePct}%)`} value={money(ins.taxEstimate, c)} sub={`After-tax profit: ${money(ins.afterTaxProfit, c)}`} tone="text-warn" />
          ) : (
            <StatCard label="Subscription spending" value={money(ins.subMonthly, c) + " / mo"} sub={`${money(ins.subAnnual, c)} / year · ${ins.activeSubs} active`} />
          )}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="Income vs expenses by month"><div className="h-60"><ResponsiveContainer><BarChart data={ins.months} barGap={2}>
            <CartesianGrid vertical={false} stroke="hsl(var(--border))" /><XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} /><YAxis tickLine={false} axisLine={false} fontSize={11} width={48} />
            <Tooltip {...tip} cursor={false} formatter={(v: number) => money(v, c)} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="income" name="Income" fill="hsl(var(--success))" radius={[3, 3, 0, 0]} /><Bar dataKey="expense" name="Expenses" fill="hsl(var(--danger))" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div></Section>
          <Section title="Business profit trend"><div className="h-60"><ResponsiveContainer><LineChart data={ins.months}>
            <CartesianGrid vertical={false} stroke="hsl(var(--border))" /><XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} /><YAxis tickLine={false} axisLine={false} fontSize={11} width={48} />
            <Tooltip {...tip} cursor={false} formatter={(v: number) => money(v, c)} /><Line type="monotone" dataKey="profit" name="Profit" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 3 }} /></LineChart></ResponsiveContainer></div></Section>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <BarList title="Net earnings by marketplace" items={ins.marketplaces.map((m) => ({ name: m.name, value: m.net }))} currency={c} empty="No orders in this period" />
          <BarList title="Expenses by category" items={ins.expenseByCategory} currency={c} empty="No expenses in this period" />
          <BarList title="Subscriptions by category (monthly)" items={ins.subByCategory} currency={c} empty="No active subscriptions" />
        </div>

        <Section title="Marketplace breakdown">
          {ins.marketplaces.length === 0 ? <EmptyState icon={BarChart3} title="No orders in this period" /> : (
            <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-left text-sm">
              <thead className="text-xs text-subtle"><tr>{["Marketplace", "Orders", "Gross", "Fees", "Net", "Fee %"].map((h, i) => <th key={h} className={"pb-2 font-medium " + (i ? "pl-4 text-right" : "")}>{h}</th>)}</tr></thead>
              <tbody className="divide-y">{ins.marketplaces.map((m) => (
                <tr key={m.name}><td className="py-2 font-medium">{m.name}</td><td className="pl-4 text-right">{m.orders}</td><td className="pl-4 text-right">{money(m.gross, c)}</td>
                  <td className="pl-4 text-right text-warn">{money(m.fees, c)}</td><td className="pl-4 text-right font-medium">{money(m.net, c)}</td><td className="pl-4 text-right">{m.feePct.toFixed(1)}%</td></tr>))}</tbody>
            </table></div>)}
        </Section>

        <Section title="Monthly summary">
          <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-left text-sm">
            <thead className="text-xs text-subtle"><tr>{["Month", "Income", "Expenses", "Profit", "Income growth"].map((h, i) => <th key={h} className={"pb-2 font-medium " + (i ? "pl-4 text-right" : "")}>{h}</th>)}</tr></thead>
            <tbody className="divide-y">{ins.months.map((m) => (
              <tr key={m.key}><td className="py-2 font-medium">{m.label}</td><td className="pl-4 text-right">{money(m.income, c)}</td><td className="pl-4 text-right">{money(m.expense, c)}</td>
                <td className={"pl-4 text-right font-medium " + (m.profit < 0 ? "text-danger" : "")}>{money(m.profit, c)}</td>
                <td className="pl-4 text-right text-subtle">{m.growth === null ? "—" : `${m.growth >= 0 ? "+" : "−"}${Math.abs(m.growth).toFixed(1)}%`}</td></tr>))}</tbody>
          </table></div>
        </Section>
      </>)}
      <p className="text-xs text-subtle">Full records (orders, tasks, notes and more) can be exported from Settings → Data export. {Object.keys(EXPORTS).length} CSV types available. <button className="underline hover:text-fg" onClick={() => { const n = exportCollection("orders", data); toast.success(`Exported ${n} order(s) · ${stamp()}`); }}>Export all orders</button></p>
    </div>
  );
}
