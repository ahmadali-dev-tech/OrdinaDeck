import { format } from "date-fns";
import type { Collection, Marketplace, Settings } from "./types";

export type Row = Record<string, unknown>;
export const TABLE: Record<Collection, string> = { orders: "orders", income: "income_transactions", expenses: "expense_transactions", subscriptions: "subscriptions", tasks: "tasks", notes: "notes" };
/** app field -> database column */
const MAP: Record<Collection, Record<string, string>> = {
  orders: { title: "title", client: "client_name", marketplace: "marketplace", description: "description", gross: "gross_amount", currency: "currency", feePct: "fee_pct", fee: "fee_amount", net: "net_amount", orderDate: "order_date", dueDate: "due_date", delivery: "delivery_status", payment: "payment_status", notes: "notes", incomeId: "income_id" },
  income: { amount: "amount", currency: "currency", source: "source", category: "category", marketplace: "marketplace", date: "payment_date", notes: "notes" },
  expenses: { amount: "amount", currency: "currency", category: "category", method: "payment_method", date: "expense_date", notes: "notes", recurring: "recurring", cycle: "recurrence_cycle" },
  subscriptions: { name: "name", provider: "provider", amount: "amount", currency: "currency", cycle: "billing_cycle", nextBilling: "next_billing_date", status: "status", category: "category", reminderDays: "reminder_days" },
  tasks: { title: "title", kind: "kind", due: "due_date", priority: "priority", category: "category", eventType: "event_type", done: "is_done", doing: "is_doing", reminder: "reminder_at", reminded: "reminded", createdAt: "created_at" },
  notes: { title: "title", body: "body", pinned: "pinned", category: "category", createdAt: "created_at" },
};
const READ_ONLY: Partial<Record<Collection, Record<string, string>>> = Object.fromEntries(
  (Object.keys(TABLE) as Collection[]).map((collection) => [collection, { updatedAt: "updated_at" }]),
);
const NUM = new Set(["gross", "feePct", "fee", "net", "amount"]);
const NOT_NULL_BOOL = new Set(["doing", "reminded", "recurring", "pinned", "done"]);
const BLANK_IS_NULL = new Set(["dueDate", "due", "orderDate", "date", "nextBilling", "reminder", "cycle", "incomeId"]);

/** App object (or partial patch) -> database row. Keys absent from the input are left out; explicit undefined becomes null. */
export function toRow(c: Collection, obj: Row): Row {
  const out: Row = {};
  for (const [k, col] of Object.entries(MAP[c])) {
    if (!(k in obj)) continue;
    let v = obj[k];
    if (NOT_NULL_BOOL.has(k)) v = !!v;
    else if (v === undefined || (v === "" && BLANK_IS_NULL.has(k))) v = null;
    else if (k === "reminder") { const d = new Date(String(v)); v = isNaN(+d) ? null : d.toISOString(); }
    out[col] = v;
  }
  return out;
}
export function fromRow(c: Collection, row: Row): Row & { id: string } {
  const out: Row = { id: String(row.id) };
  for (const [k, col] of [...Object.entries(MAP[c]), ...Object.entries(READ_ONLY[c] ?? {})]) {
    const v = row[col];
    if (v === null || v === undefined) continue;
    out[k] = NUM.has(k) ? Number(v) : k === "reminder" ? format(new Date(String(v)), "yyyy-MM-dd'T'HH:mm") : v;
  }
  return out as Row & { id: string };
}

export const prefsToRow = (p: Partial<Settings>): Row => {
  const r: Row = {};
  if (p.currency !== undefined) r.base_currency = p.currency;
  if (p.dark !== undefined) r.dark_mode = p.dark;
  if (p.voiceLang !== undefined) r.voice_lang = p.voiceLang;
  return r;
};
export const marketplacesToItems = (m: Marketplace[]) => m.map((x) => ({ name: x.name.trim(), fee_pct: x.feePct }));
