import { toCsv, downloadFile } from "./csv";
import type { Data } from "@/store/types";

type Spec = { label: string; file: string; headers: string[]; rows: (d: Data) => (string | number | boolean | undefined)[][] };
export const EXPORTS: Record<string, Spec> = {
  orders: { label: "Orders", file: "orders", headers: ["Title", "Client", "Marketplace", "Currency", "Gross", "Fee %", "Fee", "Net", "Order date", "Due date", "Delivery", "Payment", "Description", "Notes"],
    rows: (d) => d.orders.map((o) => [o.title, o.client, o.marketplace, o.currency, o.gross, o.feePct, o.fee, o.net, o.orderDate, o.dueDate, o.delivery, o.payment, o.description, o.notes]) },
  income: { label: "Income", file: "income", headers: ["Date", "Source", "Category", "Marketplace", "Currency", "Amount", "Notes"],
    rows: (d) => d.income.map((i) => [i.date, i.source, i.category, i.marketplace, i.currency, i.amount, i.notes]) },
  expenses: { label: "Expenses", file: "expenses", headers: ["Date", "Category", "Payment method", "Currency", "Amount", "Recurring", "Cycle", "Notes"],
    rows: (d) => d.expenses.map((e) => [e.date, e.category, e.method, e.currency, e.amount, e.recurring, e.cycle, e.notes]) },
  subscriptions: { label: "Subscriptions", file: "subscriptions", headers: ["Name", "Provider", "Category", "Currency", "Amount", "Cycle", "Next billing", "Status"],
    rows: (d) => d.subscriptions.map((s) => [s.name, s.provider, s.category, s.currency, s.amount, s.cycle, s.nextBilling, s.status]) },
  tasks: { label: "Tasks", file: "tasks", headers: ["Title", "Type", "Priority", "Category", "Due", "Reminder", "Done"],
    rows: (d) => d.tasks.map((t) => [t.title, t.kind, t.priority, t.category, t.due, t.reminder, t.done]) },
  notes: { label: "Notes", file: "notes", headers: ["Title", "Category", "Pinned", "Created", "Updated", "Text"],
    // Notes are stored as sanitized HTML; export plain text.
    rows: (d) => d.notes.map((n) => [n.title, n.category, n.pinned, n.createdAt, n.updatedAt, new DOMParser().parseFromString(n.body, "text/html").body.textContent ?? ""]) },
};
export const stamp = () => new Date().toISOString().slice(0, 10);
export function exportCollection(key: keyof typeof EXPORTS, data: Data) {
  const s = EXPORTS[key]; downloadFile(`ordinadeck-${s.file}-${stamp()}.csv`, toCsv(s.headers, s.rows(data)));
  return s.rows(data).length;
}
export function exportBackup(data: Data) {
  downloadFile(`ordinadeck-backup-${stamp()}.json`, JSON.stringify({ app: "OrdinaDeck", exportedAt: new Date().toISOString(), data }, null, 2), "application/json");
}
