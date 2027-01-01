import { useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import { toast } from "sonner";
import { CheckCircle2, FileSignature, FileText, Link2, Pencil, Plus, Printer, Search, Trash2 } from "lucide-react";
import { Badge, Button, Card, EmptyState, Input } from "@/components/ui/primitives";
import { ConfirmModal, Modal, modalActions } from "@/components/ui/dialog";
import { Field, sel, ta } from "@/components/ui/form";
import { useStore } from "@/store/store";
import { useExtras, type Contract, type ContractStatus } from "@/lib/workspaceExtras";
import { CURRENCIES } from "@/lib/fees";
import { cn, money } from "@/lib/utils";
import { buildContractShareUrl } from "@/lib/shareLink";

const TONES: Record<ContractStatus, "muted" | "primary" | "success"> = {
  draft: "muted",
  sent: "primary",
  signed: "success",
};

interface TemplateDef {
  id: string;
  name: string;
  paymentTerms: string;
  includedRevisions: number;
  buildBody: (p: {
    workspace: string;
    client: string;
    title: string;
    scope: string;
    paymentTerms: string;
    includedRevisions: number;
    total: string;
  }) => string;
}

const TEMPLATES: TemplateDef[] = [
  {
    id: "service",
    name: "Freelance Service Agreement",
    paymentTerms: "50% upfront deposit to begin work; remaining 50% due upon final delivery.",
    includedRevisions: 2,
    buildBody: (p) => `SERVICE AGREEMENT

Between: ${p.workspace} ("Provider")
And: ${p.client || "Client"} ("Client")
Project: ${p.title || "Untitled Project"}

1. SCOPE OF WORK
${p.scope || "Deliverables as mutually agreed in writing."}

2. COMPENSATION & PAYMENT TERMS
Total project fee: ${p.total}
${p.paymentTerms}

3. REVISIONS
This agreement includes ${p.includedRevisions} round(s) of revisions. Additional revisions or requests outside the agreed scope will be quoted separately before work begins.

4. OWNERSHIP & DELIVERY
Upon full payment, the Client receives rights to the final approved deliverables. Provider retains the right to showcase completed work in their portfolio unless agreed otherwise in writing.

5. CANCELLATION
Either party may terminate this agreement with written notice. Fees for work completed prior to termination remain payable.`,
  },
  {
    id: "web",
    name: "Design & Development Contract",
    paymentTerms: "40% deposit on kickoff, 30% on staging approval, 30% before final launch/handoff.",
    includedRevisions: 3,
    buildBody: (p) => `DESIGN & DEVELOPMENT AGREEMENT

Provider: ${p.workspace}
Client: ${p.client || "Client"}
Project: ${p.title || "Website / App Project"}

1. DELIVERABLES & SCOPE
${p.scope || "UI/UX design, responsive development, testing, and handoff."}

2. PAYMENT SCHEDULE
Total Fee: ${p.total}
${p.paymentTerms}

3. REVISIONS & CHANGE REQUESTS
Up to ${p.includedRevisions} consolidated revision round(s) are included. Extra revisions or new features outside the original brief require a written change-order quote.

4. CLIENT RESPONSIBILITIES
Client will provide timely feedback, copy, logos, and access credentials required to complete milestones on schedule.

5. WARRANTY
Provider will fix defects directly related to the delivered code within 14 days of final handoff at no extra charge.`,
  },
  {
    id: "retainer",
    name: "Monthly Retainer Agreement",
    paymentTerms: "Billed monthly in advance. Unused hours do not roll over unless agreed.",
    includedRevisions: 2,
    buildBody: (p) => `MONTHLY RETAINER AGREEMENT

Provider: ${p.workspace}
Client: ${p.client || "Client"}
Retainer: ${p.title || "Ongoing Support & Creative Retainer"}

1. INCLUDED SERVICES
${p.scope || "Ongoing maintenance, updates, and priority support as requested each month."}

2. RETAINER FEE & BILLING
Monthly Fee: ${p.total}
${p.paymentTerms}

3. REVISIONS
Each monthly deliverable includes up to ${p.includedRevisions} revision round(s). Work beyond the monthly retainer scope will be quoted separately.

4. TERM & CANCELLATION
This retainer renews monthly until cancelled by either party with at least 14 days' written notice.`,
  },
];

export default function Contracts() {
  const { data } = useStore();
  const { extras, addContract, updateContract, removeContract } = useExtras();
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title?: string } | null>(null);

  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Contract | null>(null);
  const [preview, setPreview] = useState<Contract | null>(null);

  const base = data.settings.currency;

  const [form, setForm] = useState({
    title: "",
    client: "",
    templateId: TEMPLATES[0].id,
    orderId: "",
    quoteId: "",
    scope: "",
    paymentTerms: TEMPLATES[0].paymentTerms,
    includedRevisions: String(TEMPLATES[0].includedRevisions),
    totalAmount: "",
    currency: base,
    body: "",
    status: "draft" as ContractStatus,
  });

  const generateBody = (f: typeof form) => {
    const tpl = TEMPLATES.find((t) => t.id === f.templateId) ?? TEMPLATES[0];
    return tpl.buildBody({
      workspace: data.settings.name || "OrdinaDeck Workspace",
      client: f.client.trim(),
      title: f.title.trim(),
      scope: f.scope.trim(),
      paymentTerms: f.paymentTerms.trim() || tpl.paymentTerms,
      includedRevisions: Math.max(0, Number(f.includedRevisions) || 0),
      total: money(Number(f.totalAmount) || 0, f.currency),
    });
  };

  const openNew = () => {
    setEditing(null);
    const tpl = TEMPLATES[0];
    const next = {
      title: "",
      client: "",
      templateId: tpl.id,
      orderId: "",
      quoteId: "",
      scope: "",
      paymentTerms: tpl.paymentTerms,
      includedRevisions: String(tpl.includedRevisions),
      totalAmount: "",
      currency: base,
      body: "",
      status: "draft" as ContractStatus,
    };
    next.body = generateBody(next);
    setForm(next);
    setModalOpen(true);
  };

  const openEdit = (c: Contract) => {
    setEditing(c);
    const tpl = TEMPLATES.find((t) => t.name === c.templateName) ?? TEMPLATES[0];
    setForm({
      title: c.title,
      client: c.client,
      templateId: tpl.id,
      orderId: c.orderId ?? "",
      quoteId: c.quoteId ?? "",
      scope: c.scope,
      paymentTerms: c.paymentTerms,
      includedRevisions: String(c.includedRevisions),
      totalAmount: String(c.totalAmount),
      currency: c.currency,
      body: c.body,
      status: c.status,
    });
    setModalOpen(true);
  };

  const prefillFromQuote = (quoteId: string) => {
    const qt = extras.quotes.find((x) => x.id === quoteId);
    if (!qt) return;
    const next = {
      ...form,
      quoteId,
      title: qt.title,
      client: qt.client,
      scope: qt.scope,
      totalAmount: String(qt.gross),
      currency: qt.currency,
    };
    next.body = generateBody(next);
    setForm(next);
  };

  const prefillFromOrder = (orderId: string) => {
    const ord = data.orders.find((x) => x.id === orderId);
    if (!ord) return;
    const scopeInfo = extras.orderScopes[orderId];
    const next = {
      ...form,
      orderId,
      title: ord.title,
      client: ord.client,
      scope: ord.description || ord.notes,
      totalAmount: String(ord.gross),
      currency: ord.currency,
      includedRevisions: scopeInfo ? String(scopeInfo.includedRevisions) : form.includedRevisions,
    };
    next.body = generateBody(next);
    setForm(next);
  };

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return extras.contracts.filter(
      (c) =>
        (!statusFilter || c.status === statusFilter) &&
        (!s || c.title.toLowerCase().includes(s) || c.client.toLowerCase().includes(s)),
    );
  }, [extras.contracts, q, statusFilter]);

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return toast.error("Enter a contract title");
    const tpl = TEMPLATES.find((t) => t.id === form.templateId) ?? TEMPLATES[0];
    const payload = {
      title: form.title.trim(),
      client: form.client.trim(),
      templateName: tpl.name,
      orderId: form.orderId || undefined,
      quoteId: form.quoteId || undefined,
      scope: form.scope,
      paymentTerms: form.paymentTerms,
      includedRevisions: Math.max(0, Number(form.includedRevisions) || 0),
      totalAmount: Math.max(0, Number(form.totalAmount) || 0),
      currency: form.currency,
      body: form.body.trim() || generateBody(form),
      status: form.status,
    };
    if (editing) {
      updateContract(editing.id, payload);
      toast.success("Contract updated");
    } else {
      const created = addContract(payload);
      const url = buildContractShareUrl(created, data.settings.name);
      toast.success("Contract created with e-sign link", {
        action: {
          label: "Copy link",
          onClick: () => {
            void navigator.clipboard.writeText(url);
            toast.success("E-sign portal link copied");
          },
        },
      });
    }
    setModalOpen(false);
  }

  function printContract(c: Contract) {
    const w = window.open("", "_blank", "width=820,height=900");
    if (!w) return window.print();
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    w.document.write(`<!doctype html><html><head><title>${esc(c.title)}</title>
      <style>
        body { font-family: Inter, system-ui, sans-serif; color: #111827; margin: 48px; line-height: 1.6; }
        h1 { font-size: 22px; margin: 0 0 6px; }
        .muted { color: #6b7280; font-size: 12px; }
        pre { white-space: pre-wrap; font-family: inherit; font-size: 13px; background: #f9fafb; border: 1px solid #e5e7eb; padding: 20px; border-radius: 10px; }
        .sig { margin-top: 28px; border-top: 1px solid #e5e7eb; padding-top: 16px; display: flex; justify-content: space-between; }
      </style></head><body>
      <h1>${esc(c.title)}</h1>
      <div class="muted">${esc(c.templateName)} · ${esc(c.client || "Client")} · ${esc(money(c.totalAmount, c.currency))}</div>
      <pre>${esc(c.body)}</pre>
      <div class="sig">
        <div><div class="muted">Client Signature</div><strong>${esc(c.signedByName || "Pending signature")}</strong>${c.signedAt ? `<div class="muted">Signed ${format(parseISO(c.signedAt), "MMM d, yyyy HH:mm")}</div>` : ""}${c.signedSignatureData ? `<div><img src="${c.signedSignatureData}" style="max-height:60px;margin-top:8px;" /></div>` : ""}</div>
        <div style="text-align:right"><div class="muted">Provider</div><strong>${esc(data.settings.name || "OrdinaDeck Workspace")}</strong></div>
      </div>
      <script>window.onload = () => { window.print(); }</script></body></html>`);
    w.document.close();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-subtle">Generate agreements from templates and send a client portal link for e-signature.</p>
        <Button variant="primary" size="sm" onClick={openNew}>
          <Plus className="h-4 w-4" />New contract
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card className="p-4"><p className="text-xs text-subtle">Total agreements</p><p className="mt-1 text-xl font-semibold">{extras.contracts.length}</p></Card>
        <Card className="p-4"><p className="text-xs text-subtle">Awaiting signature</p><p className="mt-1 text-xl font-semibold text-primary">{extras.contracts.filter((c) => c.status === "sent").length}</p></Card>
        <Card className="p-4"><p className="text-xs text-subtle">Signed</p><p className="mt-1 text-xl font-semibold text-success">{extras.contracts.filter((c) => c.status === "signed").length}</p></Card>
      </div>

      <Card>
        <div className="flex flex-wrap gap-2 border-b p-3">
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-[9px] h-[18px] w-[18px] text-subtle" />
            <Input className="h-9 pl-9" placeholder="Search contracts or clients…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select aria-label="Contract status" className={cn(sel, "h-9 w-auto")} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All statuses</option>
            <option value="draft">draft</option>
            <option value="sent">sent</option>
            <option value="signed">signed</option>
          </select>
        </div>

        {rows.length === 0 ? (
          <EmptyState action={{ label: "New contract", onClick: openNew }} icon={FileSignature} title="No contracts yet" hint="Create an agreement from a template and share the e-sign portal link with your client." />
        ) : (
          <div className="overflow-x-auto px-3 pt-3">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-subtle">
                <tr>
                  <th className="pb-2 pr-4 font-medium">Contract</th>
                  <th className="pb-2 pr-4 font-medium">Template</th>
                  <th className="pb-2 pr-4 font-medium">Revisions</th>
                  <th className="pb-2 pr-4 font-medium">Amount</th>
                  <th className="pb-2 pr-4 font-medium">Status</th>
                  <th className="pb-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((item) => (
                  <tr key={item.id} className="hover:bg-muted/40">
                    <td className="py-2.5 pr-4">
                      <p className="font-medium">{item.title}</p>
                      <p className="text-xs text-subtle">{item.client || "—"}</p>
                    </td>
                    <td className="pr-4 text-xs text-subtle">{item.templateName}</td>
                    <td className="pr-4 text-xs">{item.includedRevisions} incl.</td>
                    <td className="pr-4 font-medium">{money(item.totalAmount, item.currency)}</td>
                    <td className="pr-4">
                      <Badge tone={TONES[item.status]}>{item.status}</Badge>
                      {item.signedAt && <p className="mt-0.5 text-[12px] text-success">Signed by {item.signedByName || "client"}</p>}
                    </td>
                    <td className="whitespace-nowrap text-right">
                      <Button variant="ghost" size="iconSm" title="Copy E-Sign Link" aria-label="Copy E-Sign Link" onClick={() => {
                        const url = buildContractShareUrl(item, data.settings.name);
                        void navigator.clipboard.writeText(url);
                        if (item.status === "draft") updateContract(item.id, { status: "sent" });
                        toast.success("E-sign link copied!");
                      }}>
                        <Link2 className="h-3.5 w-3.5 text-primary" />
                      </Button>
                      <Button variant="ghost" size="iconSm" title="Preview / Print" aria-label="Preview" onClick={() => setPreview(item)}>
                        <FileText className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="iconSm" aria-label="Edit" onClick={() => openEdit(item)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="iconSm" className="text-danger" aria-label="Delete" onClick={() => setDeleteTarget({ id: item.id, title: item.title })}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={modalOpen} onOpenChange={setModalOpen} title={editing ? "Edit contract" : "New contract"} description="Use a template or link an existing quote/order.">
        <form onSubmit={save} className="space-y-4">
          {!editing && (extras.quotes.length > 0 || data.orders.length > 0) && (
            <div className="grid gap-3 rounded-xl border border-border/70 bg-muted/30 p-3 sm:grid-cols-2">
              <Field label="Prefill from Quote">
                <select className={sel} value={form.quoteId} onChange={(e) => prefillFromQuote(e.target.value)}>
                  <option value="">Select quote…</option>
                  {extras.quotes.map((qt) => <option key={qt.id} value={qt.id}>{qt.title} ({qt.client || "Client"})</option>)}
                </select>
              </Field>
              <Field label="Prefill from Order">
                <select className={sel} value={form.orderId} onChange={(e) => prefillFromOrder(e.target.value)}>
                  <option value="">Select order…</option>
                  {data.orders.map((ord) => <option key={ord.id} value={ord.id}>{ord.title} ({ord.client || "Client"})</option>)}
                </select>
              </Field>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Template">
              <select className={sel} value={form.templateId} onChange={(e) => {
                const tpl = TEMPLATES.find((t) => t.id === e.target.value) ?? TEMPLATES[0];
                const next = { ...form, templateId: tpl.id, paymentTerms: tpl.paymentTerms, includedRevisions: String(tpl.includedRevisions) };
                next.body = generateBody(next);
                setForm(next);
              }}>
                {TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
            <Field label="Status">
              <select className={sel} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as ContractStatus })}>
                <option value="draft">draft</option>
                <option value="sent">sent</option>
                <option value="signed">signed</option>
              </select>
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Contract title *"><Input required placeholder="e.g. Brand Identity Agreement" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
            <Field label="Client name"><Input placeholder="e.g. Acme Co" value={form.client} onChange={(e) => setForm({ ...form, client: e.target.value })} /></Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Total amount"><Input type="number" step="0.01" min="0" value={form.totalAmount} onChange={(e) => setForm({ ...form, totalAmount: e.target.value })} /></Field>
            <Field label="Currency">
              <select className={sel} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Included revisions"><Input type="number" min="0" step="1" value={form.includedRevisions} onChange={(e) => setForm({ ...form, includedRevisions: e.target.value })} /></Field>
          </div>

          <Field label="Scope summary"><textarea rows={2} className={ta} placeholder="Key deliverables…" value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })} /></Field>
          <Field label="Payment terms"><Input value={form.paymentTerms} onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })} /></Field>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-subtle">Agreement text</span>
              <Button type="button" size="sm" variant="ghost" className="h-7 text-xs text-primary" onClick={() => setForm({ ...form, body: generateBody(form) })}>
                Regenerate from template
              </Button>
            </div>
            <textarea rows={7} className={cn(ta, "font-mono text-xs")} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
          </div>

          <div className={modalActions}>
            <Button type="button" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">{editing ? "Save changes" : "Create contract"}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!preview} onOpenChange={(o) => !o && setPreview(null)} title="Contract preview">
        {preview && (
          <div className="space-y-4 text-sm">
            <div className="rounded-lg border bg-surface p-4 space-y-3">
              <div className="flex items-center justify-between border-b pb-2.5">
                <div>
                  <p className="font-bold">{preview.title}</p>
                  <p className="text-xs text-subtle">{preview.templateName} · {preview.client || "Client"}</p>
                </div>
                <Badge tone={TONES[preview.status]}>{preview.status}</Badge>
              </div>
              <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-md bg-muted/40 p-3 font-sans text-xs leading-relaxed">
                {preview.body}
              </pre>
              {preview.status === "signed" && (
                <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 p-2.5 text-xs text-success">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>Signed by <strong>{preview.signedByName}</strong>{preview.signedAt ? ` on ${format(parseISO(preview.signedAt), "MMM d, yyyy HH:mm")}` : ""}</span>
                </div>
              )}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button onClick={() => setPreview(null)}>Close</Button>
              <Button onClick={() => {
                const url = buildContractShareUrl(preview, data.settings.name);
                void navigator.clipboard.writeText(url);
                if (preview.status === "draft") updateContract(preview.id, { status: "sent" });
                toast.success("E-sign portal link copied!");
              }}>
                <Link2 className="h-4 w-4" />Copy E-Sign Link
              </Button>
              <Button variant="primary" onClick={() => printContract(preview)}>
                <Printer className="h-4 w-4" />Print / PDF
              </Button>
            </div>
          </div>
        )}
      </Modal>
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}
        title="Delete contract?"
        description={deleteTarget?.title ? `Are you sure you want to delete "${deleteTarget.title}"? This cannot be undone.` : "Are you sure you want to delete this contract? This cannot be undone."}
        confirmLabel="Delete contract"
        onConfirm={() => {
          if (!deleteTarget) return;
          removeContract(deleteTarget.id);
          toast.success("Contract deleted");
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
