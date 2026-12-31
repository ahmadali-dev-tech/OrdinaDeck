import { SharedWithMe } from "@/components/team";
import { FaWhatsapp } from "react-icons/fa6";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { toast } from "sonner";
import { AlertTriangle, ArrowDown, ArrowUp, Briefcase, ChevronLeft, ChevronRight, Clock, Copy, DollarSign, ExternalLink, FileCheck2, FileText, GitCompareArrows, Mail, Pencil, Play, Plus, Search, Sparkles, Square, Star, Trash2, Users, X } from "lucide-react";
import { Badge, Button, Card, EmptyState, Input, Checkbox, Segmented } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/dialog";
import { SendEmailModal } from "@/components/ui/SendEmailModal";
import { OrderForm, type OrderValues } from "@/components/orders/OrderForm";
import { InvoiceModal } from "@/components/orders/InvoiceModal";
import { AttachmentSection } from "@/components/ui/attachments";
import { openWhatsApp, orderWhatsAppMessage } from "@/lib/whatsapp";
import { orderEmailTemplate } from "@/lib/email";
import { buildQuoteShareUrl, buildReviewShareUrl, buildShareUrl } from "@/lib/shareLink";
import { isDeliveryOverdue, isInvoiceOverdue } from "@/lib/digest";
import { toastUndoDelete } from "@/lib/undo";
import { draftFollowUpWithAI, fallbackFollowUpDraft, type FollowUpTone } from "@/ai/api";
import { useStore } from "@/store/store";
import { calcFee } from "@/lib/fees";
import { calcBankTakeHome, convertAmount } from "@/lib/currency";
import { formatDuration, useExtras } from "@/lib/workspaceExtras";
import { money, cn } from "@/lib/utils";
import type { Delivery, Order } from "@/store/types";
import { Field, sel, ta } from "@/components/ui/form";

type OrderTab = "all" | Delivery | "overdue" | "delivery_overdue";
const TABS: { id: OrderTab; label: string }[] = [
  { id: "all", label: "All" }, { id: "active", label: "Active" }, { id: "pending", label: "Pending" },
  { id: "completed", label: "Completed" }, { id: "overdue", label: "Overdue Invoices" }, { id: "delivery_overdue", label: "Overdue Delivery" }, { id: "cancelled", label: "Cancelled" },
];
type SortKey = "title" | "gross" | "net" | "dueDate" | "orderDate";
const PAGE = 10;
const tone = (s: string) => (["completed", "paid"].includes(s) ? "success" : ["cancelled", "unpaid", "overdue"].includes(s) ? "danger" : s === "active" ? "primary" : "warn") as "success" | "danger" | "primary" | "warn";
const fmt = (d?: string) => (d ? format(parseISO(d), "MMM d, yyyy") : "—");
const isOverdue = isDeliveryOverdue;
const INV_BANNER_KEY = "ordinadeck:dismiss-inv-banner:v1";
const DELIV_BANNER_KEY = "ordinadeck:dismiss-deliv-banner:v1";
const bannerStamp = (count: number) => `${format(new Date(), "yyyy-MM-dd")}:${count}`;
const readBannerStamp = (key: string) => { try { return localStorage.getItem(key) || ""; } catch { return ""; } };
const writeBannerStamp = (key: string, stamp: string) => { try { localStorage.setItem(key, stamp); } catch { /* ignore */ } };

export default function Orders() {
  const { data, add, update, remove } = useStore();
  const {
    extras, startTimer, stopTimer, addTimeLog, addOrderPayment, removeOrderPayment,
    addOrderRevision, updateOrderRevision, removeOrderRevision, setOrderScope, addQuote, updateQuote,
    addSubcontractorPayout, updateSubcontractorPayout, removeSubcontractorPayout,
  } = useExtras();
  const [revSummary, setRevSummary] = useState("");
  const [revBy, setRevBy] = useState("");
  const [subName, setSubName] = useState("");
  const [subRole, setSubRole] = useState("");
  const [subMode, setSubMode] = useState<"fixed" | "pct">("fixed");
  const [subValue, setSubValue] = useState("");
  const [subRecordExp, setSubRecordExp] = useState(true);
  const [msLabel, setMsLabel] = useState("");
  const [msAmt, setMsAmt] = useState("");
  const [msRecordInc, setMsRecordInc] = useState(true);
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<OrderTab>(() => { const t = params.get("tab"); return t === "overdue" || t === "delivery_overdue" ? t : "all"; });
  const [q, setQ] = useState(""); const [mp, setMp] = useState(""); const [pay, setPay] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "orderDate", dir: -1 });
  const [page, setPage] = useState(0);
  const [form, setForm] = useState<Order | "new" | null>(null);
  const [prefillClient, setPrefillClient] = useState("");
  const [viewId, setViewId] = useState<string | null>(null);
  const [delId, setDelId] = useState<string | null>(null);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [emailOrder, setEmailOrder] = useState<{ order: Order; remaining: number; customSubject?: string; customBody?: string } | null>(null);
  const [manualMin, setManualMin] = useState("");
  const [switchTimerOrder, setSwitchTimerOrder] = useState<Order | null>(null);

  // Time-to-billing modal state
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [hourlyRate, setHourlyRate] = useState(() => localStorage.getItem("ordinadeck:hourly-rate") || "50");

  // AI Follow-up draft modal state
  const [followUpOrder, setFollowUpOrder] = useState<{ order: Order; remaining: number } | null>(null);
  const [followUpTone, setFollowUpTone] = useState<FollowUpTone>("friendly");
  const [followUpSubject, setFollowUpSubject] = useState("");
  const [followUpBody, setFollowUpBody] = useState("");
  const [followUpBusy, setFollowUpBusy] = useState(false);

  const base = data.settings.currency;

  useEffect(() => {
    if (params.get("new")) {
      setPrefillClient(params.get("client") ?? "");
      setForm("new");
      setParams({}, { replace: true });
    } else if (params.get("tab") === "overdue" || params.get("tab") === "delivery_overdue") {
      setTab(params.get("tab") as OrderTab);
      setParams({}, { replace: true });
    }
  }, [params, setParams]);
  useEffect(() => setPage(0), [tab, q, mp, pay]);

  const overdueInvoices = useMemo(() => data.orders.filter((o) => isInvoiceOverdue(o)), [data.orders]);
  const overdueDeliveries = useMemo(() => data.orders.filter((o) => isDeliveryOverdue(o)), [data.orders]);
  const [invDismissedStamp, setInvDismissedStamp] = useState(() => readBannerStamp(INV_BANNER_KEY));
  const [delivDismissedStamp, setDelivDismissedStamp] = useState(() => readBannerStamp(DELIV_BANNER_KEY));
  const showInvBanner = overdueInvoices.length > 0 && tab !== "overdue" && invDismissedStamp !== bannerStamp(overdueInvoices.length);
  const showDelivBanner = overdueDeliveries.length > 0 && tab !== "delivery_overdue" && delivDismissedStamp !== bannerStamp(overdueDeliveries.length);

  const counts = useMemo(
    () =>
      Object.fromEntries(
        TABS.map((t) => [
          t.id,
          t.id === "all"
            ? data.orders.length
            : t.id === "overdue"
              ? overdueInvoices.length
              : t.id === "delivery_overdue"
                ? overdueDeliveries.length
                : data.orders.filter((o) => o.delivery === t.id).length,
        ]),
      ),
    [data.orders, overdueInvoices.length, overdueDeliveries.length],
  );

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.orders
      .filter(
        (o) =>
          (tab === "all" || (tab === "overdue" ? isInvoiceOverdue(o) : tab === "delivery_overdue" ? isDeliveryOverdue(o) : o.delivery === tab)) &&
          (!mp || o.marketplace === mp) &&
          (!pay || o.payment === pay) &&
          (!s || o.title.toLowerCase().includes(s) || o.client.toLowerCase().includes(s) || o.marketplace.toLowerCase().includes(s)),
      )
      .sort((a, b) => {
        const av = a[sort.key] ?? "", bv = b[sort.key] ?? "";
        return (typeof av === "number" ? av - (bv as number) : String(av).localeCompare(String(bv))) * sort.dir;
      });
  }, [data.orders, tab, q, mp, pay, sort]);

  const live = rows.filter((o) => o.delivery !== "cancelled" && (extras.useConversion || o.currency === base));
  const val = (amt: number, cur: string) => extras.useConversion ? convertAmount(amt, cur, base, extras.exchangeRates) : amt;
  const tot = live.reduce((a, o) => {
    const th = calcBankTakeHome(o.net, o.currency, base, extras.exchangeRates, {
      withdrawalFeePct: extras.withdrawalFeePct,
      withdrawalFixedFee: extras.withdrawalFixedFee,
      fxSpreadPct: extras.fxSpreadPct,
    });
    const subOut = extras.subcontractorPayouts
      .filter((sp) => sp.orderId === o.id)
      .reduce((s, sp) => s + val(sp.amount, sp.currency), 0);
    return {
      gross: a.gross + val(o.gross, o.currency),
      fee: a.fee + val(o.fee, o.currency),
      net: a.net + val(o.net, o.currency),
      sub: a.sub + subOut,
      profit: a.profit + (val(o.net, o.currency) - subOut),
      bank: a.bank + th.bankAmount,
    };
  }, { gross: 0, fee: 0, net: 0, sub: 0, profit: 0, bank: 0 });
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const view = data.orders.find((o) => o.id === viewId) ?? null;
  const filtered = !!(q || mp || pay);

  const viewLogs = useMemo(() => view ? extras.timeLogs.filter((l) => l.entityType === "order" && l.entityId === view.id) : [], [view, extras.timeLogs]);
  const viewSeconds = viewLogs.reduce((s, l) => s + l.seconds, 0);
  const viewRate = view && viewSeconds > 0 ? view.net / (viewSeconds / 3600) : null;
  const isRunningOnView = !!(view && extras.activeTimer?.entityType === "order" && extras.activeTimer.entityId === view.id);
  const viewPayments = useMemo(() => view ? extras.orderPayments.filter((p) => p.orderId === view.id) : [], [view, extras.orderPayments]);
  const viewAttachments = useMemo(() => view ? extras.attachments.filter((a) => a.entityType === "order" && a.entityId === view.id) : [], [view, extras.attachments]);
  const viewPaidSum = viewPayments.reduce((s, p) => s + p.amount, 0);
  const viewRemaining = view ? Math.max(0, view.net - (view.payment === "paid" ? view.net : viewPaidSum)) : 0;
  const viewRevisions = useMemo(() => view ? extras.orderRevisions.filter((r) => r.orderId === view.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)) : [], [view, extras.orderRevisions]);
  const viewScope = view ? (extras.orderScopes[view.id] ?? { includedRevisions: 2, extraRevisionFee: 25 }) : { includedRevisions: 2, extraRevisionFee: 25 };
  const viewOverScope = viewRevisions.length > viewScope.includedRevisions;
  const viewSubs = useMemo(() => view ? extras.subcontractorPayouts.filter((sp) => sp.orderId === view.id) : [], [view, extras.subcontractorPayouts]);
  const viewSubTotal = viewSubs.reduce((s, sp) => s + sp.amount, 0);
  const viewTrueProfit = view ? view.net - viewSubTotal : 0;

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
    if (patch.delivery === "completed" && o.delivery !== "completed") {
      const cp = o.client ? extras.clientProfiles[o.client.trim().toLowerCase()] : undefined;
      const reviewUrl = buildReviewShareUrl(next, data.settings.name, cp?.company);
      toast.success("Order completed! Ready to request a client review.", {
        action: {
          label: "Copy review link",
          onClick: () => {
            void navigator.clipboard?.writeText(reviewUrl);
            toast.success("Review link copied!");
          },
        },
      });
    } else {
      toast.success("Order updated");
    }
  }
  function del() {
    const o = data.orders.find((x) => x.id === delId); if (!o) return;
    const linkedIncome = o.incomeId ? data.income.find((i) => i.id === o.incomeId) : undefined;
    remove("orders", o.id);
    if (o.incomeId) remove("income", o.incomeId);
    setDelId(null); setViewId(null);
    toastUndoDelete(`Deleted "${o.title}"`, () => {
      const { id: _oid, incomeId: _incId, ...restOrder } = o;
      let restoredIncomeId: string | undefined;
      if (linkedIncome) {
        const { id: _iid, ...restInc } = linkedIncome;
        restoredIncomeId = add("income", restInc);
      }
      add("orders", { ...restOrder, ...(restoredIncomeId ? { incomeId: restoredIncomeId } : {}) });
    });
  }

  const copyPortalLinkForOrder = (o: Order) => {
    const cp = o.client ? extras.clientProfiles[o.client.trim().toLowerCase()] : undefined;
    const pmts = extras.orderPayments.filter((p) => p.orderId === o.id);
    const atts = extras.attachments.filter((a) => a.entityType === "order" && a.entityId === o.id);
    const paidSum = o.payment === "paid" ? o.gross : pmts.reduce((s, p) => s + p.amount, 0);
    const remaining = Math.max(0, o.gross - paidSum);
    const invNum = `INV-${o.orderDate.replace(/-/g, "").slice(0, 6)}-${o.id.slice(0, 4).toUpperCase()}`;
    const url = buildShareUrl({
      kind: "portal",
      number: invNum,
      title: o.title,
      client: o.client,
      clientCompany: cp?.company,
      clientEmail: cp?.email,
      workspaceName: data.settings.name,
      currency: o.currency,
      amount: o.gross,
      date: o.orderDate,
      dueDate: o.dueDate,
      status: isInvoiceOverdue(o) ? "overdue" : o.payment,
      orderStatus: o.delivery,
      paymentStatus: isInvoiceOverdue(o) ? "overdue" : o.payment,
      marketplace: o.marketplace,
      paidAmount: paidSum,
      remainingAmount: remaining,
      notes: o.description || o.notes,
      milestones: pmts.map((p) => ({ label: p.label, amount: p.amount, paidDate: p.paidDate })),
      files: atts.map((a) => ({ name: a.fileName, size: a.fileSize, mimeType: a.mimeType })),
    });
    void navigator.clipboard?.writeText(url);
    toast.success("Client portal link copied");
  };

  const openFollowUp = async (o: Order, remaining: number, toneChoice: FollowUpTone = "friendly") => {
    setFollowUpOrder({ order: o, remaining });
    setFollowUpTone(toneChoice);
    const initial = fallbackFollowUpDraft(o, remaining, toneChoice, data.settings.name);
    setFollowUpSubject(initial.subject);
    setFollowUpBody(initial.body);
    setFollowUpBusy(true);
    const res = await draftFollowUpWithAI(o, remaining, toneChoice, data.settings.name);
    setFollowUpSubject(res.subject);
    setFollowUpBody(res.body);
    setFollowUpBusy(false);
  };

  const head = (key: SortKey, label: string, cls = "") => (
    <th className={"pb-2 pr-4 font-medium " + cls}>
      <button className="inline-flex items-center gap-1 hover:text-fg" onClick={() => setSort((s) => ({ key, dir: s.key === key ? (-s.dir as 1 | -1) : 1 }))}>
        {label}{sort.key === key && (sort.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}</button></th>
  );

  return (
    <div className="space-y-4">
      <SharedWithMe only="order" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Gross revenue", tot.gross, ""],
          ["Platform commission", tot.fee, "text-danger"],
          [tot.sub > 0 ? "True net profit" : "Net revenue", tot.sub > 0 ? tot.profit : tot.net, "text-success"],
          [tot.sub > 0 ? "Subcontractor payouts" : "Est. bank take-home", tot.sub > 0 ? tot.sub : tot.bank, tot.sub > 0 ? "text-warn" : "text-primary"],
        ].map(([l, v, c]) => (
          <Card key={l as string} className="p-4"><p className="text-xs text-subtle">{l} <span className="opacity-70">({base}, excl. cancelled)</span></p><p className={"mt-1 text-xl font-semibold " + c}>{money(v as number, base)}</p></Card>
        ))}
      </div>

      {showInvBanner && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm">
          <div className="flex items-center gap-2 text-danger">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span className="font-medium">{overdueInvoices.length} overdue invoice{overdueInvoices.length === 1 ? "" : "s"} awaiting payment</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button size="sm" onClick={() => setTab("overdue")}>View overdue list</Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Dismiss overdue invoice banner for today"
              onClick={() => {
                const s = bannerStamp(overdueInvoices.length);
                writeBannerStamp(INV_BANNER_KEY, s);
                setInvDismissedStamp(s);
              }}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {showDelivBanner && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-warn/35 bg-warn/10 px-4 py-3 text-sm">
          <div className="flex items-center gap-2 text-warn">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span className="font-medium">{overdueDeliveries.length} overdue order{overdueDeliveries.length === 1 ? "" : "s"} past due date (not completed)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button size="sm" onClick={() => setTab("delivery_overdue")}>View overdue orders</Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Dismiss overdue order banner for today"
              onClick={() => {
                const s = bannerStamp(overdueDeliveries.length);
                writeBannerStamp(DELIV_BANNER_KEY, s);
                setDelivDismissedStamp(s);
              }}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <div className="flex gap-1 overflow-x-auto" role="tablist">
            {TABS.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                className={cn(
                  "whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium",
                  tab === t.id ? "bg-primary-soft text-primary" : (t.id === "overdue" || t.id === "delivery_overdue") && counts[t.id] > 0 ? "text-danger hover:bg-danger/10" : "text-subtle hover:bg-muted",
                )}>
                {t.label} <span className="opacity-70">{counts[t.id]}</span>
              </button>
            ))}
          </div>
          <Button variant="primary" size="sm" className="ml-auto" onClick={() => setForm("new")}><Plus className="h-4 w-4" />New order</Button>
        </div>
        <div className="flex flex-wrap gap-2 border-b p-3">
          <div className="relative min-w-[180px] flex-1"><Search className="pointer-events-none absolute left-3 top-[9px] h-[18px] w-[18px] text-subtle" /><Input className="h-9 pl-9" placeholder="Search title, client, platform…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select aria-label="Marketplace filter" className={cn(sel, "h-9 w-auto")} value={mp} onChange={(e) => setMp(e.target.value)}>
            <option value="">All marketplaces</option>{[...new Set([...data.settings.marketplaces.map((m) => m.name), ...data.orders.map((o) => o.marketplace)])].map((m) => <option key={m}>{m}</option>)}</select>
          <Segmented id="ord-pay-filter" size="sm" value={pay} onChange={setPay} options={[["", "Any"], ["unpaid", "Unpaid"], ["partial", "Partial"], ["paid", "Paid"]]} />
          {filtered && <Button size="sm" variant="ghost" onClick={() => { setQ(""); setMp(""); setPay(""); }}>Clear</Button>}
        </div>

        {rows.length === 0 ? (
          <EmptyState icon={Briefcase} title={data.orders.length === 0 ? "No orders yet" : tab === "overdue" ? "No overdue invoices" : "No orders match"} hint={data.orders.length === 0 ? "Create your first order to track fees and net earnings." : tab === "overdue" ? "All unpaid invoices are within their due dates." : "Try a different tab or clear the filters."} />
        ) : (
          <div className="overflow-x-auto px-3 pt-3"><table className="w-full text-left text-sm">
            <thead className="text-xs text-subtle"><tr>{head("title", "Order")}<th className="pb-2 pr-4 font-medium">Platform</th>{head("gross", "Gross")}<th className="pb-2 pr-4 font-medium">Fee</th>{head("net", "Net")}{head("dueDate", "Due")}<th className="pb-2 pr-4 font-medium">Status</th><th className="pb-2 font-medium">Payment</th>{tab === "overdue" && <th className="pb-2 pl-4 text-right font-medium">Actions</th>}</tr></thead>
            <tbody className="divide-y">{rows.slice(page * PAGE, page * PAGE + PAGE).map((o) => {
              const invOverdue = isInvoiceOverdue(o);
              const pmts = extras.orderPayments.filter((p) => p.orderId === o.id).reduce((s, p) => s + p.amount, 0);
              const rem = Math.max(0, o.net - (o.payment === "paid" ? o.net : pmts));
              return (
                <tr key={o.id} tabIndex={0} onClick={() => setViewId(o.id)} onKeyDown={(e) => e.key === "Enter" && setViewId(o.id)} className="cursor-pointer hover:bg-muted/50">
                  <td className="py-2.5 pr-4">
                    <div className="flex items-center gap-1.5">
                      <p className="font-medium">{o.title}</p>
                      {(() => {
                        const rCount = extras.orderRevisions.filter((r) => r.orderId === o.id).length;
                        const inc = extras.orderScopes[o.id]?.includedRevisions ?? 2;
                        return rCount > inc ? <Badge tone="danger" className="text-[10px]">+{rCount - inc} rev</Badge> : null;
                      })()}
                    </div>
                    <p className="text-xs text-subtle">{o.client || "—"}</p>
                  </td>
                  <td className="pr-4">{o.marketplace}</td><td className="pr-4">{money(o.gross, o.currency)}</td>
                  <td className="pr-4 text-subtle">{money(o.fee, o.currency)} <span className="text-xs">({o.feePct}%)</span></td><td className="pr-4 font-medium">
                    <div>{money(o.net, o.currency)}</div>
                    {(() => {
                      const subSum = extras.subcontractorPayouts.filter((sp) => sp.orderId === o.id).reduce((s, sp) => s + sp.amount, 0);
                      return subSum > 0 ? <div className="text-[11px] font-medium text-warn">Sub: −{money(subSum, o.currency)} · Profit: {money(o.net - subSum, o.currency)}</div> : null;
                    })()}
                    {(o.currency !== base || extras.withdrawalFeePct > 0 || extras.withdrawalFixedFee > 0 || extras.fxSpreadPct > 0) && (() => {
                      const th = calcBankTakeHome(o.net, o.currency, base, extras.exchangeRates, {
                        withdrawalFeePct: extras.withdrawalFeePct,
                        withdrawalFixedFee: extras.withdrawalFixedFee,
                        fxSpreadPct: extras.fxSpreadPct,
                      });
                      return (
                        <div className="text-[11px] font-semibold text-success" title={`After ${extras.withdrawalFeePct}% + ${extras.withdrawalFixedFee} withdrawal & ${extras.fxSpreadPct}% FX spread (rate ${th.effectiveFxRate})`}>
                          ≈ {money(th.bankAmount, base)} bank
                        </div>
                      );
                    })()}
                  </td>
                  <td className={"pr-4 " + (isOverdue(o) || invOverdue ? "font-medium text-danger" : "")}>{fmt(o.dueDate)}</td>
                  <td className="pr-4"><Badge tone={tone(o.delivery)}>{o.delivery}</Badge></td>
                  <td><Badge tone={tone(invOverdue ? "overdue" : o.payment)}>{invOverdue ? "overdue" : o.payment}</Badge></td>
                  {tab === "overdue" && (
                    <td className="pl-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1">
                        <Button size="sm" variant="ghost" title="AI Follow-up Draft" onClick={() => void openFollowUp(o, rem)}><Sparkles className="h-3.5 w-3.5 text-primary" /></Button>
                        <Button size="sm" variant="ghost" title="WhatsApp Reminder" onClick={() => { const cp = o.client ? extras.clientProfiles[o.client.trim().toLowerCase()] : undefined; openWhatsApp(cp?.phone, orderWhatsAppMessage(o, rem, data.settings.name)); }}><FaWhatsapp className="h-3.5 w-3.5 text-[#25D366]" /></Button>
                        <Button size="sm" variant="ghost" title="Mark Paid" onClick={() => quick(o, { payment: "paid" })}>Paid</Button>
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}</tbody>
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
            <div className="flex flex-wrap gap-2">
              <Badge tone={tone(view.delivery)}>{view.delivery}</Badge>
              <Badge tone={tone(isInvoiceOverdue(view) ? "overdue" : view.payment)}>{isInvoiceOverdue(view) ? "overdue" : view.payment}</Badge>
              {isOverdue(view) && <Badge tone="danger">past due</Badge>}
            </div>
            <div className="rounded-lg border p-3">
              <div className="flex justify-between py-1"><span className="text-subtle">Gross</span><span>{money(view.gross, view.currency)}</span></div>
              <div className="flex justify-between py-1"><span className="text-subtle">Platform fee ({view.feePct}%)</span><span className="text-danger">− {money(view.fee, view.currency)}</span></div>
              <div className="flex justify-between py-1"><span className="text-subtle">Net after fee</span><span>{money(view.net, view.currency)}</span></div>
              {viewSubTotal > 0 && (
                <div className="flex justify-between py-1"><span className="text-subtle">Subcontractor payouts</span><span className="text-warn">− {money(viewSubTotal, view.currency)}</span></div>
              )}
              <div className="mt-1 flex justify-between border-t pt-2 font-semibold"><span>{viewSubTotal > 0 ? "True net profit" : "Net earnings"}</span><span className="text-success">{money(viewTrueProfit, view.currency)}</span></div>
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
                {viewSeconds > 0 && (
                  <Button size="sm" variant="outline" onClick={() => setBillModalOpen(true)}>
                    <DollarSign className="h-3.5 w-3.5" />Bill time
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
                    <Input placeholder="e.g. 50% Deposit" className="h-9 flex-1 text-xs" value={msLabel} onChange={(e) => setMsLabel(e.target.value)} />
                    <Input type="number" step="0.01" min="0.01" placeholder="Amount" className="h-9 w-24 text-xs" value={msAmt} onChange={(e) => setMsAmt(e.target.value)} required />
                    <Button size="sm" type="submit" disabled={!msAmt}>Add</Button>
                  </div>
                  <Checkbox label="Also log in Income" labelClassName="text-[11px] text-subtle" checked={msRecordInc} onChange={(e) => setMsRecordInc(e.target.checked)} />
                </form>
              )}
            </div>

            {/* Revisions & Scope Tracker */}
            <div className={cn("rounded-lg border p-3 space-y-2.5", viewOverScope ? "border-danger/40 bg-danger/5" : "bg-muted/30")}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-subtle"><GitCompareArrows className="h-3.5 w-3.5" />Revisions &amp; scope</span>
                <span className={cn("font-semibold", viewOverScope ? "text-danger" : "text-fg")}>
                  {viewRevisions.length} / {viewScope.includedRevisions} included
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-border">
                <div
                  className={cn("h-full rounded-full transition-all", viewOverScope ? "bg-danger" : viewRevisions.length >= viewScope.includedRevisions ? "bg-warn" : "bg-primary")}
                  style={{ width: `${Math.min(100, viewScope.includedRevisions > 0 ? (viewRevisions.length / viewScope.includedRevisions) * 100 : 100)}%` }}
                />
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <label className="flex items-center justify-between gap-1 rounded border bg-surface px-2 py-1">
                  <span className="text-subtle">Included</span>
                  <input
                    type="number"
                    min={0}
                    className="w-12 bg-transparent text-right font-semibold outline-none"
                    value={viewScope.includedRevisions}
                    onChange={(e) => setOrderScope(view.id, { ...viewScope, includedRevisions: Number(e.target.value) || 0 })}
                  />
                </label>
                <label className="flex items-center justify-between gap-1 rounded border bg-surface px-2 py-1">
                  <span className="text-subtle">Extra fee ({view.currency})</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    className="w-16 bg-transparent text-right font-semibold outline-none"
                    value={viewScope.extraRevisionFee}
                    onChange={(e) => setOrderScope(view.id, { ...viewScope, extraRevisionFee: Number(e.target.value) || 0 })}
                  />
                </label>
              </div>
              {viewOverScope && (() => {
                const extraRevs = viewRevisions.filter((r) => r.isExtra);
                const unresolvedRevs = extraRevs.filter((r) => !r.resolution);
                const allResolved = extraRevs.length > 0 && unresolvedRevs.length === 0;
                const actionCount = unresolvedRevs.length || Math.max(1, viewRevisions.length - viewScope.includedRevisions);
                const totalExtraCount = Math.max(1, viewRevisions.length - viewScope.includedRevisions);
                const freeCount = extraRevs.filter((r) => r.resolution === "complimentary").length;
                const noticeCount = extraRevs.filter((r) => r.resolution === "courtesy_sent").length;
                const quotedCount = extraRevs.filter((r) => r.resolution === "quoted").length;
                const estValue = actionCount * viewScope.extraRevisionFee;
                const totalValue = totalExtraCount * viewScope.extraRevisionFee;
                const courtesyMsg = `Hi ${view.client || "there"}, just a quick note on "${view.title}" — this latest revision is technically outside the ${viewScope.includedRevisions} included rounds, but I'm happy to cover it free this time as a courtesy! For any further rounds after this, the standard extra revision rate is ${money(viewScope.extraRevisionFee, view.currency)} per round. Thanks!`;

                const existingQuoteId = extraRevs.find((r) => r.quoteId)?.quoteId;
                const existingQuote = existingQuoteId ? extras.quotes.find((q) => q.id === existingQuoteId) : undefined;

                if (allResolved) {
                  const summaryParts = [
                    freeCount > 0 ? `${freeCount} free` : "",
                    noticeCount > 0 ? `${noticeCount} notice sent` : "",
                    quotedCount > 0 ? `${quotedCount} quoted` : "",
                  ].filter(Boolean).join(" · ");
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 bg-surface px-2.5 py-1.5 text-[11px] text-subtle">
                      <span>
                        Extra revisions handled: <strong className="text-fg">{summaryParts}</strong> ({money(totalValue, view.currency)} est. value)
                      </span>
                      <div className="flex items-center gap-2">
                        {existingQuote && (
                          <button
                            type="button"
                            onClick={() => {
                              const url = buildQuoteShareUrl(existingQuote, data.settings.name);
                              void navigator.clipboard?.writeText(url);
                              toast.success("Existing quote link copied!");
                            }}
                            className="font-semibold text-primary hover:underline"
                          >
                            Copy link
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            // Keep quoteId intact so re-clicking Paid quote updates the existing quote instead of creating a duplicate
                            for (const r of extraRevs) updateOrderRevision(r.id, { resolution: undefined });
                          }}
                          className="font-semibold text-primary hover:underline"
                        >
                          Change
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div className="space-y-2 rounded-md border border-warn/40 bg-warn/10 px-2.5 py-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-warn">
                      <span className="flex items-center gap-1.5 font-medium">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        {actionCount} extra revision{actionCount === 1 ? "" : "s"} beyond included scope
                      </span>
                      <span className="text-[11px] font-semibold">
                        Est. value: {money(estValue, view.currency)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 bg-surface text-[11px]"
                        onClick={() => {
                          for (const r of unresolvedRevs) {
                            updateOrderRevision(r.id, { resolution: "complimentary" });
                          }
                          toast.success(`Marked as complimentary (internal value: ${money(estValue, view.currency)})`);
                        }}
                      >
                        Allow free
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 bg-surface text-[11px]"
                        onClick={() => {
                          for (const r of unresolvedRevs) {
                            updateOrderRevision(r.id, { resolution: "courtesy_sent" });
                          }
                          void navigator.clipboard?.writeText(courtesyMsg);
                          const cp = view.client ? extras.clientProfiles[view.client.trim().toLowerCase()] : undefined;
                          toast.success("Polite courtesy notice copied!", {
                            ...(cp?.phone ? { action: { label: "WhatsApp", onClick: () => openWhatsApp(cp.phone, courtesyMsg) } } : {}),
                          });
                        }}
                      >
                        <Copy className="h-3 w-3" />Courtesy notice
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        className="h-7 text-[11px]"
                        onClick={() => {
                          const amt = Math.max(1, totalValue);
                          if (existingQuote) {
                            const updatedTitle = `Extra Revision (${totalExtraCount}x) — ${view.title}`;
                            const updatedScope = `Out-of-scope revision fee (${totalExtraCount} extra round(s) beyond the ${viewScope.includedRevisions} included).`;
                            updateQuote(existingQuote.id, {
                              title: updatedTitle,
                              scope: updatedScope,
                              gross: amt,
                              currency: view.currency,
                              feePct: view.feePct,
                            });
                            for (const r of unresolvedRevs) {
                              updateOrderRevision(r.id, { resolution: "quoted", quoteId: existingQuote.id });
                            }
                            const url = buildQuoteShareUrl(
                              { ...existingQuote, title: updatedTitle, scope: updatedScope, gross: amt, currency: view.currency },
                              data.settings.name,
                            );
                            void navigator.clipboard?.writeText(url);
                            toast.success(`Existing quote updated (${money(amt, view.currency)}) & link copied!`);
                          } else {
                            const createdQ = addQuote({
                              title: `Extra Revision (${totalExtraCount}x) — ${view.title}`,
                              client: view.client,
                              marketplace: view.marketplace,
                              scope: `Out-of-scope revision fee (${totalExtraCount} extra round(s) beyond the ${viewScope.includedRevisions} included).`,
                              gross: amt,
                              currency: view.currency,
                              feePct: view.feePct,
                              status: "sent",
                              notes: `Generated from revision tracker for order "${view.title}".`,
                            });
                            for (const r of unresolvedRevs) {
                              updateOrderRevision(r.id, { resolution: "quoted", quoteId: createdQ.id });
                            }
                            const url = buildQuoteShareUrl(createdQ, data.settings.name);
                            void navigator.clipboard?.writeText(url);
                            toast.success(`Paid quote (${money(amt, view.currency)}) created & link copied!`);
                          }
                        }}
                      >
                        <FileCheck2 className="h-3 w-3" />{existingQuote ? "Update quote" : "Paid quote"}
                      </Button>
                    </div>
                  </div>
                );
              })()}
              {viewRevisions.length > 0 && (
                <ul className="divide-y rounded-md border bg-surface">
                  {viewRevisions.map((r, i) => (
                    <li key={r.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => updateOrderRevision(r.id, { status: r.status === "done" ? "open" : "done" })}
                        className={cn("min-w-0 flex-1 text-left", r.status === "done" && "line-through text-subtle")}
                      >
                        <span className="font-medium">#{i + 1}</span> {r.summary}
                        {r.isExtra && (
                          <Badge
                            tone={r.resolution === "complimentary" ? "success" : r.resolution === "courtesy_sent" ? "warn" : r.resolution === "quoted" ? "primary" : "danger"}
                            className="ml-1.5 text-[9px]"
                          >
                            {r.resolution === "complimentary" ? "free" : r.resolution === "courtesy_sent" ? "notice sent" : r.resolution === "quoted" ? "quoted" : "extra"}
                          </Badge>
                        )}
                      </button>
                      <button type="button" className="text-danger hover:opacity-80" aria-label="Remove revision" onClick={() => removeOrderRevision(r.id)}>
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <form
                className="flex gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!revSummary.trim()) return;
                  const isExtra = viewRevisions.length >= viewScope.includedRevisions;
                  addOrderRevision({
                    orderId: view.id,
                    summary: revSummary.trim(),
                    requestedBy: revBy.trim() || view.client || "Client",
                    status: "open",
                    isExtra,
                  });
                  setRevSummary("");
                  setRevBy("");
                  if (isExtra) {
                    toast.warning("Extra revision logged — scope limit exceeded!");
                  } else {
                    toast.success("Revision logged");
                  }
                }}
              >
                <Input placeholder="Describe revision request…" className="h-8 flex-1 text-xs" value={revSummary} onChange={(e) => setRevSummary(e.target.value)} />
                <Button size="sm" type="submit" disabled={!revSummary.trim()}>Log</Button>
              </form>
            </div>

            {/* Subcontractor Payouts */}
            <div className="rounded-lg border bg-muted/30 p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-subtle"><Users className="h-3.5 w-3.5" />Subcontractor payouts</span>
                <span className="font-semibold text-warn">{money(viewSubTotal, view.currency)}</span>
              </div>
              {viewSubs.length > 0 && (
                <ul className="divide-y rounded-md border bg-surface">
                  {viewSubs.map((sp) => (
                    <li key={sp.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs">
                      <div className="min-w-0">
                        <span className="font-medium">{sp.subcontractorName}</span>
                        {sp.role && <span className="text-subtle"> · {sp.role}</span>}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-semibold">{money(sp.amount, sp.currency)}</span>
                        <button
                          type="button"
                          onClick={() => {
                            const nextStatus = sp.status === "paid" ? "pending" : "paid";
                            updateSubcontractorPayout(sp.id, { status: nextStatus, paidDate: nextStatus === "paid" ? format(new Date(), "yyyy-MM-dd") : undefined });
                            toast.success(`Marked ${nextStatus}`);
                          }}
                          className={cn("rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase", sp.status === "paid" ? "bg-success/15 text-success" : "bg-warn/15 text-warn")}
                        >
                          {sp.status}
                        </button>
                        <button type="button" className="text-danger hover:opacity-80" aria-label="Remove subcontractor payout" onClick={() => removeSubcontractorPayout(sp.id)}>
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const rawVal = Number(subValue);
                  if (!subName.trim() || !rawVal || rawVal <= 0) return;
                  const amt = subMode === "pct" ? Math.round((view.net * rawVal) / 100 * 100) / 100 : rawVal;
                  addSubcontractorPayout({
                    orderId: view.id,
                    subcontractorName: subName.trim(),
                    role: subRole.trim() || undefined,
                    amount: amt,
                    currency: view.currency,
                    status: "paid",
                    paidDate: format(new Date(), "yyyy-MM-dd"),
                    notes: subMode === "pct" ? `${rawVal}% of net earnings` : "Fixed share",
                  });
                  if (subRecordExp) {
                    add("expenses", {
                      amount: amt,
                      currency: view.currency,
                      category: "Subcontractor",
                      method: "Transfer",
                      date: format(new Date(), "yyyy-MM-dd"),
                      notes: `Subcontractor: ${subName.trim()} (${view.title})`,
                      recurring: false,
                    });
                  }
                  setSubName(""); setSubRole(""); setSubValue("");
                  toast.success(`Logged ${money(amt, view.currency)} payout`);
                }}
              >
                <div className="grid grid-cols-2 gap-1.5">
                  <Input placeholder="Subcontractor name" className="h-8 text-xs" value={subName} onChange={(e) => setSubName(e.target.value)} />
                  <Input placeholder="Role (e.g. Designer)" className="h-8 text-xs" value={subRole} onChange={(e) => setSubRole(e.target.value)} />
                </div>
                <div className="flex gap-1.5">
                  <select className={cn(sel, "h-8 w-24 text-xs")} value={subMode} onChange={(e) => setSubMode(e.target.value as "fixed" | "pct")}>
                    <option value="fixed">Fixed ({view.currency})</option>
                    <option value="pct">% of net</option>
                  </select>
                  <Input type="number" step="0.01" min="0.01" placeholder={subMode === "pct" ? "e.g. 30" : "Amount"} className="h-8 flex-1 text-xs" value={subValue} onChange={(e) => setSubValue(e.target.value)} />
                  <Button size="sm" type="submit" disabled={!subName.trim() || !subValue}>Add</Button>
                </div>
                <Checkbox label="Also log payout in Expenses" labelClassName="text-[11px] text-subtle" checked={subRecordExp} onChange={(e) => setSubRecordExp(e.target.checked)} />
              </form>
            </div>

            <AttachmentSection entityType="order" entityId={view.id} label="Brief & deliverables" />

            <dl className="grid grid-cols-2 gap-3">
              <div><dt className="text-xs text-subtle">Order date</dt><dd>{fmt(view.orderDate)}</dd></div><div><dt className="text-xs text-subtle">Due date</dt><dd>{fmt(view.dueDate)}</dd></div>
            </dl>
            {view.description && <div><p className="text-xs text-subtle">Description</p><p className="whitespace-pre-wrap">{view.description}</p></div>}
            {view.notes && <div><p className="text-xs text-subtle">Notes</p><p className="whitespace-pre-wrap">{view.notes}</p></div>}
            <div className="flex flex-wrap items-center gap-2 border-t pt-4">
              <Button size="sm" className="mr-auto border-danger/30 text-danger hover:border-danger/50 hover:bg-danger/10 hover:text-danger" onClick={() => setDelId(view.id)}><Trash2 className="h-3.5 w-3.5" />Delete</Button>
              {view.delivery !== "completed" && view.delivery !== "cancelled" && <Button size="sm" onClick={() => quick(view, { delivery: "completed" })}>Mark completed</Button>}
              {view.payment !== "paid" && view.delivery !== "cancelled" && <Button size="sm" onClick={() => quick(view, { payment: "paid" })}>Mark paid</Button>}
              <Button size="sm" onClick={() => setInvoiceOrder(view)}><FileText className="h-3.5 w-3.5" />Invoice PDF</Button>
              <Button size="sm" onClick={() => copyPortalLinkForOrder(view)}><ExternalLink className="h-3.5 w-3.5" />Portal link</Button>
              {view.delivery === "completed" && (
                <Button size="sm" onClick={() => {
                  const cp = view.client ? extras.clientProfiles[view.client.trim().toLowerCase()] : undefined;
                  const url = buildReviewShareUrl(view, data.settings.name, cp?.company);
                  void navigator.clipboard?.writeText(url);
                  toast.success("Client review link copied!");
                }}><Star className="h-3.5 w-3.5 text-amber-500" />Request review</Button>
              )}
              {view.payment !== "paid" && (
                <Button size="sm" variant="outline" onClick={() => void openFollowUp(view, viewRemaining)}><Sparkles className="h-3.5 w-3.5 text-primary" />AI Follow-up</Button>
              )}
              <Button size="sm" onClick={() => { const cp = view.client ? extras.clientProfiles[view.client.trim().toLowerCase()] : undefined; openWhatsApp(cp?.phone, orderWhatsAppMessage(view, viewRemaining, data.settings.name)); }}><FaWhatsapp className="h-3.5 w-3.5 text-[#25D366]" />WhatsApp</Button>
              <Button size="sm" onClick={() => setEmailOrder({ order: view, remaining: viewRemaining })}><Mail className="h-3.5 w-3.5 text-primary" />Email</Button>
              <Button size="sm" onClick={() => { setForm(view); setViewId(null); }}><Pencil className="h-3.5 w-3.5" />Edit</Button>
            </div>
          </div>
        )}
      </Modal>

      <SendEmailModal
        open={!!emailOrder}
        onOpenChange={(o) => !o && setEmailOrder(null)}
        defaultTo={emailOrder?.order.client ? (extras.clientProfiles[emailOrder.order.client.trim().toLowerCase()]?.email ?? "") : ""}
        defaultSubject={emailOrder ? (emailOrder.customSubject ?? orderEmailTemplate(emailOrder.order, emailOrder.remaining, data.settings.name).subject) : ""}
        defaultBody={emailOrder ? (emailOrder.customBody ?? orderEmailTemplate(emailOrder.order, emailOrder.remaining, data.settings.name).body) : ""}
        recipientLabel={emailOrder?.order.client || emailOrder?.order.title}
      />

      <InvoiceModal
        open={!!invoiceOrder}
        onOpenChange={(o) => !o && setInvoiceOrder(null)}
        order={invoiceOrder}
        workspaceName={data.settings.name}
        clientProfile={invoiceOrder?.client ? extras.clientProfiles[invoiceOrder.client.trim().toLowerCase()] : undefined}
        payments={invoiceOrder ? extras.orderPayments.filter((p) => p.orderId === invoiceOrder.id) : []}
        attachments={invoiceOrder ? extras.attachments.filter((a) => a.entityType === "order" && a.entityId === invoiceOrder.id) : []}
        onSendEmail={(o, rem) => { setInvoiceOrder(null); setEmailOrder({ order: o, remaining: rem }); }}
      />

      {/* Bill Time to Order Amount Modal */}
      <Modal open={billModalOpen && !!view} onOpenChange={setBillModalOpen} title="Bill tracked time" description="Apply an hourly rate to update this order's amount from tracked time.">
        {view && (() => {
          const hrs = viewSeconds / 3600;
          const rateNum = Number(hourlyRate) || 0;
          const calculatedGross = Math.round(hrs * rateNum * 100) / 100;
          const { fee, net } = calcFee(calculatedGross, view.feePct);
          return (
            <div className="space-y-4 text-sm">
              <div className="rounded-lg border bg-muted/40 p-3 text-xs space-y-1">
                <p>Tracked time: <strong>{formatDuration(viewSeconds)}</strong> ({hrs.toFixed(2)} hrs)</p>
                <p>Calculated gross: <strong>{money(calculatedGross, view.currency)}</strong> · Net after {view.feePct}% fee: <strong className="text-success">{money(net, view.currency)}</strong></p>
              </div>
              <Field label={`Hourly rate (${view.currency}/hr)`}>
                <Input type="number" min="1" step="0.01" value={hourlyRate} onChange={(e) => setHourlyRate(e.target.value)} />
              </Field>
              <div className="flex justify-end gap-2">
                <Button onClick={() => setBillModalOpen(false)}>Cancel</Button>
                <Button
                  variant="primary"
                  disabled={calculatedGross <= 0}
                  onClick={() => {
                    localStorage.setItem("ordinadeck:hourly-rate", hourlyRate);
                    quick(view, { gross: calculatedGross, fee, net });
                    setBillModalOpen(false);
                    toast.success(`Updated order amount to ${money(calculatedGross, view.currency)}`);
                  }}
                >
                  Apply to order
                </Button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* AI Smart Follow-up Draft Modal */}
      <Modal open={!!followUpOrder} onOpenChange={(o) => !o && setFollowUpOrder(null)} title="AI Payment Follow-up Draft" description="Review or tweak the polite reminder before sending.">
        {followUpOrder && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-subtle">Tone</span>
              <Segmented
                id="followup-tone"
                size="sm"
                value={followUpTone}
                onChange={(t) => void openFollowUp(followUpOrder.order, followUpOrder.remaining, t)}
                options={[["friendly", "Friendly"], ["firm", "Firm"], ["final", "Final Notice"]]}
              />
            </div>
            <Field label="Subject">
              <Input value={followUpSubject} onChange={(e) => setFollowUpSubject(e.target.value)} />
            </Field>
            <Field label={followUpBusy ? "Drafting with AI…" : "Message"}>
              <textarea rows={7} className={ta} value={followUpBody} onChange={(e) => setFollowUpBody(e.target.value)} />
            </Field>
            <div className="flex flex-wrap justify-end gap-2">
              <Button size="sm" onClick={() => { void navigator.clipboard?.writeText(followUpBody); toast.success("Copied to clipboard"); }}>
                <Copy className="h-3.5 w-3.5" />Copy
              </Button>
              <Button size="sm" onClick={() => {
                const cp = followUpOrder.order.client ? extras.clientProfiles[followUpOrder.order.client.trim().toLowerCase()] : undefined;
                openWhatsApp(cp?.phone, followUpBody);
              }}>
                <FaWhatsapp className="h-3.5 w-3.5 text-[#25D366]" />Send WhatsApp
              </Button>
              <Button size="sm" variant="primary" onClick={() => {
                const target = followUpOrder;
                setFollowUpOrder(null);
                setEmailOrder({ order: target.order, remaining: target.remaining, customSubject: followUpSubject, customBody: followUpBody });
              }}>
                <Mail className="h-3.5 w-3.5" />Send Email
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!delId} onOpenChange={(o) => !o && setDelId(null)} title="Delete this order?">
        <p className="text-sm text-subtle">This removes the order{data.orders.find((o) => o.id === delId)?.incomeId ? " and its linked income record" : ""}. You can undo right after deleting.</p>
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
