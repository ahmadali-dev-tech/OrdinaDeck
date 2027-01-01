import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { addMonths, addWeeks, addYears, format, parseISO } from "date-fns";
import { toast } from "sonner";
import { FileText, Pause, Play, Plus, Printer, RefreshCw, Repeat, Trash2, TrendingUp } from "lucide-react";
import { Badge, Button, Card, Checkbox, Input, Segmented } from "@/components/ui/primitives";
import { Modal, modalActions } from "@/components/ui/dialog";
import { Field, sel } from "@/components/ui/form";
import { RecordList, type Col } from "@/components/records/RecordList";
import { IncomeForm, type IncomeValues } from "@/components/finance/forms";
import { BarList, MonthBars, StatCard, groupSum, vsLast } from "@/components/finance/parts";
import { InvoiceModal } from "@/components/orders/InvoiceModal";
import { useStore } from "@/store/store";
import { monthly, monthlySeries, sumMonth } from "@/store/metrics";
import { useExtras, type Retainer } from "@/lib/workspaceExtras";
import { convertAmount } from "@/lib/currency";
import { calcFee, CURRENCIES } from "@/lib/fees";
import { printTaxSummaryPdf } from "@/lib/taxReport";
import { toastUndoDelete } from "@/lib/undo";
import { cn, money } from "@/lib/utils";
import type { Cycle, Income, Order } from "@/store/types";

const advance = (iso: string, c: Cycle) =>
  format({ weekly: addWeeks, monthly: addMonths, quarterly: (d: Date, n: number) => addMonths(d, 3 * n), yearly: addYears }[c](parseISO(iso), 1), "yyyy-MM-dd");

export default function IncomePage() {
  const { data, add, update, remove } = useStore();
  const { extras, addRetainer, updateRetainer, removeRetainer } = useExtras();
  const [params, setParams] = useSearchParams();
  const [form, setForm] = useState<Income | "new" | null>(null);
  const [retModal, setRetModal] = useState(false);
  const [retForm, setRetForm] = useState({
    source: "",
    amount: "",
    currency: data.settings.currency,
    cycle: "monthly" as Cycle,
    nextDate: format(new Date(), "yyyy-MM-dd"),
    marketplace: "Direct",
    autoCreateOrder: true,
  });
  const [taxYear, setTaxYear] = useState(() => new Date().getFullYear());
  const [retInvoice, setRetInvoice] = useState<Order | null>(null);

  const c = data.settings.currency;
  const taxPct = Math.max(0, extras.taxRatePct || 0);
  const opts = useMemo(() => ({ useConversion: extras.useConversion, exchangeRates: extras.exchangeRates }), [extras.useConversion, extras.exchangeRates]);

  useEffect(() => { if (params.get("new")) { setForm("new"); setParams({}, { replace: true }); } }, [params, setParams]);

  const linked = useMemo(() => new Set(data.orders.map((o) => o.incomeId).filter(Boolean)), [data.orders]);
  const s = useMemo(() => {
    const base = opts.useConversion
      ? data.income.map((i) => ({ ...i, amount: convertAmount(i.amount, i.currency, c, opts.exchangeRates) }))
      : data.income.filter((i) => i.currency === c);
    const total = base.reduce((a, i) => a + i.amount, 0);
    const cur = sumMonth(data.income, c, 0, new Date(), opts), prev = sumMonth(data.income, c, 1, new Date(), opts);
    const yearStr = String(taxYear);
    const ytd = base.filter((i) => i.date.startsWith(yearStr)).reduce((a, i) => a + i.amount, 0);
    const ytdTax = (ytd * taxPct) / 100;
    return { cur, prev, total, ytd, ytdTax, avg: base.length ? total / base.length : 0, series: monthlySeries(data.income, c, 6, new Date(), opts), byMp: groupSum(base, (i) => i.marketplace), other: opts.useConversion ? 0 : data.income.length - base.length };
  }, [data.income, c, opts, taxYear, taxPct]);

  const retainerMonthly = useMemo(() =>
    extras.retainers.filter((r) => r.status === "active").reduce((sum, r) => sum + monthly(convertAmount(r.amount, r.currency, c, extras.exchangeRates), r.cycle), 0),
    [extras.retainers, c, extras.exchangeRates]
  );

  const cols: Col<Income>[] = [
    { key: "date", label: "Date", sort: (r) => r.date, render: (r) => format(parseISO(r.date), "MMM d, yyyy") },
    { key: "source", label: "Source", sort: (r) => r.source.toLowerCase(), render: (r) => <div><p className="font-medium">{r.source || "—"}</p>{r.notes && <p className="max-w-[240px] truncate text-xs text-subtle">{r.notes}</p>}</div> },
    { key: "category", label: "Category", render: (r) => r.category },
    { key: "marketplace", label: "Marketplace", render: (r) => r.marketplace || "—" },
    { key: "amount", label: "Amount", sort: (r) => r.amount, render: (r) => <span className="font-medium text-success">{money(r.amount, r.currency)}</span> },
    ...(taxPct > 0
      ? [{
          key: "tax",
          label: `Tax (${taxPct}%)`,
          render: (r: Income) => {
            const taxAmt = (r.amount * taxPct) / 100;
            return (
              <div className="text-xs">
                <span className="font-medium text-warn">{money(taxAmt, r.currency)}</span>
                <p className="text-[12px] text-subtle">Net {money(r.amount - taxAmt, r.currency)}</p>
              </div>
            );
          },
        }]
      : []),
  ];

  function save(v: IncomeValues) {
    if (form && form !== "new") { update("income", form.id, v); toast.success("Income updated"); } else { add("income", v); toast.success("Income added"); }
    setForm(null);
  }

  function recordRetainer(r: Retainer) {
    add("income", { amount: r.amount, currency: r.currency, source: r.source, category: r.category, marketplace: r.marketplace, date: format(new Date(), "yyyy-MM-dd"), notes: `Recurring ${r.cycle} retainer` });
    updateRetainer(r.id, { nextDate: advance(r.nextDate, r.cycle) });
    toast.success(`Recorded ${money(r.amount, r.currency)} from ${r.source}`);
  }

  function createRetainerOrder(r: Retainer) {
    const today = format(new Date(), "yyyy-MM-dd");
    const mp = data.settings.marketplaces.find((m) => m.name === r.marketplace);
    const feePct = mp?.feePct ?? 0;
    const { fee, net } = calcFee(r.amount, feePct);
    const periodLabel = format(parseISO(r.nextDate), "MMM yyyy");
    const payload: Omit<Order, "id"> = {
      title: `${r.source} (${periodLabel})`,
      client: r.source,
      marketplace: r.marketplace || "Direct",
      description: `Recurring ${r.cycle} retainer invoice`,
      gross: r.amount,
      currency: r.currency,
      feePct,
      fee,
      net,
      orderDate: today,
      dueDate: r.nextDate,
      delivery: "active",
      payment: "unpaid",
      notes: `Retainer ID: ${r.id}`,
    };
    const newId = add("orders", payload);
    updateRetainer(r.id, { nextDate: advance(r.nextDate, r.cycle) });
    toast.success(`Created order & invoice for ${r.source}`);
    setRetInvoice({ id: newId, ...payload });
  }

  function saveRetainer(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(retForm.amount);
    if (!retForm.source.trim() || !amt || amt <= 0) return;
    addRetainer({
      source: retForm.source.trim(),
      amount: amt,
      currency: retForm.currency,
      cycle: retForm.cycle,
      nextDate: retForm.nextDate,
      category: "Retainer",
      marketplace: retForm.marketplace,
      status: "active",
      autoCreateOrder: retForm.autoCreateOrder,
    });
    setRetForm({ source: "", amount: "", currency: c, cycle: "monthly", nextDate: format(new Date(), "yyyy-MM-dd"), marketplace: "Direct", autoCreateOrder: true });
    setRetModal(false);
    toast.success("Retainer added");
  }

  const years = [...new Set([new Date().getFullYear(), new Date().getFullYear() - 1, ...data.income.map((i) => Number(i.date.slice(0, 4))).filter((y) => y > 2000)])].sort((a, b) => b - a);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-subtle">Money received from clients, retainers and marketplaces.</p>
        <div className="flex shrink-0 items-center gap-2">
          <details className="relative">
            <summary className="inline-flex h-9 cursor-pointer list-none items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-fg hover:bg-muted">
              More
            </summary>
            <div className="absolute right-0 z-30 mt-1.5 w-56 space-y-2 rounded-xl border border-border bg-surface p-2.5 shadow-lg">
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-xs text-subtle">Tax year</span>
                <select aria-label="Tax report year" className={cn(sel, "h-8 w-24 text-xs")} value={taxYear} onChange={(e) => setTaxYear(Number(e.target.value))}>
                  {years.map((y) => <option key={y} value={y}>{y}</option>)}
                </select>
              </div>
              <Button size="sm" className="w-full justify-start" onClick={() => { if (!printTaxSummaryPdf(data, extras, taxYear)) toast.error("Allow popups to print PDF"); }}>
                <Printer className="h-4 w-4" />Tax Report PDF
              </Button>
              <Button size="sm" className="w-full justify-start" onClick={() => setRetModal(true)}>
                <Repeat className="h-4 w-4" />Add retainer
              </Button>
            </div>
          </details>
          <Button variant="primary" size="sm" className="shrink-0 whitespace-nowrap" onClick={() => setForm("new")}><Plus className="h-4 w-4 shrink-0" />Add income</Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard label="This month" value={money(s.cur, c)} sub={vsLast(s.cur, s.prev)} tone="text-success" />
        <StatCard label="Last month" value={money(s.prev, c)} />
        <StatCard label={`Tax reserve (${taxYear} · ${taxPct}%)`} value={money(s.ytdTax, c)} sub={taxPct > 0 ? `After-tax ${taxYear}: ${money(s.ytd - s.ytdTax, c)}` : "Set tax % in Settings"} tone="text-warn" />
        <StatCard label="Recurring retainers / mo" value={money(retainerMonthly, c)} sub={`${extras.retainers.filter((r) => r.status === "active").length} active retainer(s)`} />
      </div>
      {taxPct === 0 && (
        <p className="text-xs text-subtle">
          Tip: Set your estimated tax percentage in <Link to="/settings" className="text-primary underline">Settings</Link> to see the tax reserve deducted per payment automatically.
        </p>
      )}
      {s.other > 0 && <p className="text-xs text-subtle">{s.other} record(s) in other currencies are excluded from these statistics.</p>}

      {extras.retainers.length > 0 && (
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Recurring retainers</h2>
            <span className="text-xs text-subtle">Projected: {money(retainerMonthly, c)} / mo</span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {extras.retainers.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate font-medium">{r.source}</p>
                    <Badge tone={r.status === "active" ? "success" : "muted"}>{r.status}</Badge>
                    {r.autoCreateOrder && <Badge tone="primary">auto-order</Badge>}
                  </div>
                  <p className="text-xs text-subtle">{money(r.amount, r.currency)} / {r.cycle} · Next {format(parseISO(r.nextDate), "MMM d")}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {r.status === "active" && (
                    <>
                      <Button variant="ghost" size="iconSm" className="text-primary" title="Create Order & Invoice now" aria-label="Create order and invoice" onClick={() => createRetainerOrder(r)}>
                        <FileText className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="iconSm" className="text-success" title="Record payment directly" aria-label="Record payment" onClick={() => recordRetainer(r)}>
                        <RefreshCw className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  )}
                  <Button variant="ghost" size="iconSm" title={r.status === "active" ? "Pause" : "Resume"} aria-label={r.status === "active" ? "Pause" : "Resume"}
                    onClick={() => updateRetainer(r.id, { status: r.status === "active" ? "paused" : "active" })}>
                    {r.status === "active" ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  </Button>
                  <Button variant="ghost" size="iconSm" className="text-danger" aria-label="Delete retainer" onClick={() => { removeRetainer(r.id); toast.success("Retainer removed"); }}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2"><MonthBars title="Income by month" data={s.series} currency={c} color="hsl(var(--success))" /></div>
        <BarList title="By marketplace" items={s.byMp} currency={c} empty="No income yet" />
      </div>
      <RecordList rows={data.income} cols={cols} defaultSort={{ key: "date", dir: -1 }} dateOf={(r) => r.date}
        text={(r) => `${r.source} ${r.category} ${r.marketplace} ${r.notes}`}
        filters={[{ label: "Category", get: (r) => r.category }, { label: "Marketplace", get: (r) => r.marketplace }]}
        locked={(r) => (linked.has(r.id) ? "Created from a paid order. Change it from the order." : undefined)}
        onEdit={setForm}
        onDelete={(r) => {
          remove("income", r.id);
          toastUndoDelete(`Deleted ${money(r.amount, r.currency)} income`, () => {
            const { id: _id, ...rest } = r;
            add("income", rest);
          });
        }}
        empty={{ icon: TrendingUp, title: "No income recorded", hint: "Add income manually, or mark an order as paid." }} />
      <Modal open={!!form} onOpenChange={(o) => !o && setForm(null)} title={form === "new" ? "Add income" : "Edit income"}>
        {form && <IncomeForm initial={form === "new" ? undefined : form} onSubmit={save} onCancel={() => setForm(null)} />}</Modal>
      <Modal open={retModal} onOpenChange={setRetModal} title="Add recurring retainer" description="Track predictable client retainers and automatically generate orders & invoices.">
        <form onSubmit={saveRetainer} className="space-y-4">
          <Field label="Client / source *"><Input autoFocus placeholder="e.g. Acme Co Retainer" value={retForm.source} onChange={(e) => setRetForm({ ...retForm, source: e.target.value })} required /></Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Amount *"><Input type="number" step="0.01" min="0.01" value={retForm.amount} onChange={(e) => setRetForm({ ...retForm, amount: e.target.value })} required /></Field>
            <Field label="Currency"><select className={sel} value={retForm.currency} onChange={(e) => setRetForm({ ...retForm, currency: e.target.value })}>{CURRENCIES.map((x) => <option key={x}>{x}</option>)}</select></Field>
            <Field label="Cycle"><Segmented id="ret-cycle" size="md" className="w-full [&>button]:flex-1 [&>button]:px-1.5" value={retForm.cycle} onChange={(v) => setRetForm({ ...retForm, cycle: v })} options={[["weekly", "Wkly"], ["monthly", "Mthly"], ["quarterly", "Qtrly"], ["yearly", "Yrly"]]} /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Next billing date *"><Input type="date" value={retForm.nextDate} onChange={(e) => setRetForm({ ...retForm, nextDate: e.target.value })} required /></Field>
            {(() => { const opts = [...new Set([...data.settings.marketplaces.map((m) => m.name), "Direct"])]; return <Field label="Marketplace">{opts.length > 1 ? <select className={sel} value={retForm.marketplace} onChange={(e) => setRetForm({ ...retForm, marketplace: e.target.value })}>{opts.map((m) => <option key={m}>{m}</option>)}</select> : <Input readOnly tabIndex={-1} value={retForm.marketplace} />}</Field>; })()}
          </div>
          <Checkbox
            label="Automatically create a new Order & Invoice on the billing date"
            checked={retForm.autoCreateOrder}
            onChange={(e) => setRetForm({ ...retForm, autoCreateOrder: e.target.checked })}
          />
          <div className={modalActions}><Button type="button" onClick={() => setRetModal(false)}>Cancel</Button><Button type="submit" variant="primary">Save retainer</Button></div>
        </form>
      </Modal>
      <InvoiceModal open={!!retInvoice} onOpenChange={(o) => !o && setRetInvoice(null)} order={retInvoice} workspaceName={data.settings.name} />
    </div>
  );
}
