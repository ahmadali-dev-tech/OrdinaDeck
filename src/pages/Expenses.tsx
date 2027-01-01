import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { toast } from "sonner";
import { Plus, Repeat, Wallet } from "lucide-react";
import { Badge, Button } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/dialog";
import { AttachmentSection } from "@/components/ui/attachments";
import { RecordList, type Col } from "@/components/records/RecordList";
import { ExpenseForm, type ExpenseValues } from "@/components/finance/forms";
import { BarList, MonthBars, StatCard, groupSum, vsLast } from "@/components/finance/parts";
import { useStore } from "@/store/store";
import { monthly, monthlySeries, sumMonth } from "@/store/metrics";
import { useExtras } from "@/lib/workspaceExtras";
import { toastUndoDelete } from "@/lib/undo";
import { money } from "@/lib/utils";
import type { Expense } from "@/store/types";

export default function Expenses() {
  const { data, add, update, remove } = useStore();
  const { uploadAttachment } = useExtras();
  const [params, setParams] = useSearchParams();
  const [form, setForm] = useState<Expense | "new" | null>(null);
  const [pendingReceipt, setPendingReceipt] = useState<File | null>(null);
  const c = data.settings.currency;
  useEffect(() => { if (params.get("new")) { setForm("new"); setParams({}, { replace: true }); } }, [params, setParams]);

  const s = useMemo(() => {
    const base = data.expenses.filter((e) => e.currency === c);
    const mk = format(new Date(), "yyyy-MM");
    const cats = groupSum(base.filter((e) => e.date.slice(0, 7) === mk), (e) => e.category);
    return { cur: sumMonth(data.expenses, c, 0), prev: sumMonth(data.expenses, c, 1), total: base.reduce((a, e) => a + e.amount, 0), cats,
      recurring: base.filter((e) => e.recurring).reduce((a, e) => a + monthly(e.amount, e.cycle ?? "monthly"), 0),
      series: monthlySeries(data.expenses, c), other: data.expenses.length - base.length };
  }, [data.expenses, c]);

  const cols: Col<Expense>[] = [
    { key: "date", label: "Date", sort: (r) => r.date, render: (r) => format(parseISO(r.date), "MMM d, yyyy") },
    { key: "category", label: "Category", sort: (r) => r.category.toLowerCase(), render: (r) => <div><p className="font-medium">{r.category}</p>{r.notes && <p className="max-w-[240px] truncate text-xs text-subtle">{r.notes}</p>}</div> },
    { key: "method", label: "Method", render: (r) => r.method },
    { key: "rec", label: "Recurring", render: (r) => r.recurring ? <Badge tone="primary"><Repeat className="mr-1 h-3 w-3" />{r.cycle ?? "monthly"}</Badge> : <span className="text-subtle">—</span> },
    { key: "amount", label: "Amount", sort: (r) => r.amount, render: (r) => <span className="font-medium text-danger">{money(r.amount, r.currency)}</span> },
  ];
  function save(v: ExpenseValues) {
    const rec = { ...v, cycle: v.recurring ? v.cycle : undefined };
    let targetId: string;
    if (form && form !== "new") {
      update("expenses", form.id, rec);
      targetId = form.id;
      toast.success("Expense updated");
    } else {
      targetId = add("expenses", rec);
      toast.success("Expense added");
    }
    if (pendingReceipt) {
      void uploadAttachment("expense", targetId, pendingReceipt).catch(() => {});
      setPendingReceipt(null);
    }
    setForm(null);
  }
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3"><p className="min-w-0 text-sm text-subtle">Business costs, tools and overheads.</p>
        <Button variant="primary" size="sm" className="shrink-0 whitespace-nowrap" onClick={() => { setPendingReceipt(null); setForm("new"); }}><Plus className="h-4 w-4 shrink-0" />Add expense</Button></div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard label="This month" value={money(s.cur, c)} sub={vsLast(s.cur, s.prev)} tone="text-danger" />
        <StatCard label="Last month" value={money(s.prev, c)} />
        <StatCard label="All-time total" value={money(s.total, c)} />
        <StatCard label="Recurring (per month)" value={money(s.recurring, c)} sub="From expenses marked recurring" />
      </div>
      {s.other > 0 && <p className="text-xs text-subtle">{s.other} record(s) in other currencies are excluded from these statistics.</p>}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2"><MonthBars title="Expenses by month" data={s.series} currency={c} color="hsl(var(--danger))" /></div>
        <BarList title="This month by category" items={s.cats} currency={c} empty="No expenses this month" />
      </div>
      <RecordList rows={data.expenses} cols={cols} defaultSort={{ key: "date", dir: -1 }} dateOf={(r) => r.date}
        text={(r) => `${r.category} ${r.method} ${r.notes}`}
        filters={[{ label: "Category", get: (r) => r.category }, { label: "Method", get: (r) => r.method }, { label: "Type", get: (r) => (r.recurring ? "Recurring" : "One-time") }]}
        onEdit={(r) => { setPendingReceipt(null); setForm(r); }}
        onDelete={(r) => {
          remove("expenses", r.id);
          toastUndoDelete(`Deleted ${money(r.amount, r.currency)} expense`, () => {
            const { id: _id, ...rest } = r;
            add("expenses", rest);
          });
        }}
        empty={{ action: { label: "Add expense", onClick: () => setForm("new") }, icon: Wallet, title: "No expenses recorded", hint: "Track software, equipment and other costs to see your real profit." }} />
      <Modal open={!!form} onOpenChange={(o) => { if (!o) { setForm(null); setPendingReceipt(null); } }} title={form === "new" ? "Add expense" : "Edit expense"}>
        {form && <div className="space-y-4"><ExpenseForm initial={form === "new" ? undefined : form} onSubmit={save} onCancel={() => { setForm(null); setPendingReceipt(null); }} onReceiptFile={setPendingReceipt} />{form !== "new" && <AttachmentSection entityType="expense" entityId={form.id} label="Receipts" />}</div>}</Modal>
    </div>
  );
}
