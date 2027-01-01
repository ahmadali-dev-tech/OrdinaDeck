import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { addMonths, addWeeks, addYears, differenceInCalendarDays, format, parseISO } from "date-fns";
import { toast } from "sonner";
import { toastUndoDelete } from "@/lib/undo";
import { Ban, CreditCard, Plus, RefreshCw, RotateCcw } from "lucide-react";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/dialog";
import { RecordList, type Col } from "@/components/records/RecordList";
import { SubscriptionForm, type SubValues } from "@/components/finance/forms";
import { StatCard } from "@/components/finance/parts";
import { useStore } from "@/store/store";
import { monthly } from "@/store/metrics";
import { money } from "@/lib/utils";
import type { Cycle, Subscription } from "@/store/types";

const advance = (iso: string, c: Cycle) => format({ weekly: addWeeks, monthly: addMonths, quarterly: (d: Date, n: number) => addMonths(d, 3 * n), yearly: addYears }[c](parseISO(iso), 1), "yyyy-MM-dd");
const days = (iso: string) => differenceInCalendarDays(parseISO(iso), new Date());

export default function Subscriptions() {
  const { data, add, update, remove } = useStore();
  const [params, setParams] = useSearchParams();
  const [form, setForm] = useState<Subscription | "new" | null>(null);
  const c = data.settings.currency;
  useEffect(() => { if (params.get("new")) { setForm("new"); setParams({}, { replace: true }); } }, [params, setParams]);

  const s = useMemo(() => {
    const act = data.subscriptions.filter((x) => x.status === "active");
    const inBase = act.filter((x) => x.currency === c);
    const m = inBase.reduce((a, x) => a + monthly(x.amount, x.cycle), 0);
    return { m, y: m * 12, active: act.length, cancelled: data.subscriptions.length - act.length, other: act.length - inBase.length,
      upcoming: act.filter((x) => days(x.nextBilling) <= 30).sort((a, b) => a.nextBilling.localeCompare(b.nextBilling)) };
  }, [data.subscriptions, c]);

  function renew(r: Subscription) {
    update("subscriptions", r.id, { nextBilling: advance(r.nextBilling, r.cycle) });
    add("expenses", { amount: r.amount, currency: r.currency, category: "Subscriptions", method: "Card", date: format(new Date(), "yyyy-MM-dd"), notes: `${r.name} renewal`, recurring: true, cycle: r.cycle });
    toast.success(`${r.name} renewed. Payment recorded as an expense.`);
  }
  function save(v: SubValues) {
    if (form && form !== "new") { update("subscriptions", form.id, v); toast.success("Subscription updated"); } else { add("subscriptions", v); toast.success("Subscription added"); }
    setForm(null);
  }
  const when = (r: Subscription) => { const d = days(r.nextBilling); return d < 0 ? `${-d}d overdue` : d === 0 ? "today" : `in ${d}d`; };
  const cols: Col<Subscription>[] = [
    { key: "name", label: "Service", sort: (r) => r.name.toLowerCase(), render: (r) => <div><p className="font-medium">{r.name}</p><p className="text-xs text-subtle">{r.provider || r.category}</p></div> },
    { key: "amount", label: "Amount", sort: (r) => r.amount, render: (r) => <span>{money(r.amount, r.currency)} <span className="text-xs text-subtle">/ {r.cycle}</span></span> },
    { key: "category", label: "Category", render: (r) => r.category },
    { key: "next", label: "Next billing", sort: (r) => r.nextBilling, render: (r) => r.status === "cancelled" ? <span className="text-subtle">—</span> : <div><p>{format(parseISO(r.nextBilling), "MMM d, yyyy")}</p><p className={"text-xs " + (days(r.nextBilling) < 0 ? "text-danger" : "text-subtle")}>{when(r)}</p></div> },
    { key: "status", label: "Status", render: (r) => <Badge tone={r.status === "active" ? "success" : "muted"}>{r.status}</Badge> },
  ];
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3"><p className="min-w-0 text-sm text-subtle">Recurring tools and services.</p>
        <Button variant="primary" size="sm" className="shrink-0 whitespace-nowrap" onClick={() => setForm("new")}><Plus className="h-4 w-4 shrink-0" />Add subscription</Button></div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard label="Monthly total" value={money(s.m, c)} /><StatCard label="Annual total" value={money(s.y, c)} />
        <StatCard label="Active" value={String(s.active)} /><StatCard label="Cancelled" value={String(s.cancelled)} />
      </div>
      {s.other > 0 && <p className="text-xs text-subtle">{s.other} active subscription(s) in other currencies are excluded from totals.</p>}
      <Card className="p-4"><h2 className="mb-3 text-sm font-semibold">Upcoming renewals (next 30 days)</h2>
        {s.upcoming.length === 0 ? <p className="py-3 text-xs text-subtle">No renewals due soon.</p> : (
          <div className="flex gap-3 overflow-x-auto">{s.upcoming.map((x) => (
            <div key={x.id} className={"min-w-[160px] rounded-lg border p-3 " + (days(x.nextBilling) < 0 ? "border-danger/50" : "")}>
              <p className="font-medium">{x.name}</p><p className="text-sm">{money(x.amount, x.currency)}</p><p className="mt-1 text-xs text-subtle">{format(parseISO(x.nextBilling), "MMM d")} · {when(x)}</p></div>))}</div>)}</Card>
      <RecordList rows={data.subscriptions} cols={cols} defaultSort={{ key: "next", dir: 1 }} text={(r) => `${r.name} ${r.provider} ${r.category}`}
        filters={[{ label: "Status", get: (r) => r.status }, { label: "Category", get: (r) => r.category }, { label: "Cycle", get: (r) => r.cycle }]}
        extra={(r) => <>
          {r.status === "active" && <Button variant="ghost" size="iconSm" aria-label="Mark renewed" title="Mark renewed" onClick={() => renew(r)}><RefreshCw className="h-3.5 w-3.5" /></Button>}
          <Button variant="ghost" size="iconSm" aria-label={r.status === "active" ? "Cancel subscription" : "Reactivate"} title={r.status === "active" ? "Cancel subscription" : "Reactivate"}
            onClick={() => { update("subscriptions", r.id, { status: r.status === "active" ? "cancelled" : "active" }); toast.success(r.status === "active" ? "Subscription cancelled" : "Subscription reactivated"); }}>
            {r.status === "active" ? <Ban className="h-3.5 w-3.5" /> : <RotateCcw className="h-3.5 w-3.5" />}</Button></>}
        onEdit={setForm} onDelete={(r) => { remove("subscriptions", r.id); toastUndoDelete(`Deleted "${r.name}"`, () => { const { id: _id, ...rest } = r; add("subscriptions", rest); }); }}
        deleteNote="This removes the subscription. Past expense records stay."
        empty={{ action: { label: "Add subscription", onClick: () => setForm("new") }, icon: CreditCard, title: "No subscriptions yet", hint: "Add services like Figma or Adobe to track monthly and annual spend." }} />
      <Modal open={!!form} onOpenChange={(o) => !o && setForm(null)} title={form === "new" ? "Add subscription" : "Edit subscription"}>
        {form && <SubscriptionForm initial={form === "new" ? undefined : form} onSubmit={save} onCancel={() => setForm(null)} />}</Modal>
    </div>
  );
}
