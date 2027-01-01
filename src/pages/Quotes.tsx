import { FaWhatsapp } from "react-icons/fa6";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { toast } from "sonner";
import { ArrowRightCircle, FileCheck2, FileText, Link2, MessageCircle, Pencil, Plus, Printer, Search, Trash2 } from "lucide-react";
import { Badge, Button, Card, EmptyState, Input } from "@/components/ui/primitives";
import { ConfirmModal, Modal, modalActions } from "@/components/ui/dialog";
import { Field, sel, ta } from "@/components/ui/form";
import { useStore } from "@/store/store";
import { useExtras, type Quote, type QuoteStatus } from "@/lib/workspaceExtras";
import { calcFee, CURRENCIES } from "@/lib/fees";
import { convertAmount } from "@/lib/currency";
import { money, cn } from "@/lib/utils";
import { openWhatsApp, quoteWhatsAppMessage } from "@/lib/whatsapp";
import { buildQuoteShareUrl } from "@/lib/shareLink";

const TONES: Record<QuoteStatus, "muted" | "primary" | "success" | "danger" | "warn"> = {
  draft: "muted",
  sent: "primary",
  accepted: "success",
  declined: "danger",
  converted: "success",
};

export default function Quotes() {
  const { data, add } = useStore();
  const { extras, addQuote, updateQuote, removeQuote } = useExtras();
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title?: string } | null>(null);
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Quote | null>(null);
  const [preview, setPreview] = useState<Quote | null>(null);

  const base = data.settings.currency;
  const val = (amt: number, cur: string) =>
    extras.useConversion ? convertAmount(amt, cur, base, extras.exchangeRates) : cur === base ? amt : 0;

  const [form, setForm] = useState({
    title: "",
    client: "",
    marketplace: data.settings.marketplaces[0]?.name ?? "Direct",
    scope: "",
    gross: "",
    currency: base,
    feePct: String(data.settings.marketplaces[0]?.feePct ?? 0),
    validUntil: "",
    status: "draft" as QuoteStatus,
    notes: "",
  });

  const openNew = () => {
    setEditing(null);
    setForm({
      title: "",
      client: "",
      marketplace: data.settings.marketplaces[0]?.name ?? "Direct",
      scope: "",
      gross: "",
      currency: base,
      feePct: String(data.settings.marketplaces[0]?.feePct ?? 0),
      validUntil: "",
      status: "draft",
      notes: "",
    });
    setModalOpen(true);
  };

  const openEdit = (quote: Quote) => {
    setEditing(quote);
    setForm({
      title: quote.title,
      client: quote.client,
      marketplace: quote.marketplace,
      scope: quote.scope,
      gross: String(quote.gross),
      currency: quote.currency,
      feePct: String(quote.feePct),
      validUntil: quote.validUntil ?? "",
      status: quote.status,
      notes: quote.notes,
    });
    setModalOpen(true);
  };

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return extras.quotes.filter(
      (item) =>
        (!statusFilter || item.status === statusFilter) &&
        (!s || item.title.toLowerCase().includes(s) || item.client.toLowerCase().includes(s))
    );
  }, [extras.quotes, q, statusFilter]);

  const openTotal = extras.quotes
    .filter((x) => x.status === "draft" || x.status === "sent" || x.status === "accepted")
    .reduce((s, x) => s + val(x.gross, x.currency), 0);

  function save(e: React.FormEvent) {
    e.preventDefault();
    const gross = Number(form.gross);
    if (!form.title.trim() || !gross || gross <= 0) return toast.error("Enter a title and valid amount");
    const payload = {
      title: form.title.trim(),
      client: form.client.trim(),
      marketplace: form.marketplace,
      scope: form.scope,
      gross,
      currency: form.currency,
      feePct: Number(form.feePct) || 0,
      validUntil: form.validUntil || undefined,
      status: form.status,
      notes: form.notes,
    };
    if (editing) {
      updateQuote(editing.id, payload);
      toast.success("Quote updated");
    } else {
      const created = addQuote(payload);
      const url = buildQuoteShareUrl(created, data.settings.name);
      toast.success("Quote created with client portal link", {
        action: {
          label: "Copy link",
          onClick: () => {
            void navigator.clipboard.writeText(url);
            toast.success("Quote portal link copied");
          },
        },
      });
    }
    setModalOpen(false);
  }

  function convertToOrder(quote: Quote) {
    if (quote.status === "converted" && quote.orderId) {
      nav("/orders");
      return;
    }
    const { fee, net } = calcFee(quote.gross, quote.feePct);
    const orderId = add("orders", {
      title: quote.title,
      client: quote.client,
      marketplace: quote.marketplace,
      description: quote.scope,
      gross: quote.gross,
      currency: quote.currency,
      feePct: quote.feePct,
      fee,
      net,
      orderDate: format(new Date(), "yyyy-MM-dd"),
      dueDate: quote.validUntil || undefined,
      delivery: "active",
      payment: "unpaid",
      notes: quote.notes || `Converted from quote "${quote.title}"`,
    });
    updateQuote(quote.id, { status: "converted", orderId });
    toast.success(`Converted "${quote.title}" to an active order`);
    nav("/orders");
  }

  function printQuote(quote: Quote) {
    const w = window.open("", "_blank", "width=820,height=900");
    if (!w) return window.print();
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const refNo = `QT-${quote.createdAt.slice(0, 7).replace("-", "")}-${quote.id.slice(0, 4).toUpperCase()}`;
    w.document.write(`<!doctype html><html><head><title>${esc(refNo)} - ${esc(quote.title)}</title>
      <style>
        body { font-family: Inter, system-ui, sans-serif; color: #111827; margin: 48px; line-height: 1.55; }
        .row { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; }
        .muted { color: #6b7280; font-size: 13px; }
        h1 { font-size: 26px; margin: 0 0 4px; }
        .box { margin-top: 28px; border: 1px solid #e5e7eb; border-radius: 10px; padding: 20px; }
        .total { margin-top: 24px; text-align: right; font-size: 20px; font-weight: 700; }
      </style></head><body>
      <div class="row">
        <div><h1>PROPOSAL & QUOTE</h1><div class="muted">${esc(refNo)}</div></div>
        <div style="text-align:right"><strong>${esc(data.settings.name || "OrdinaDeck Workspace")}</strong>
          <div class="muted">Date: ${format(parseISO(quote.createdAt), "MMM d, yyyy")}</div>
          ${quote.validUntil ? `<div class="muted">Valid until: ${format(parseISO(quote.validUntil), "MMM d, yyyy")}</div>` : ""}
        </div>
      </div>
      <div style="margin-top:28px"><div class="muted" style="font-size:11px;text-transform:uppercase">Prepared for</div>
        <div style="font-weight:600;font-size:16px">${esc(quote.client || "Client")}</div></div>
      <div class="box">
        <div style="font-weight:600;font-size:16px;margin-bottom:8px">${esc(quote.title)}</div>
        <div class="muted" style="white-space:pre-wrap">${esc(quote.scope || "Scope of work as discussed.")}</div>
      </div>
      <div class="total">Proposed Total: ${esc(money(quote.gross, quote.currency))}</div>
      ${quote.notes ? `<div style="margin-top:32px"><div class="muted" style="font-size:11px;text-transform:uppercase">Terms & Notes</div><div class="muted" style="white-space:pre-wrap;margin-top:4px">${esc(quote.notes)}</div></div>` : ""}
      <script>window.onload = () => { window.print(); }</script></body></html>`);
    w.document.close();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-subtle">Draft client proposals, export PDFs, and convert accepted quotes into orders.</p>
        <Button variant="primary" size="sm" onClick={openNew}><Plus className="h-4 w-4" />New quote</Button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card className="p-4"><p className="text-xs text-subtle">Open pipeline ({base})</p><p className="mt-1 text-xl font-semibold text-primary">{money(openTotal, base)}</p></Card>
        <Card className="p-4"><p className="text-xs text-subtle">Accepted / ready</p><p className="mt-1 text-xl font-semibold text-success">{extras.quotes.filter((x) => x.status === "accepted").length}</p></Card>
        <Card className="p-4"><p className="text-xs text-subtle">Converted to orders</p><p className="mt-1 text-xl font-semibold">{extras.quotes.filter((x) => x.status === "converted").length}</p></Card>
      </div>

      <Card>
        <div className="flex flex-wrap gap-2 border-b p-3">
          <div className="relative min-w-[180px] flex-1"><Search className="pointer-events-none absolute left-3 top-[9px] h-[18px] w-[18px] text-subtle" /><Input className="h-9 pl-9" placeholder="Search quotes or clients…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select aria-label="Quote status" className={cn(sel, "h-9 w-auto")} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All statuses</option>
            {["draft", "sent", "accepted", "declined", "converted"].map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>

        {rows.length === 0 ? (
          <EmptyState action={{ label: "New quote", onClick: openNew }} icon={FileCheck2} title="No quotes yet" hint="Draft a proposal with scope and pricing, export a PDF, or convert it to an order." />
        ) : (
          <div className="overflow-x-auto px-3 pt-3">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-subtle">
                <tr>
                  <th className="pb-2 pr-4 font-medium">Quote</th>
                  <th className="pb-2 pr-4 font-medium">Platform</th>
                  <th className="pb-2 pr-4 font-medium">Amount</th>
                  <th className="pb-2 pr-4 font-medium">Valid until</th>
                  <th className="pb-2 pr-4 font-medium">Status</th>
                  <th className="pb-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((item) => (
                  <tr key={item.id} className="hover:bg-muted/40">
                    <td className="py-2.5 pr-4"><p className="font-medium">{item.title}</p><p className="text-xs text-subtle">{item.client || "—"}</p></td>
                    <td className="pr-4">{item.marketplace}</td>
                    <td className="pr-4 font-medium">{money(item.gross, item.currency)}</td>
                    <td className="pr-4 text-subtle">{item.validUntil ? format(parseISO(item.validUntil), "MMM d, yyyy") : "—"}</td>
                    <td className="pr-4"><Badge tone={TONES[item.status]}>{item.status}</Badge>{item.acceptedAt && <p className="mt-0.5 text-[12px] text-success">Client accepted</p>}</td>
                    <td className="whitespace-nowrap text-right">
                      {item.status !== "converted" && (
                        <Button variant="ghost" size="sm" className="h-8 text-primary" title="Convert to Order" onClick={() => convertToOrder(item)}>
                          <ArrowRightCircle className="h-3.5 w-3.5" />To Order
                        </Button>
                      )}
                      <Button variant="ghost" size="iconSm" title="Copy Client Portal Link" aria-label="Copy Client Portal Link" onClick={() => {
                        const url = buildQuoteShareUrl(item, data.settings.name);
                        void navigator.clipboard.writeText(url);
                        if (item.status === "draft") updateQuote(item.id, { status: "sent" });
                        toast.success("Quote portal link copied!");
                      }}><Link2 className="h-3.5 w-3.5 text-primary" /></Button>
                      <Button variant="ghost" size="iconSm" title="Export PDF" aria-label="Export PDF" onClick={() => setPreview(item)}><FileText className="h-3.5 w-3.5" /></Button>
                      <Button variant="ghost" size="iconSm" aria-label="Edit" onClick={() => openEdit(item)}><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button variant="ghost" size="iconSm" className="text-danger" aria-label="Delete" onClick={() => setDeleteTarget({ id: item.id, title: item.title })}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={modalOpen} onOpenChange={setModalOpen} title={editing ? "Edit quote" : "New quote"} description="Draft scope and pricing for a client.">
        <form onSubmit={save} className="space-y-4">
          <Field label="Proposal title *"><Input autoFocus placeholder="e.g. SaaS Landing Page Redesign" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Client name"><Input placeholder="e.g. Acme Co" value={form.client} onChange={(e) => setForm({ ...form, client: e.target.value })} /></Field>
            <Field label="Marketplace">{data.settings.marketplaces.length > 1 ? <select className={sel} value={form.marketplace} onChange={(e) => {
              const mp = e.target.value;
              const fee = data.settings.marketplaces.find((m) => m.name === mp)?.feePct ?? 0;
              setForm({ ...form, marketplace: mp, feePct: String(fee) });
            }}>{data.settings.marketplaces.map((m) => <option key={m.name}>{m.name}</option>)}</select> : <Input readOnly tabIndex={-1} value={form.marketplace} />}</Field>
          </div>
          <Field label="Scope of work"><textarea rows={3} className={ta} placeholder="Deliverables, milestones, timeline…" value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Amount *"><Input type="number" step="0.01" min="0.01" value={form.gross} onChange={(e) => setForm({ ...form, gross: e.target.value })} required /></Field>
            <Field label="Currency"><select className={sel} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
            <Field label="Est. fee %"><Input type="number" step="0.01" min="0" max="100" value={form.feePct} onChange={(e) => setForm({ ...form, feePct: e.target.value })} /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Valid until"><Input type="date" value={form.validUntil} onChange={(e) => setForm({ ...form, validUntil: e.target.value })} /></Field>
            <Field label="Status"><select className={sel} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as QuoteStatus })}>{["draft", "sent", "accepted", "declined", "converted"].map((s) => <option key={s}>{s}</option>)}</select></Field>
          </div>
          <Field label="Notes / terms"><textarea rows={2} className={ta} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          <div className={modalActions}><Button type="button" onClick={() => setModalOpen(false)}>Cancel</Button><Button type="submit" variant="primary">{editing ? "Save changes" : "Create quote"}</Button></div>
        </form>
      </Modal>

      <Modal open={!!preview} onOpenChange={(o) => !o && setPreview(null)} title="Quote PDF preview">
        {preview && (
          <div className="space-y-4 text-sm">
            <div className="rounded-lg border bg-surface p-5 space-y-3">
              <div className="flex justify-between border-b pb-3">
                <div><p className="text-base font-bold">PROPOSAL & QUOTE</p><p className="text-xs text-subtle">{preview.client || "Client"}</p></div>
                <Badge tone={TONES[preview.status]}>{preview.status}</Badge>
              </div>
              <p className="font-semibold">{preview.title}</p>
              {preview.scope && <p className="whitespace-pre-wrap text-xs text-subtle">{preview.scope}</p>}
              <div className="flex justify-between border-t pt-3 font-semibold"><span>Proposed Total</span><span>{money(preview.gross, preview.currency)}</span></div>
            </div>
            <div className="flex justify-end gap-2">
              <Button onClick={() => setPreview(null)}>Close</Button>
              <Button onClick={() => {
                const url = buildQuoteShareUrl(preview, data.settings.name);
                void navigator.clipboard.writeText(url);
                if (preview.status === "draft") updateQuote(preview.id, { status: "sent" });
                toast.success("Quote portal link copied!");
              }}><Link2 className="h-4 w-4" />Copy Portal Link</Button>
              <Button onClick={() => {
                const cp = preview.client ? extras.clientProfiles[preview.client.trim().toLowerCase()] : undefined;
                const url = buildQuoteShareUrl(preview, data.settings.name);
                if (preview.status === "draft") updateQuote(preview.id, { status: "sent" });
                openWhatsApp(cp?.phone, quoteWhatsAppMessage(preview, data.settings.name, url));
              }}><FaWhatsapp className="h-4 w-4 text-[#25D366]" />Send on WhatsApp</Button>
              <Button variant="primary" onClick={() => printQuote(preview)}><Printer className="h-4 w-4" />Print / Save PDF</Button>
            </div>
          </div>
        )}
      </Modal>
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}
        title="Delete quote?"
        description={deleteTarget?.title ? `Are you sure you want to delete "${deleteTarget.title}"? This cannot be undone.` : "Are you sure you want to delete this quote? This cannot be undone."}
        confirmLabel="Delete quote"
        onConfirm={() => {
          if (!deleteTarget) return;
          removeQuote(deleteTarget.id);
          toast.success("Quote deleted");
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
