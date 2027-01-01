import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BarChart3, Banknote, Download, Printer, Repeat, Sparkles, Trophy, TrendingUp, Users } from "lucide-react";
import { FaWhatsapp } from "react-icons/fa6";
import { AreaGlow, GradientBars } from "@/components/charts/charts";
import { BrandName } from "@/components/ui/BrandIcon";
import { toast } from "sonner";
import { Button, Card, EmptyState, Input, Segmented } from "@/components/ui/primitives";
import { Section, Stat } from "@/components/dashboard/widgets";
import { BarList, StatCard } from "@/components/finance/parts";
import { useStore } from "@/store/store";
import { computeInsights, insightsCsv, presetRange, type Preset } from "@/store/insights";
import { useExtras } from "@/lib/workspaceExtras";
import { buildWeeklyDigest } from "@/lib/digest";
import { generateCoachTips } from "@/lib/smartAI";
import { Badge } from "@/components/ui/primitives";
import { printTaxSummaryPdf } from "@/lib/taxReport";
import { digestWhatsAppMessage, openWhatsApp } from "@/lib/whatsapp";
import { downloadFile, toCsv } from "@/lib/csv";
import { money } from "@/lib/utils";
import { EXPORTS, exportCollection, stamp } from "@/lib/exportData";

const PRESETS: [Preset, string][] = [["month", "This month"], ["30d", "Last 30 days"], ["quarter", "This quarter"], ["year", "This year"], ["12m", "Last 12 months"], ["custom", "Custom"]];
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
  const coachTips = useMemo(() => generateCoachTips(data, extras).slice(0, 3), [data, extras]);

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
    <div className="stagger space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Segmented id="insights-period" value={preset} onChange={setPreset} options={PRESETS} />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="primary" onClick={() => { const d = buildWeeklyDigest(data, extras); nav("/assistant", { state: { prompt: d.prompt } }); }}><Sparkles className="h-4 w-4" />Weekly Digest</Button>
          <Button size="sm" onClick={() => openWhatsApp(extras.whatsappPhone, digestWhatsAppMessage(buildWeeklyDigest(data, extras)))}><FaWhatsapp className="h-4 w-4 text-[#25D366]" />WhatsApp Digest</Button>
          <details className="relative">
            <summary className="inline-flex h-9 cursor-pointer list-none items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-fg hover:bg-muted">
              <Download className="h-4 w-4" />Export
            </summary>
            <div className="absolute right-0 z-30 mt-1.5 w-48 space-y-1 rounded-xl border border-border bg-surface p-2 shadow-lg">
              <Button size="sm" variant="ghost" className="w-full justify-start" onClick={() => exportReport("monthly")}><Download className="h-4 w-4" />Monthly CSV</Button>
              <Button size="sm" variant="ghost" className="w-full justify-start" onClick={() => exportReport("marketplaces")}><Download className="h-4 w-4" />Marketplaces CSV</Button>
              <Button size="sm" variant="ghost" className="w-full justify-start" onClick={exportTransactions}><Download className="h-4 w-4" />Transactions CSV</Button>
              <Button size="sm" variant="ghost" className="w-full justify-start" onClick={() => { if (!printTaxSummaryPdf(data, extras, new Date().getFullYear())) toast.error("Allow popups to print PDF"); }}><Printer className="h-4 w-4" />Tax PDF</Button>
            </div>
          </details>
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

      {coachTips.length > 0 && (
        <Section title="Weekly Business Coach">
          <div className="grid gap-3 md:grid-cols-3">
            {coachTips.map((tip) => (
              <div
                key={tip.id}
                className="flex flex-col justify-between rounded-xl border border-border/70 bg-muted/25 p-4 space-y-2"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold">{tip.title}</p>
                    <Badge tone={tip.severity === "risk" ? "danger" : tip.severity === "warn" ? "warn" : tip.severity === "win" ? "success" : "primary"}>{tip.badge}</Badge>
                  </div>
                  <p className="text-xs leading-relaxed text-subtle">{tip.detail}</p>
                </div>
                <button type="button" className="w-fit text-xs font-semibold text-primary hover:underline" onClick={() => nav(tip.actionTo)}>
                  {tip.actionLabel} →
                </button>
              </div>
            ))}
          </div>
        </Section>
      )}

      {ins.empty ? <Card><EmptyState icon={BarChart3} title="No data in this period" hint="Add orders, income or expenses, or pick a wider date range." /></Card> : (<>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Income" value={ins.income} prev={ins.incomeP} currency={c} icon={TrendingUp} accent="hsl(var(--success))" series={ins.months.map((x: any) => x.income)} />
          <Stat label="Expenses" value={ins.spend} prev={ins.spendP} currency={c} invert icon={Banknote} accent="hsl(var(--danger))" series={ins.months.map((x: any) => x.expense)} />
          <Stat label="Net profit" value={ins.profit} prev={ins.profitP} currency={c} icon={Trophy} accent="hsl(var(--primary))" series={ins.months.map((x: any) => x.profit)} />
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
          <Section title="Income vs expenses by month"><GradientBars data={ins.months} xKey="label" currency={c} height={250}
            series={[{ key: "income", name: "Income", color: "hsl(var(--primary))" }, { key: "expense", name: "Expenses", color: "hsl(var(--accent))" }]} /></Section>
          <Section title="Business profit trend"><AreaGlow data={ins.months} xKey="label" currency={c} height={250} series={[{ key: "profit", name: "Profit", color: "hsl(var(--success))" }]} /></Section>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <BarList title="Net earnings by marketplace" items={ins.marketplaces.map((m) => ({ name: m.name, value: m.net }))} currency={c} empty="No orders in this period" />
          <BarList title="Expenses by category" items={ins.expenseByCategory} currency={c} empty="No expenses in this period" />
          <BarList title="Subscriptions by category (monthly)" items={ins.subByCategory} currency={c} empty="No active subscriptions" />
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Section title="Client insights" className="lg:col-span-1">
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border bg-muted/30 p-3">
                  <p className="flex items-center gap-1.5 text-xs text-subtle"><Repeat className="h-3.5 w-3.5 text-primary" />Repeat-client rate</p>
                  <p className="mt-1 font-display text-2xl font-bold text-primary">{ins.clientInsights.repeatRate.toFixed(0)}%</p>
                  <p className="text-[12px] text-subtle">{ins.clientInsights.repeatClients} of {ins.clientInsights.totalOrderClients} client(s)</p>
                </div>
                <div className="rounded-xl border bg-muted/30 p-3">
                  <p className="flex items-center gap-1.5 text-xs text-subtle"><Users className="h-3.5 w-3.5 text-success" />Top client</p>
                  <p className="mt-1 truncate font-display text-base font-bold">{ins.clientInsights.topClients[0]?.name ?? "—"}</p>
                  <p className="text-[12px] text-subtle">
                    {ins.clientInsights.topClients[0]
                      ? `${money(ins.clientInsights.topClients[0].net, c)} (${ins.clientInsights.topShare.toFixed(0)}% share)`
                      : "No orders"}
                  </p>
                </div>
              </div>
              {ins.clientInsights.dormantClients > 0 && (
                <p className="rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-xs text-warn">
                  {ins.clientInsights.dormantClients} repeat client{ins.clientInsights.dormantClients === 1 ? " hasn't" : "s haven't"} ordered in 60+ days — good time for a check-in.
                </p>
              )}
              {ins.clientInsights.topClients.length === 0 ? (
                <EmptyState icon={Users} title="No client orders yet" />
              ) : (
                <ul className="divide-y text-sm">
                  {ins.clientInsights.topClients.map((cl) => (
                    <li key={cl.name} className="flex items-center justify-between gap-2 py-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{cl.name}</p>
                        <p className="text-xs text-subtle">{cl.orders} order{cl.orders === 1 ? "" : "s"} · {cl.sharePct.toFixed(0)}% of net</p>
                      </div>
                      <span className="shrink-0 font-semibold text-success">{money(cl.net, c)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Section>

          <Section title="Marketplace AOV & fee impact" className="lg:col-span-2">
            {ins.marketplaces.length === 0 ? <EmptyState icon={BarChart3} title="No orders in this period" /> : (
              <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm">
                <thead className="text-xs text-subtle"><tr>{["Marketplace", "Orders", "Avg Order (AOV)", "Gross", "Fee Impact", "Net"].map((h, i) => <th key={h} className={"pb-2 font-medium " + (i ? "pl-4 text-right" : "")}>{h}</th>)}</tr></thead>
                <tbody className="divide-y">{ins.marketplaces.map((m) => (
                  <tr key={m.name}><td className="py-2.5 font-medium"><BrandName name={m.name} size={24} /></td><td className="pl-4 text-right">{m.orders}</td><td className="pl-4 text-right font-medium">{money(m.aov, c)}</td><td className="pl-4 text-right">{money(m.gross, c)}</td>
                    <td className="pl-4 text-right text-warn">−{money(m.fees, c)} <span className="text-xs">({m.feePct.toFixed(1)}%)</span></td><td className="pl-4 text-right font-medium text-success">{money(m.net, c)}</td></tr>))}</tbody>
              </table></div>)}
          </Section>
        </div>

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
