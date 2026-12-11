import { FaWhatsapp } from "react-icons/fa6";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { format, parseISO, startOfDay } from "date-fns";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Briefcase, ChevronLeft, ChevronRight, Clock, FileText, Mail, MessageCircle, Pencil, Play, Plus, Search, Square, Trash2 } from "lucide-react";
import { Badge, Button, Card, EmptyState, Input } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/dialog";
import { SendEmailModal } from "@/components/ui/SendEmailModal";
import { OrderForm, type OrderValues } from "@/components/orders/OrderForm";
import { InvoiceModal } from "@/components/orders/InvoiceModal";
import { AttachmentSection } from "@/components/ui/attachments";
import { openWhatsApp, orderWhatsAppMessage } from "@/lib/whatsapp";
import { orderEmailTemplate } from "@/lib/email";
import { useStore } from "@/store/store";
import { calcFee } from "@/lib/fees";
import { convertAmount } from "@/lib/currency";
import { formatDuration, useExtras } from "@/lib/workspaceExtras";
import { money } from "@/lib/utils";
import type { Delivery, Order } from "@/store/types";

const TABS: { id: "all" | Delivery; label: string }[] = [
  { id: "all", label: "All" }, { id: "active", label: "Active" }, { id: "pending", label: "Pending" },
  { id: "completed", label: "Completed" }, { id: "cancelled", label: "Cancelled" },
];
type SortKey = "title" | "gross" | "net" | "dueDate" | "orderDate";
const PAGE = 10;
const tone = (s: string) => (["completed", "paid"].includes(s) ? "success" : ["cancelled", "unpaid"].includes(s) ? "danger" : s === "active" ? "primary" : "warn") as "success" | "danger" | "primary" | "warn";
const fmt = (d?: string) => (d ? format(parseISO(d), "MMM d, yyyy") : "—");
const isOverdue = (o: Order) => !!o.dueDate && !["completed", "cancelled"].includes(o.delivery) && parseISO(o.dueDate) < startOfDay(new Date());

export default function Orders() {
  const { data, add, update, remove } = useStore();
  const { extras, startTimer, stopTimer, addTimeLog, addOrderPayment, removeOrderPayment } = useExtras();
  const [msLabel, setMsLabel] = useState("");
  const [msAmt, setMsAmt] = useState("");
  const [msRecordInc, setMsRecordInc] = useState(true);
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<"all" | Delivery>("all");
  const [q, setQ] = useState(""); const [mp, setMp] = useState(""); const [pay, setPay] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "orderDate", dir: -1 });
  const [page, setPage] = useState(0);
  const [form, setForm] = useState<Order | "new" | null>(null);
  const [prefillClient, setPrefillClient] = useState("");
  const [viewId, setViewId] = useState<string | null>(null);
  const [delId, setDelId] = useState<string | null>(null);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [emailOrder, setEmailOrder] = useState<{ order: Order; remaining: number } | null>(null);
  const [manualMin, setManualMin] = useState("");
  const [switchTimerOrder, setSwitchTimerOrder] = useState<Order | null>(null);
  const base = data.settings.currency;

  useEffect(() => { if (params.get("new")) { setPrefillClient(params.get("client") ?? ""); setForm("new"); setParams({}, { replace: true }); } }, [params, setParams]);
  useEffect(() => setPage(0), [tab, q, mp, pay]);

  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t.id, t.id === "all" ? data.orders.length : data.orders.filter((o) => o.delivery === t.id).length])), [data.orders]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.orders
      .filter((o) => (tab === "all" || o.delivery === tab) && (!mp || o.marketplace === mp) && (!pay || o.payment === pay) &&
        (!s || o.title.toLowerCase().includes(s) || o.client.toLowerCase().includes(s) || o.marketplace.toLowerCase().includes(s)))
      .sort((a, b) => {
        const av = a[sort.key] ?? "", bv = b[sort.key] ?? "";
        return (typeof av === "number" ? av - (bv as number) : String(av).localeCompare(String(bv))) * sort.dir;
      });
  }, [data.orders, tab, q, mp, pay, sort]);

  const live = rows.filter((o) => o.delivery !== "cancelled" && (extras.useConversion || o.currency === base));
  const val = (amt: number, cur: string) => extras.useConversion ? convertAmount(amt, cur, base, extras.exchangeRates) : amt;
  const tot = live.reduce((a, o) => ({ gross: a.gross + val(o.gross, o.currency), fee: a.fee + val(o.fee, o.currency), net: a.net + val(o.net, o.currency) }), { gross: 0, fee: 0, net: 0 });
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const view = data.orders.find((o) => o.id === viewId) ?? null;
  const filtered = !!(q || mp || pay);

  const viewLogs = useMemo(() => view ? extras.timeLogs.filter((l) => l.entityType === "order" && l.entityId === view.id) : [], [view, extras.timeLogs]);
  const viewSeconds = viewLogs.reduce((s, l) => s + l.seconds, 0);
  const viewRate = view && viewSeconds > 0 ? view.net / (viewSeconds / 3600) : null;
  const isRunningOnView = !!(view && extras.activeTimer?.entityType === "order" && extras.activeTimer.entityId === view.id);
  const viewPayments = useMemo(() => view ? extras.orderPayments.filter((p) => p.orderId === view.id) : [], [view, extras.orderPayments]);
  const viewPaidSum = viewPayments.reduce((s, p) => s + p.amount, 0);
  const viewRemaining = view ? Math.max(0, view.net - (view.payment === "paid" ? view.net : viewPaidSum)) : 0;

  /** Keeps income in sync: creates/updates parent income before linking it on the order so orders_income_fk is always satisfied. */
  function resolveIncome(prior: Order | null, next: Omit<Order, "id">): string | undefined {
    const paid = next.payment === "paid" && next.delivery !== "cancelled";
    const inc = { amount: next.net, currency: next.currency, source: next.client || next.title, category: "Orders", marketplace: next.marketplace, notes: `Order: ${next.title}` };
    if (paid && prior?.incomeId) {
      update("income", prior.incomeId, inc);
      return prior.incomeId;
    }
    if (paid) {
      return add("income", { ...inc, date: format(new Date(), "yyyy-MM-dd") });
    }
    return undefined;
  }
  function save(v: OrderValues) {
    const { fee, net } = calcFee(v.gross, v.feePct);
    const next = { ...v, dueDate: v.dueDate || undefined, fee, net } as Omit<Order, "id">;
    if (form && form !== "new") {
      const prior = form;
      const incomeId = resolveIncome(prior, next);
      update("orders", prior.id, { ...next, incomeId });
      if (!incomeId && prior.incomeId) remove("income", prior.incomeId);
      toast.success("Order updated");
    } else {
      const incomeId = resolveIncome(null, next);
      add("orders", { ...next, ...(incomeId ? { incomeId } : {}) });
      toast.success("Order created");
    }
    setForm(null);
  }
  function quick(o: Order, patch: Partial<Order>) {
    const next = { ...o, ...patch }; const { id, ...rest } = next;
    const incomeId = resolveIncome(o, rest);
    update("orders", id, { ...patch, incomeId });
    if (!incomeId && o.incomeId) remove("income", o.incomeId);
    toast.success("Order updated");
  }
  function del() {
    const o = data.orders.find((x) => x.id === delId); if (!o) return;
    remove("orders", o.id);
    if (o.incomeId) remove("income", o.incomeId);
    setDelId(null); setViewId(null); toast.success("Order deleted");
  }
  const head = (key: SortKey, label: string, cls = "") => (
    <th className={"pb-2 pr-4 font-medium " + cls}>
      <button className="inline-flex items-center gap-1 hover:text-fg" onClick={() => setSort((s) => ({ key, dir: s.key === key ? (-s.dir as 1 | -1) : 1 }))}>
        {label}{sort.key === key && (sort.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}</button></th>
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {[["Gross revenue", tot.gross, ""], ["Platform commission", tot.fee, "text-danger"], ["Net revenue", tot.net, "text-success"]].map(([l, v, c]) => (
          <Card key={l as string} className="p-4"><p className="text-xs text-subtle">{l} <span className="opacity-70">({base}, excl. cancelled)</span></p><p className={"mt-1 text-xl font-semibold " + c}>{money(v as number, base)}</p></Card>
        ))}
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <div className="flex gap-1 overflow-x-auto" role="tablist">
            {TABS.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                className={"whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium " + (tab === t.id ? "bg-primary-soft text-primary" : "text-subtle hover:bg-muted")}>{t.label} <span className="opacity-70">{counts[t.id]}</span></button>
            ))}
          </div>
          <Button variant="primary" size="sm" className="ml-auto" onClick={() => setForm("new")}><Plus className="h-4 w-4" />New order</Button>
        </div>
        <div className="flex flex-wrap gap-2 border-b p-3">
          <div className="relative min-w-[180px] flex-1"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-subtle" /><Input className="pl-9" placeholder="Search title, client, platform…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select aria-label="Marketplace filter" className="h-9 rounded-md border bg-surface px-3 text-sm" value={mp} onChange={(e) => setMp(e.target.value)}>
            <option value="">All marketplaces</option>{[...new Set([...data.settings.marketplaces.map((m) => m.name), ...data.orders.map((o) => o.marketplace)])].map((m) => <option key={m}>{m}</option>)}</select>
          <select aria-label="Payment filter" className="h-9 rounded-md border bg-surface px-3 text-sm" value={pay} onChange={(e) => setPay(e.target.value)}>
            <option value="">Any payment</option>{["unpaid", "partial", "paid"].map((p) => <option key={p}>{p}</option>)}</select>
          {filtered && <Button size="sm" variant="ghost" onClick={() => { setQ(""); setMp(""); setPay(""); }}>Clear</Button>}
        </div>

        {rows.length === 0 ? (
          <EmptyState icon={Briefcase} title={data.orders.length === 0 ? "No orders yet" : "No orders match"} hint={data.orders.length === 0 ? "Create your first order to track fees and net earnings." : "Try a different tab or clear the filters."} />
        ) : (
          <div className="overflow-x-auto px-3 pt-3"><table className="w-full text-left text-sm">
            <thead className="text-xs text-subtle"><tr>{head("title", "Order")}<th className="pb-2 pr-4 font-medium">Platform</th>{head("gross", "Gross")}<th className="pb-2 pr-4 font-medium">Fee</th>{head("net", "Net")}{head("dueDate", "Due")}<th className="pb-2 pr-4 font-medium">Status</th><th className="pb-2 font-medium">Payment</th></tr></thead>
            <tbody className="divide-y">{rows.slice(page * PAGE, page * PAGE + PAGE).map((o) => (
              <tr key={o.id} tabIndex={0} onClick={() => setViewId(o.id)} onKeyDown={(e) => e.key === "Enter" && setViewId(o.id)} className="cursor-pointer hover:bg-muted/50">
                <td className="py-2.5 pr-4"><p className="font-medium">{o.title}</p><p className="text-xs text-subtle">{o.client || "—"}</p></td>
                <td className="pr-4">{o.marketplace}</td><td className="pr-4">{money(o.gross, o.currency)}</td>
                <td className="pr-4 text-subtle">{money(o.fee, o.currency)} <span className="text-xs">({o.feePct}%)</span></td><td className="pr-4 font-medium">{money(o.net, o.currency)}</td>
                <td className={"pr-4 " + (isOverdue(o) ? "font-medium text-danger" : "")}>{fmt(o.dueDate)}</td>
                <td className="pr-4"><Badge tone={tone(o.delivery)}>{o.delivery}</Badge></td><td><Badge tone={tone(o.payment)}>{o.payment}</Badge></td></tr>))}</tbody>
          </table></div>
        )}
        {rows.length > PAGE && (
          <div className="flex items-center justify-between border-t p-3 text-xs text-subtle">
            <span>{page * PAGE + 1}–{Math.min(rows.length, (page + 1) * PAGE)} of {rows.length}</span>
            <div className="flex items-center gap-1"><Button size="sm" variant="ghost" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></Button>
              <span>Page {page + 1} / {pages}</span><Button size="sm" variant="ghost" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></Button></div>
          </div>
        )}
      </Card>

      <Modal open={!!form} onOpenChange={(o) => { if (!o) { setForm(null); setPrefillClient(""); } }} title={form === "new" ? "New order" : "Edit order"} description="Fees are calculated live from the marketplace preset.">
        {form && <OrderForm initial={form === "new" ? undefined : form} defaultClient={form === "new" ? prefillClient : undefined} onSubmit={save} onCancel={() => { setForm(null); setPrefillClient(""); }} />}
      </Modal>

      <Modal side open={!!view} onOpenChange={(o) => !o && setViewId(null)} title={view?.title ?? ""} description={view ? `${view.client || "No client"} · ${view.marketplace}` : ""}>
        {view && (
          <div className="space-y-5 text-sm">
            <div className="flex gap-2"><Badge tone={tone(view.delivery)}>{view.delivery}</Badge><Badge tone={tone(view.payment)}>{view.payment}</Badge>{isOverdue(view) && <Badge tone="danger">overdue</Badge>}</div>
            <div className="rounded-lg border p-3">
              <div className="flex justify-between py-1"><span className="text-subtle">Gross</span><span>{money(view.gross, view.currency)}</span></div>
              <div className="flex justify-between py-1"><span className="text-subtle">Platform fee ({view.feePct}%)</span><span className="text-danger">− {money(view.fee, view.currency)}</span></div>
              <div className="mt-1 flex justify-between border-t pt-2 font-semibold"><span>Net earnings</span><span className="text-success">{money(view.net, view.currency)}</span></div>
            </div>

            <div className="rounded-lg border bg-muted/30 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-subtle"><Clock className="h-3.5 w-3.5" />Time tracked</span>
                <span className="text-xs font-semibold">{viewSeconds > 0 ? formatDuration(viewSeconds) : "0m"}{viewRate !== null && ` · ${money(viewRate, view.currency)}/hr`}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isRunningOnView ? (
                  <Button size="sm" variant="primary" onClick={() => { const l = stopTimer(); if (l) toast.success(`Logged ${formatDuration(l.seconds)}`); }}>
                    <Square className="h-3.5 w-3.5 fill-current" />Stop timer
                  </Button>
                ) : (
                  <Button size="sm" onClick={() => { if (extras.activeTimer) { setSwitchTimerOrder(view); return; } startTimer("order", view.id, view.title); toast.success("Timer started"); }}>
                    <Play className="h-3.5 w-3.5" />Start timer
                  </Button>
                )}
                <form className="flex items-center gap-1.5 ml-auto" onSubmit={(e) => {
                  e.preventDefault();
                  const mins = Number(manualMin);
                  if (!mins || mins <= 0) return;
                  addTimeLog("order", view.id, view.title, mins * 60);
                  setManualMin("");
                  toast.success(`Added ${mins}m`);
                }}>
                  <Input type="number" min={1} placeholder="+ mins" className="h-8 w-20 text-xs" value={manualMin} onChange={(e) => setManualMin(e.target.value)} />
                  <Button size="sm" type="submit" disabled={!manualMin}>Log</Button>
                </form>
              </div>
            </div>

            <div className="rounded-lg border bg-muted/30 p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-subtle">Milestones & partial payments</span>
                <span className="font-semibold">Paid: {money(view.payment === "paid" ? view.net : viewPaidSum, view.currency)} · Left: <span className={viewRemaining > 0 ? "text-warn" : "text-success"}>{money(viewRemaining, view.currency)}</span></span>
              </div>
              {viewPayments.length > 0 && (
                <ul className="divide-y rounded-md border bg-surface">
                  {viewPayments.map((mp) => (
                    <li key={mp.id} className="flex items-center justify-between px-2.5 py-1.5 text-xs">
                      <span><span className="font-medium">{mp.label}</span> <span className="text-subtle">· {format(parseISO(mp.paidDate), "MMM d")}</span></span>
                      <span className="flex items-center gap-1.5 font-medium text-success">
                        {money(mp.amount, view.currency)}
                        <button type="button" className="text-danger hover:opacity-80" aria-label="Remove milestone" onClick={() => { removeOrderPayment(mp.id); toast.success("Milestone removed"); }}><Trash2 className="h-3 w-3" /></button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {view.payment !== "paid" && view.delivery !== "cancelled" && (
                <form className="space-y-2" onSubmit={(e) => {
                  e.preventDefault();
                  const amt = Number(msAmt);
                  if (!amt || amt <= 0) return;
                  const lbl = msLabel.trim() || "Milestone payment";
                  addOrderPayment({ orderId: view.id, label: lbl, amount: amt, paidDate: format(new Date(), "yyyy-MM-dd") });
                  if (msRecordInc) {
                    add("income", { amount: amt, currency: view.currency, source: view.client || view.title, category: "Orders", marketplace: view.marketplace, date: format(new Date(), "yyyy-MM-dd"), notes: `${view.title} — ${lbl}` });
                  }
                  const nextPaid = viewPaidSum + amt;
                  if (nextPaid >= view.net) quick(view, { payment: "paid" });
                  else if (view.payment === "unpaid") update("orders", view.id, { payment: "partial" });
                  setMsLabel(""); setMsAmt("");
                  toast.success("Milestone recorded");
                }}>
                  <div className="flex gap-1.5">
                    <Input placeholder="e.g. 50% Deposit" className="h-8 flex-1 text-xs" value={msLabel} onChange={(e) => setMsLabel(e.target.value)} />
                    <Input type="number" step="0.01" min="0.01" placeholder="Amount" className="h-8 w-24 text-xs" value={msAmt} onChange={(e) => setMsAmt(e.target.value)} required />
                    <Button size="sm" type="submit" disabled={!msAmt}>Add</Button>
                  </div>
                  <label className="flex items-center gap-1.5 text-[11px] text-subtle">
                    <input type="checkbox" className="h-3.5 w-3.5" checked={msRecordInc} onChange={(e) => setMsRecordInc(e.target.checked)} />
                    Also log in Income
                  </label>
                </form>
              )}
            </div>

            <AttachmentSection entityType="order" entityId={view.id} label="Brief & deliverables" />

            <dl className="grid grid-cols-2 gap-3">
              <div><dt className="text-xs text-subtle">Order date</dt><dd>{fmt(view.orderDate)}</dd></div><div><dt className="text-xs text-subtle">Due date</dt><dd>{fmt(view.dueDate)}</dd></div>
            </dl>
            {view.description && <div><p className="text-xs text-subtle">Description</p><p className="whitespace-pre-wrap">{view.description}</p></div>}
            {view.notes && <div><p className="text-xs text-subtle">Notes</p><p className="whitespace-pre-wrap">{view.notes}</p></div>}
            <div className="flex flex-wrap gap-2 border-t pt-4">
              {view.delivery !== "completed" && view.delivery !== "cancelled" && <Button size="sm" onClick={() => quick(view, { delivery: "completed" })}>Mark completed</Button>}
              {view.payment !== "paid" && view.delivery !== "cancelled" && <Button size="sm" onClick={() => quick(view, { payment: "paid" })}>Mark paid</Button>}
              <Button size="sm" onClick={() => setInvoiceOrder(view)}><FileText className="h-3.5 w-3.5" />Invoice PDF</Button>
              <Button size="sm" onClick={() => { const cp = view.client ? extras.clientProfiles[view.client.trim().toLowerCase()] : undefined; openWhatsApp(cp?.phone, orderWhatsAppMessage(view, viewRemaining, data.settings.name)); }}><FaWhatsapp className="h-3.5 w-3.5 text-[#25D366]" />WhatsApp</Button>
              <Button size="sm" onClick={() => setEmailOrder({ order: view, remaining: viewRemaining })}><Mail className="h-3.5 w-3.5 text-primary" />Email</Button>
              <Button size="sm" onClick={() => { setForm(view); setViewId(null); }}><Pencil className="h-3.5 w-3.5" />Edit</Button>
              <Button size="sm" className="text-danger" onClick={() => setDelId(view.id)}><Trash2 className="h-3.5 w-3.5" />Delete</Button>
            </div>
          </div>
        )}
      </Modal>

      <SendEmailModal
        open={!!emailOrder}
        onOpenChange={(o) => !o && setEmailOrder(null)}
        defaultTo={emailOrder?.order.client ? (extras.clientProfiles[emailOrder.order.client.trim().toLowerCase()]?.email ?? "") : ""}
        defaultSubject={emailOrder ? orderEmailTemplate(emailOrder.order, emailOrder.remaining, data.settings.name).subject : ""}
        defaultBody={emailOrder ? orderEmailTemplate(emailOrder.order, emailOrder.remaining, data.settings.name).body : ""}
        recipientLabel={emailOrder?.order.client || emailOrder?.order.title}
      />

      <InvoiceModal
        open={!!invoiceOrder}
        onOpenChange={(o) => !o && setInvoiceOrder(null)}
        order={invoiceOrder}
        workspaceName={data.settings.name}
        clientProfile={invoiceOrder?.client ? extras.clientProfiles[invoiceOrder.client.trim().toLowerCase()] : undefined}
      />

      <Modal open={!!delId} onOpenChange={(o) => !o && setDelId(null)} title="Delete this order?">
        <p className="text-sm text-subtle">This permanently removes the order{data.orders.find((o) => o.id === delId)?.incomeId ? " and the income record created when it was marked paid" : ""}. This can't be undone.</p>
        <div className="mt-5 flex justify-end gap-2"><Button onClick={() => setDelId(null)}>Cancel</Button><Button variant="primary" className="bg-danger" onClick={del}>Delete order</Button></div>
      </Modal>

      <Modal open={!!switchTimerOrder} onOpenChange={(o) => !o && setSwitchTimerOrder(null)} title="Switch active timer?">
        <p className="text-sm text-subtle">
          Timer for <span className="font-medium text-fg">"{extras.activeTimer?.label}"</span> is currently running
          {extras.activeTimer ? ` (${formatDuration(Math.max(1, Math.round((Date.now() - extras.activeTimer.startedAt) / 1000)))})` : ""}.
          Stopping it will save its time to your logs before starting <span className="font-medium text-fg">"{switchTimerOrder?.title}"</span>.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={() => setSwitchTimerOrder(null)}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() => {
              if (!switchTimerOrder) return;
              const prev = extras.activeTimer;
              const prevElapsed = prev ? Math.max(1, Math.round((Date.now() - prev.startedAt) / 1000)) : 0;
              startTimer("order", switchTimerOrder.id, switchTimerOrder.title);
              toast.success(
                prev
                  ? `Logged ${formatDuration(prevElapsed)} on "${prev.label}" & started "${switchTimerOrder.title}"`
                  : "Timer started",
              );
              setSwitchTimerOrder(null);
            }}
          >
            Stop &amp; Start
          </Button>
        </div>
      </Modal>
    </div>
  );
}
