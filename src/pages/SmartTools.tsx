import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CalendarClock,
  CheckCircle2,
  FileCheck2,
  Lightbulb,
  Mail,
  Sparkles,
} from "lucide-react";
import { Badge, Button, Card, Checkbox, Input } from "@/components/ui/primitives";
import { Field, sel, ta } from "@/components/ui/form";
import { useStore } from "@/store/store";
import { useExtras } from "@/lib/workspaceExtras";
import { calcFee, CURRENCIES } from "@/lib/fees";
import { money, cn } from "@/lib/utils";
import { buildQuoteShareUrl } from "@/lib/shareLink";
import {
  computeWeeklyCapacity,
  generateCoachTips,
  parseMessageToDraft,
  suggestProjectPrice,
  type Complexity,
  type ParsedMessageDraft,
} from "@/lib/smartAI";

type TabId = "email" | "coach" | "pricing" | "capacity";

const TABS: { id: TabId; label: string; icon: React.ElementType }[] = [
  { id: "email", label: "Email-to-Order", icon: Mail },
  { id: "coach", label: "Business Coach", icon: Lightbulb },
  { id: "pricing", label: "Pricing Assistant", icon: Calculator },
  { id: "capacity", label: "Capacity Planner", icon: CalendarClock },
];

const SAMPLE_EMAIL = `From: Sara Khan <sara@acme.co>
Subject: Redesign checkout page
Hi Ali, we need a clean redesign of our Shopify checkout flow. Budget is $450 USD via Direct transfer. Can you deliver by 2026-12-30? Urgent!`;

export default function SmartTools() {
  const { data, add } = useStore();
  const { extras, addQuote, addLead, setWeeklyCapacityHours, setOrderEstimatedHours } = useExtras();
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();

  const initialTab = params.get("tab") as TabId | null;
  const [tab, setTabState] = useState<TabId>(
    initialTab && TABS.some((t) => t.id === initialTab) ? initialTab : "email",
  );
  const setTab = (next: TabId) => {
    setTabState(next);
    setParams({ tab: next }, { replace: true });
  };

  const base = data.settings.currency;

  /* -------------------- 6. Email-to-Order state -------------------- */
  const [rawMsg, setRawMsg] = useState("");
  const [draft, setDraft] = useState<ParsedMessageDraft | null>(null);

  const handleParse = () => {
    if (!rawMsg.trim()) return toast.error("Paste an email or client message first");
    const parsed = parseMessageToDraft(rawMsg, data.settings);
    setDraft(parsed);
    toast.success(`Parsed as ${parsed.intent} (${parsed.confidence} confidence)`);
  };

  const commitDraft = () => {
    if (!draft) return;
    if (!draft.title.trim()) return toast.error("Title is required");
    if (draft.intent === "order") {
      const mp = data.settings.marketplaces.find((m) => m.name === draft.marketplace);
      const feePct = mp?.feePct ?? 0;
      const gross = Math.max(0, Number(draft.amount) || 0);
      const { fee, net } = calcFee(gross, feePct);
      add("orders", {
        title: draft.title.trim(),
        client: draft.client.trim(),
        marketplace: draft.marketplace,
        description: draft.notes,
        gross,
        currency: draft.currency,
        feePct,
        fee,
        net,
        orderDate: format(new Date(), "yyyy-MM-dd"),
        dueDate: draft.dueDate || undefined,
        delivery: "pending",
        payment: "unpaid",
        notes: "Created via Email-to-Order AI parser",
      });
      toast.success(`Order "${draft.title}" created!`);
      setDraft(null);
      setRawMsg("");
      nav("/orders");
    } else if (draft.intent === "task") {
      add("tasks", {
        title: draft.title.trim(),
        kind: "work",
        due: draft.dueDate || undefined,
        priority: draft.priority,
        category: "Client",
        done: false,
        createdAt: new Date().toISOString(),
      });
      toast.success(`Task "${draft.title}" created!`);
      setDraft(null);
      setRawMsg("");
      nav("/tasks");
    } else {
      addLead({
        title: draft.title.trim(),
        client: draft.client.trim(),
        source: "Email",
        estimatedValue: Math.max(0, Number(draft.amount) || 0),
        currency: draft.currency,
        stage: "inquiry",
        notes: draft.notes,
      });
      toast.success(`Lead "${draft.title}" added to pipeline!`);
      setDraft(null);
      setRawMsg("");
      nav("/leads");
    }
  };

  /* -------------------- 7. Weekly Business Coach -------------------- */
  const coachTips = useMemo(() => generateCoachTips(data, extras), [data, extras]);

  /* -------------------- 8. Pricing Assistant state -------------------- */
  const [priceTitle, setPriceTitle] = useState("");
  const [priceHours, setPriceHours] = useState("10");
  const [priceRate, setPriceRate] = useState(() => localStorage.getItem("ordinadeck:hourly-rate") || "50");
  const [priceComplexity, setPriceComplexity] = useState<Complexity>("standard");
  const [priceMp, setPriceMp] = useState(data.settings.marketplaces[0]?.name ?? "Direct");
  const [priceRush, setPriceRush] = useState(false);

  const selectedFeePct = data.settings.marketplaces.find((m) => m.name === priceMp)?.feePct ?? 0;
  const priceResult = useMemo(
    () =>
      suggestProjectPrice(
        {
          title: priceTitle,
          estimatedHours: Number(priceHours) || 1,
          hourlyRate: Number(priceRate) || 1,
          complexity: priceComplexity,
          marketplaceFeePct: selectedFeePct,
          rush: priceRush,
        },
        data,
        extras,
      ),
    [priceTitle, priceHours, priceRate, priceComplexity, selectedFeePct, priceRush, data, extras],
  );

  const createQuoteFromPrice = (amount: number, tier: string) => {
    localStorage.setItem("ordinadeck:hourly-rate", priceRate);
    const title = priceTitle.trim() || "Custom Project Proposal";
    const created = addQuote({
      title,
      client: "",
      marketplace: priceMp,
      scope: `${tier} estimate (${priceHours} hrs, ${priceComplexity}${priceRush ? ", rush delivery" : ""}).`,
      gross: amount,
      currency: base,
      feePct: selectedFeePct,
      status: "draft",
      notes: priceResult.reasoning,
    });
    const url = buildQuoteShareUrl(created, data.settings.name);
    void navigator.clipboard?.writeText(url);
    toast.success(`Quote (${money(amount, base)}) created & portal link copied!`);
    nav("/quotes");
  };

  /* -------------------- 9. Capacity Planner -------------------- */
  const capacity = useMemo(() => computeWeeklyCapacity(data, extras), [data, extras]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-subtle">Smart helpers to turn messages into work, coach your margins, price accurately, and prevent overbooking.</p>
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-surface p-1">
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                  tab === t.id ? "bg-primary-soft text-primary" : "text-subtle hover:bg-muted hover:text-fg",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 6. EMAIL-TO-ORDER */}
      {tab === "email" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Paste client email or WhatsApp message</h2>
              <button
                type="button"
                className="text-xs font-medium text-primary hover:underline"
                onClick={() => setRawMsg(SAMPLE_EMAIL)}
              >
                Load sample
              </button>
            </div>
            <textarea
              rows={9}
              className={ta}
              placeholder="Paste any client email, DM, or forwarded WhatsApp message here…"
              value={rawMsg}
              onChange={(e) => setRawMsg(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              {rawMsg && (
                <Button size="sm" variant="ghost" onClick={() => { setRawMsg(""); setDraft(null); }}>
                  Clear
                </Button>
              )}
              <Button size="sm" variant="primary" onClick={handleParse}>
                <Sparkles className="h-4 w-4" />Extract Order / Task
              </Button>
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Extracted draft</h2>
              {draft && (
                <Badge tone={draft.confidence === "high" ? "success" : draft.confidence === "medium" ? "primary" : "warn"}>
                  {draft.confidence} confidence
                </Badge>
              )}
            </div>

            {!draft ? (
              <div className="flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-border p-6 text-center text-xs text-subtle">
                <Mail className="mb-2 h-8 w-8 opacity-50" />
                Paste a message on the left and click <strong>Extract Order / Task</strong> to auto-fill details.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  {(["order", "task", "lead"] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setDraft({ ...draft, intent: k })}
                      className={cn(
                        "rounded-lg border px-2 py-1.5 text-xs font-semibold capitalize",
                        draft.intent === k ? "border-primary bg-primary-soft text-primary" : "border-border text-subtle hover:bg-muted",
                      )}
                    >
                      {k}
                    </button>
                  ))}
                </div>
                <Field label="Title">
                  <Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Client">
                    <Input value={draft.client} onChange={(e) => setDraft({ ...draft, client: e.target.value })} />
                  </Field>
                  <Field label="Due date">
                    <Input type="date" value={draft.dueDate || ""} onChange={(e) => setDraft({ ...draft, dueDate: e.target.value || undefined })} />
                  </Field>
                </div>
                {draft.intent !== "task" ? (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field label="Amount">
                      <Input type="number" step="0.01" value={draft.amount || ""} onChange={(e) => setDraft({ ...draft, amount: Number(e.target.value) || 0 })} />
                    </Field>
                    <Field label="Currency">
                      <select className={sel} value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value })}>
                        {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
                      </select>
                    </Field>
                    <Field label="Marketplace">
                      <Input value={draft.marketplace} onChange={(e) => setDraft({ ...draft, marketplace: e.target.value })} />
                    </Field>
                  </div>
                ) : (
                  <Field label="Priority">
                    <select className={sel} value={draft.priority} onChange={(e) => setDraft({ ...draft, priority: e.target.value as ParsedMessageDraft["priority"] })}>
                      <option value="low">low</option>
                      <option value="medium">medium</option>
                      <option value="high">high</option>
                    </select>
                  </Field>
                )}
                <Button variant="primary" size="sm" className="w-full" onClick={commitDraft}>
                  <CheckCircle2 className="h-4 w-4" />
                  Create {draft.intent}
                </Button>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* 7. WEEKLY BUSINESS COACH */}
      {tab === "coach" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-subtle">Actionable weekly advice computed live from your orders, fees, revisions, subcontractors, and capacity.</p>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                const prompt = `Here are my weekly business coach insights:\n${coachTips.map((t, i) => `${i + 1}. ${t.title} (${t.badge}): ${t.detail}`).join("\n")}\nGive me a focused 3-step action plan for this week.`;
                nav("/assistant", { state: { prompt } });
              }}
            >
              <Sparkles className="h-4 w-4" />Ask AI for 3-step plan
            </Button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {coachTips.map((tip) => (
              <Card
                key={tip.id}
                className={cn(
                  "flex flex-col justify-between p-5 space-y-3",
                  tip.severity === "risk" && "border-danger/40 bg-danger/5",
                  tip.severity === "warn" && "border-warn/40 bg-warn/5",
                )}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold">{tip.title}</h3>
                    <Badge tone={tip.severity === "risk" ? "danger" : tip.severity === "warn" ? "warn" : tip.severity === "win" ? "success" : "primary"}>
                      {tip.badge}
                    </Badge>
                  </div>
                  <p className="text-xs leading-relaxed text-subtle">{tip.detail}</p>
                </div>
                <div className="pt-1">
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-primary" onClick={() => nav(tip.actionTo)}>
                    {tip.actionLabel} <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* 8. PRICING ASSISTANT */}
      {tab === "pricing" && (
        <div className="grid gap-4 lg:grid-cols-5">
          <Card className="p-5 space-y-3 lg:col-span-2">
            <h2 className="text-sm font-semibold">Project inputs</h2>
            <Field label="Project title / keywords">
              <Input placeholder="e.g. Shopify Landing Page" value={priceTitle} onChange={(e) => setPriceTitle(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Estimated hours">
                <Input type="number" min="1" step="0.5" value={priceHours} onChange={(e) => setPriceHours(e.target.value)} />
              </Field>
              <Field label={`Target rate (${base}/hr)`}>
                <Input type="number" min="1" step="1" value={priceRate} onChange={(e) => setPriceRate(e.target.value)} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Complexity">
                <select className={sel} value={priceComplexity} onChange={(e) => setPriceComplexity(e.target.value as Complexity)}>
                  <option value="simple">Simple (0.9×)</option>
                  <option value="standard">Standard (1.0×)</option>
                  <option value="complex">Complex (1.35×)</option>
                </select>
              </Field>
              <Field label="Marketplace">
                <select className={sel} value={priceMp} onChange={(e) => setPriceMp(e.target.value)}>
                  {data.settings.marketplaces.map((m) => (
                    <option key={m.name} value={m.name}>{m.name} ({m.feePct}% fee)</option>
                  ))}
                </select>
              </Field>
            </div>
            <Checkbox label="Rush delivery (+25% urgency fee)" checked={priceRush} onChange={(e) => setPriceRush(e.target.checked)} />
          </Card>

          <Card className="p-5 space-y-4 lg:col-span-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Suggested pricing ({base})</h2>
              <Badge tone="primary">{selectedFeePct}% fee grossed up</Badge>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { label: "Budget", amt: priceResult.budget, cls: "border-border" },
                { label: "Recommended", amt: priceResult.recommended, cls: "border-primary bg-primary-soft/30" },
                { label: "Premium", amt: priceResult.premium, cls: "border-success/40 bg-success/5" },
              ].map((tier) => (
                <div key={tier.label} className={cn("rounded-xl border p-4 space-y-2", tier.cls)}>
                  <p className="text-xs font-medium text-subtle">{tier.label}</p>
                  <p className="text-2xl font-bold">{money(tier.amt, base)}</p>
                  <p className="text-[11px] text-subtle">
                    Keep ~{money(Math.round(tier.amt * (1 - selectedFeePct / 100)), base)} after fee
                  </p>
                  <Button
                    size="sm"
                    variant={tier.label === "Recommended" ? "primary" : "outline"}
                    className="w-full"
                    onClick={() => createQuoteFromPrice(tier.amt, tier.label)}
                  >
                    <FileCheck2 className="h-3.5 w-3.5" />Create Quote
                  </Button>
                </div>
              ))}
            </div>
            <p className="rounded-lg bg-muted/40 p-3 text-xs leading-relaxed text-subtle">{priceResult.reasoning}</p>
            {priceResult.similarOrders.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-subtle">Similar past orders matched</p>
                <ul className="divide-y rounded-lg border text-xs">
                  {priceResult.similarOrders.map((o) => (
                    <li key={o.id} className="flex items-center justify-between px-3 py-2">
                      <span className="font-medium">{o.title} <span className="text-subtle">· {o.client || "Client"}</span></span>
                      <span className="font-semibold text-success">{money(o.gross, o.currency)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* 9. CAPACITY PLANNER */}
      {tab === "capacity" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-4">
              <p className="text-xs text-subtle">Weekly capacity</p>
              <div className="mt-1 flex items-center gap-2">
                <Input
                  type="number"
                  min={1}
                  max={120}
                  className="h-8 w-20 font-semibold"
                  value={extras.weeklyCapacityHours}
                  onChange={(e) => setWeeklyCapacityHours(Number(e.target.value) || 40)}
                />
                <span className="text-xs text-subtle">hrs / week</span>
              </div>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-subtle">Booked (remaining)</p>
              <p className="mt-1 text-xl font-semibold text-primary">{capacity.remainingBookedHours.toFixed(1)} hrs</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-subtle">Logged this week</p>
              <p className="mt-1 text-xl font-semibold">{capacity.loggedThisWeek.toFixed(1)} hrs</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-subtle">{capacity.freeHours >= 0 ? "Available left" : "Overbooked by"}</p>
              <p className={cn("mt-1 text-xl font-semibold", capacity.freeHours < 0 ? "text-danger" : "text-success")}>
                {Math.abs(capacity.freeHours).toFixed(1)} hrs
              </p>
            </Card>
          </div>

          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold">Weekly utilization</span>
              <span className={cn("font-bold", capacity.utilizationPct > 100 ? "text-danger" : capacity.utilizationPct >= 80 ? "text-warn" : "text-success")}>
                {capacity.utilizationPct}%
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-border">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  capacity.utilizationPct > 100 ? "bg-danger" : capacity.utilizationPct >= 80 ? "bg-warn" : "bg-success",
                )}
                style={{ width: `${Math.min(100, capacity.utilizationPct)}%` }}
              />
            </div>
            {capacity.utilizationPct > 100 && (
              <div className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Overbooking warning: you are booked {Math.abs(capacity.freeHours).toFixed(1)} hours over your weekly capacity. Consider delegating to a subcontractor or extending deadlines.
              </div>
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-semibold">Active &amp; pending orders workload</h2>
            {capacity.activeItems.length === 0 ? (
              <p className="py-6 text-center text-xs text-subtle">No active or pending orders right now — your schedule is wide open!</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-subtle">
                    <tr>
                      <th className="pb-2 pr-4 font-medium">Order</th>
                      <th className="pb-2 pr-4 font-medium">Due</th>
                      <th className="pb-2 pr-4 font-medium">Est. hours</th>
                      <th className="pb-2 pr-4 font-medium">Logged</th>
                      <th className="pb-2 text-right font-medium">Remaining</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {capacity.activeItems.map(({ order, estimatedHours, loggedHours, remainingHours, dueSoon }) => (
                      <tr key={order.id}>
                        <td className="py-2.5 pr-4">
                          <p className="font-medium">{order.title}</p>
                          <p className="text-xs text-subtle">{order.client || "Client"}</p>
                        </td>
                        <td className="pr-4 text-xs">
                          {order.dueDate ? (
                            <Badge tone={dueSoon ? "warn" : "muted"}>{order.dueDate}</Badge>
                          ) : "—"}
                        </td>
                        <td className="pr-4">
                          <Input
                            type="number"
                            min={0}
                            step={0.5}
                            className="h-8 w-20 text-xs"
                            value={estimatedHours}
                            onChange={(e) => setOrderEstimatedHours(order.id, Number(e.target.value) || 0)}
                          />
                        </td>
                        <td className="pr-4 text-xs text-subtle">{loggedHours.toFixed(1)} hrs</td>
                        <td className="text-right font-semibold text-primary">{remainingHours.toFixed(1)} hrs</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
