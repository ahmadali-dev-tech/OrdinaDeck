import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { toast } from "sonner";
import { ArrowRight, CheckCircle2, FileCheck2, LayoutGrid, List, Pencil, Plus, Search, Trash2, TrendingUp, XCircle } from "lucide-react";
import { Badge, Button, Card, EmptyState, Input } from "@/components/ui/primitives";
import { ConfirmModal, Modal, modalActions } from "@/components/ui/dialog";
import { Field, sel, ta } from "@/components/ui/form";
import { useStore } from "@/store/store";
import { useExtras, type Lead, type LeadStage } from "@/lib/workspaceExtras";
import { CURRENCIES } from "@/lib/fees";
import { convertAmount } from "@/lib/currency";
import { cn, money } from "@/lib/utils";
import { buildQuoteShareUrl } from "@/lib/shareLink";

const STAGES: { id: LeadStage; label: string; tone: "muted" | "primary" | "success" | "danger" }[] = [
  { id: "inquiry", label: "Inquiry", tone: "muted" },
  { id: "quote_sent", label: "Quote Sent", tone: "primary" },
  { id: "won", label: "Won", tone: "success" },
  { id: "lost", label: "Lost", tone: "danger" },
];

const SOURCES = ["Direct", "Referral", "WhatsApp", "Website", "Upwork", "Fiverr", "LinkedIn", "Social Media", "Other"];

export default function Leads() {
  const { data } = useStore();
  const { extras, addLead, updateLead, removeLead, addQuote } = useExtras();
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name?: string } | null>(null);
  const nav = useNavigate();

  const [view, setView] = useState<"board" | "list">("board");
  const [q, setQ] = useState("");
  const [stageFilter, setStageFilter] = useState<string>("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Lead | null>(null);

  const base = data.settings.currency;
  const val = (amt: number, cur: string) =>
    extras.useConversion ? convertAmount(amt, cur, base, extras.exchangeRates) : cur === base ? amt : 0;

  const [form, setForm] = useState({
    title: "",
    client: "",
    email: "",
    phone: "",
    source: SOURCES[0],
    estimatedValue: "",
    currency: base,
    stage: "inquiry" as LeadStage,
    notes: "",
  });

  const openNew = (stage: LeadStage = "inquiry") => {
    setEditing(null);
    setForm({
      title: "",
      client: "",
      email: "",
      phone: "",
      source: SOURCES[0],
      estimatedValue: "",
      currency: base,
      stage,
      notes: "",
    });
    setModalOpen(true);
  };

  const openEdit = (lead: Lead) => {
    setEditing(lead);
    setForm({
      title: lead.title,
      client: lead.client,
      email: lead.email ?? "",
      phone: lead.phone ?? "",
      source: lead.source || "Direct",
      estimatedValue: lead.estimatedValue ? String(lead.estimatedValue) : "",
      currency: lead.currency,
      stage: lead.stage,
      notes: lead.notes,
    });
    setModalOpen(true);
  };

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return extras.leads.filter(
      (l) =>
        (!stageFilter || l.stage === stageFilter) &&
        (!s ||
          l.title.toLowerCase().includes(s) ||
          l.client.toLowerCase().includes(s) ||
          l.source.toLowerCase().includes(s)),
    );
  }, [extras.leads, q, stageFilter]);

  const stats = useMemo(() => {
    const total = extras.leads.length;
    const inquiries = extras.leads.filter((l) => l.stage === "inquiry").length;
    const quoteSent = extras.leads.filter((l) => l.stage === "quote_sent").length;
    const won = extras.leads.filter((l) => l.stage === "won").length;
    const lost = extras.leads.filter((l) => l.stage === "lost").length;
    const decided = won + lost;
    const conversionRate = decided > 0 ? Math.round((won / decided) * 100) : total > 0 ? Math.round((won / total) * 100) : 0;
    const pipelineValue = extras.leads
      .filter((l) => l.stage === "inquiry" || l.stage === "quote_sent")
      .reduce((s, l) => s + val(l.estimatedValue, l.currency), 0);
    return { total, inquiries, quoteSent, won, lost, decided, conversionRate, pipelineValue };
  }, [extras.leads, base, extras.useConversion, extras.exchangeRates]);

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return toast.error("Enter a lead title");
    const payload = {
      title: form.title.trim(),
      client: form.client.trim(),
      email: form.email.trim() || undefined,
      phone: form.phone.trim() || undefined,
      source: form.source,
      estimatedValue: Math.max(0, Number(form.estimatedValue) || 0),
      currency: form.currency,
      stage: form.stage,
      notes: form.notes,
    };
    if (editing) {
      updateLead(editing.id, payload);
      toast.success("Lead updated");
    } else {
      addLead(payload);
      toast.success("Lead added to pipeline");
    }
    setModalOpen(false);
  }

  function convertToQuote(lead: Lead) {
    if (lead.quoteId) {
      nav("/quotes");
      return;
    }
    const mp = data.settings.marketplaces[0];
    const createdQuote = addQuote({
      title: lead.title,
      client: lead.client,
      marketplace: mp?.name ?? "Direct",
      scope: lead.notes || `Proposal for ${lead.title}`,
      gross: lead.estimatedValue > 0 ? lead.estimatedValue : 100,
      currency: lead.currency,
      feePct: mp?.feePct ?? 0,
      status: "sent",
      notes: lead.notes,
    });
    updateLead(lead.id, { stage: "quote_sent", quoteId: createdQuote.id });
    const url = buildQuoteShareUrl(createdQuote, data.settings.name);
    toast.success(`Quote created from "${lead.title}"`, {
      action: {
        label: "Copy link",
        onClick: () => {
          void navigator.clipboard.writeText(url);
          toast.success("Quote portal link copied");
        },
      },
    });
    nav("/quotes");
  }

  const stageMeta = (s: LeadStage) => STAGES.find((x) => x.id === s) ?? STAGES[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-subtle">Track inquiries from first contact to quote sent, won, or lost.</p>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-border bg-surface p-0.5">
            <button
              type="button"
              onClick={() => setView("board")}
              className={cn("inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium", view === "board" ? "bg-primary-soft text-primary" : "text-subtle hover:text-fg")}
            >
              <LayoutGrid className="h-3.5 w-3.5" />Board
            </button>
            <button
              type="button"
              onClick={() => setView("list")}
              className={cn("inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium", view === "list" ? "bg-primary-soft text-primary" : "text-subtle hover:text-fg")}
            >
              <List className="h-3.5 w-3.5" />List
            </button>
          </div>
          <Button variant="primary" size="sm" onClick={() => openNew("inquiry")}>
            <Plus className="h-4 w-4" />New lead
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs text-subtle">Active inquiries</p>
          <p className="mt-1 text-xl font-semibold">{stats.inquiries}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-subtle">Open pipeline ({base})</p>
          <p className="mt-1 text-xl font-semibold text-primary">{money(stats.pipelineValue, base)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-subtle">Conversion rate</p>
          <p className="mt-1 flex items-center gap-1.5 text-xl font-semibold text-success">
            <TrendingUp className="h-4 w-4" />
            {stats.conversionRate}%
          </p>
          <p className="text-[12px] text-subtle">{stats.won} won · {stats.lost} lost</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-subtle">Quotes sent</p>
          <p className="mt-1 text-xl font-semibold">{stats.quoteSent}</p>
        </Card>
      </div>

      <Card className="p-3">
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-[9px] h-[18px] w-[18px] text-subtle" />
            <Input className="h-9 pl-9" placeholder="Search leads, clients, or source…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {view === "list" && (
            <select aria-label="Lead stage" className={cn(sel, "h-9 w-auto")} value={stageFilter} onChange={(e) => setStageFilter(e.target.value)}>
              <option value="">All stages</option>
              {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          )}
        </div>
      </Card>

      {extras.leads.length === 0 ? (
        <Card>
          <EmptyState action={{ label: "New lead", onClick: () => openNew("inquiry") }}
            icon={TrendingUp}
            title="No leads in pipeline yet"
            hint="Log incoming client inquiries before sending a quote to track your conversion rate."
          />
        </Card>
      ) : view === "board" ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {STAGES.map((stage) => {
            const col = filtered.filter((l) => l.stage === stage.id);
            const colTotal = col.reduce((s, l) => s + val(l.estimatedValue, l.currency), 0);
            return (
              <div key={stage.id} className="flex flex-col rounded-2xl border border-border bg-muted/25 p-3">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge tone={stage.tone}>{stage.label}</Badge>
                    <span className="text-xs font-semibold text-subtle">{col.length}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openNew(stage.id)}
                    className="rounded-md p-1 text-subtle hover:bg-surface hover:text-fg"
                    aria-label={`Add lead to ${stage.label}`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                {colTotal > 0 && (
                  <p className="mb-2 text-[12px] font-medium text-subtle">{money(colTotal, base)}</p>
                )}
                <div className="space-y-2.5">
                  {col.map((lead) => (
                    <Card key={lead.id} className="p-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{lead.title}</p>
                          <p className="truncate text-xs text-subtle">{lead.client || "No client"} · {lead.source}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <Button variant="ghost" size="iconSm" aria-label="Edit lead" onClick={() => openEdit(lead)}>
                            <Pencil className="h-3 w-3" />
                          </Button>
                          <Button variant="ghost" size="iconSm" className="text-danger" aria-label="Delete lead" onClick={() => setDeleteTarget({ id: lead.id, name: lead.title || lead.client })}>
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                      {lead.estimatedValue > 0 && (
                        <p className="text-xs font-semibold text-primary">{money(lead.estimatedValue, lead.currency)}</p>
                      )}
                      {lead.notes && <p className="line-clamp-2 text-[12px] text-subtle">{lead.notes}</p>}
                      <div className="flex flex-wrap items-center gap-1 border-t border-border/60 pt-2">
                        {lead.stage === "inquiry" && (
                          <Button size="sm" variant="ghost" className="h-7 px-2 text-[12px] text-primary" onClick={() => convertToQuote(lead)}>
                            <FileCheck2 className="h-3 w-3" />Send quote
                          </Button>
                        )}
                        {lead.stage === "quote_sent" && (
                          <>
                            <Button size="sm" variant="ghost" className="h-7 px-2 text-[12px] text-success" onClick={() => { updateLead(lead.id, { stage: "won" }); toast.success("Lead marked Won"); }}>
                              <CheckCircle2 className="h-3 w-3" />Won
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7 px-2 text-[12px] text-danger" onClick={() => { updateLead(lead.id, { stage: "lost" }); toast.success("Lead marked Lost"); }}>
                              <XCircle className="h-3 w-3" />Lost
                            </Button>
                          </>
                        )}
                        {lead.stage === "won" && (
                          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-success">
                            <CheckCircle2 className="h-3 w-3" />Closed Won
                          </span>
                        )}
                        {lead.stage === "lost" && (
                          <Button size="sm" variant="ghost" className="h-7 px-2 text-[12px]" onClick={() => { updateLead(lead.id, { stage: "inquiry" }); toast.success("Reopened as inquiry"); }}>
                            <ArrowRight className="h-3 w-3" />Reopen
                          </Button>
                        )}
                      </div>
                    </Card>
                  ))}
                  {col.length === 0 && (
                    <p className="py-6 text-center text-xs text-subtle">No leads</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Card>
          <div className="overflow-x-auto px-3 pt-3">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-subtle">
                <tr>
                  <th className="pb-2 pr-4 font-medium">Lead</th>
                  <th className="pb-2 pr-4 font-medium">Source</th>
                  <th className="pb-2 pr-4 font-medium">Est. Value</th>
                  <th className="pb-2 pr-4 font-medium">Stage</th>
                  <th className="pb-2 pr-4 font-medium">Created</th>
                  <th className="pb-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.map((lead) => (
                  <tr key={lead.id} className="hover:bg-muted/40">
                    <td className="py-2.5 pr-4">
                      <p className="font-medium">{lead.title}</p>
                      <p className="text-xs text-subtle">{lead.client || "—"}{lead.email ? ` · ${lead.email}` : ""}</p>
                    </td>
                    <td className="pr-4">{lead.source}</td>
                    <td className="pr-4 font-medium">{lead.estimatedValue > 0 ? money(lead.estimatedValue, lead.currency) : "—"}</td>
                    <td className="pr-4"><Badge tone={stageMeta(lead.stage).tone}>{stageMeta(lead.stage).label}</Badge></td>
                    <td className="pr-4 text-subtle">{format(parseISO(lead.createdAt), "MMM d, yyyy")}</td>
                    <td className="whitespace-nowrap text-right">
                      {lead.stage !== "won" && lead.stage !== "lost" && (
                        <Button variant="ghost" size="sm" className="h-8 text-primary" onClick={() => convertToQuote(lead)}>
                          <FileCheck2 className="h-3.5 w-3.5" />{lead.quoteId ? "View Quote" : "Create Quote"}
                        </Button>
                      )}
                      <Button variant="ghost" size="iconSm" aria-label="Edit" onClick={() => openEdit(lead)}><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button variant="ghost" size="iconSm" className="text-danger" aria-label="Delete" onClick={() => setDeleteTarget({ id: lead.id, name: lead.title || lead.client })}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={modalOpen} onOpenChange={setModalOpen} title={editing ? "Edit lead" : "New lead"} description="Log an inquiry before sending a formal quote.">
        <form onSubmit={save} className="space-y-4">
          <Field label="Inquiry title *">
            <Input autoFocus placeholder="e.g. Shopify Store Redesign" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Client name"><Input placeholder="e.g. Sara Khan" value={form.client} onChange={(e) => setForm({ ...form, client: e.target.value })} /></Field>
            <Field label="Source">
              <select className={sel} value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>
                {SOURCES.map((s) => <option key={s}>{s}</option>)}
              </select>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Email"><Input type="email" placeholder="client@example.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="Phone / WhatsApp"><Input placeholder="+92 300 0000000" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Est. value"><Input type="number" step="0.01" min="0" value={form.estimatedValue} onChange={(e) => setForm({ ...form, estimatedValue: e.target.value })} /></Field>
            <Field label="Currency">
              <select className={sel} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Stage">
              <select className={sel} value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value as LeadStage })}>
                {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Inquiry notes"><textarea rows={3} className={ta} placeholder="Requirements, budget hints, timeline…" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          <div className={modalActions}>
            <Button type="button" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">{editing ? "Save changes" : "Add lead"}</Button>
          </div>
        </form>
      </Modal>
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}
        title="Delete lead?"
        description={deleteTarget?.name ? `Are you sure you want to delete "${deleteTarget.name}"? This cannot be undone.` : "Are you sure you want to delete this lead? This cannot be undone."}
        confirmLabel="Delete lead"
        onConfirm={() => {
          if (!deleteTarget) return;
          removeLead(deleteTarget.id);
          toast.success("Lead deleted");
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
