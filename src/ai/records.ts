import { addMonths, addWeeks, addYears, format, parseISO } from "date-fns";
import { calcFee, CURRENCIES } from "@/lib/fees";
import type { Cycle, Data, Order } from "@/store/types";
import { uid } from "@/lib/utils";
import type { AIResponse, Fields, Proposed, RecType } from "./types";

export interface Spec { key: string; label: string; kind: "text" | "number" | "date" | "datetime" | "select" | "textarea" | "checkbox"; required?: boolean; options?: string[] }
const CYCLES = ["weekly", "monthly", "quarterly", "yearly"];
export const META: Record<RecType, { label: string; to: string }> = {
  order: { label: "New order", to: "/orders" }, income: { label: "Income", to: "/income" }, expense: { label: "Expense", to: "/expenses" },
  subscription: { label: "Subscription", to: "/subscriptions" }, task: { label: "Task", to: "/tasks" }, note: { label: "Note", to: "/notes" },
  client: { label: "Client", to: "/clients" }, email: { label: "Email", to: "/clients" }, order_update: { label: "Order update", to: "/orders" },
};
export const SPECS: Record<RecType, Spec[]> = {
  order: [{ key: "title", label: "Title", kind: "text", required: true }, { key: "client", label: "Client", kind: "text" }, { key: "marketplace", label: "Marketplace", kind: "select", required: true }, { key: "amount", label: "Gross amount", kind: "number", required: true },
    { key: "currency", label: "Currency", kind: "select" }, { key: "feePct", label: "Platform fee %", kind: "number" }, { key: "dueDate", label: "Due date", kind: "date" }, { key: "delivery", label: "Delivery", kind: "select", options: ["pending", "active", "completed", "cancelled"] }, { key: "payment", label: "Payment", kind: "select", options: ["unpaid", "partial", "paid"] }],
  income: [{ key: "amount", label: "Amount", kind: "number", required: true }, { key: "currency", label: "Currency", kind: "select" }, { key: "source", label: "Source / client", kind: "text" }, { key: "marketplace", label: "Marketplace", kind: "select" }, { key: "category", label: "Category", kind: "text", required: true }, { key: "date", label: "Date", kind: "date", required: true }, { key: "notes", label: "Notes", kind: "text" }],
  expense: [{ key: "amount", label: "Amount", kind: "number", required: true }, { key: "currency", label: "Currency", kind: "select" }, { key: "category", label: "Category", kind: "text", required: true }, { key: "method", label: "Method", kind: "select", options: ["Card", "Bank transfer", "Cash", "PayPal", "Other"] }, { key: "date", label: "Date", kind: "date", required: true }, { key: "notes", label: "Notes", kind: "text" }],
  subscription: [{ key: "name", label: "Service", kind: "text", required: true }, { key: "amount", label: "Amount", kind: "number", required: true }, { key: "currency", label: "Currency", kind: "select" }, { key: "cycle", label: "Billing cycle", kind: "select", options: CYCLES }, { key: "nextBilling", label: "Next billing", kind: "date", required: true }, { key: "category", label: "Category", kind: "text" }, { key: "recordExpense", label: "Also record this payment as an expense", kind: "checkbox" }],
  task: [{ key: "title", label: "Task", kind: "text", required: true }, { key: "kind", label: "Type", kind: "select", options: ["work", "personal"] }, { key: "priority", label: "Priority", kind: "select", options: ["low", "medium", "high"] }, { key: "due", label: "Due date", kind: "date" }, { key: "reminder", label: "Reminder", kind: "datetime" }, { key: "category", label: "Category", kind: "text" }],
  note: [{ key: "title", label: "Title", kind: "text" }, { key: "body", label: "Note", kind: "textarea", required: true }, { key: "category", label: "Category", kind: "text" }],
  client: [{ key: "name", label: "Client name", kind: "text", required: true }, { key: "company", label: "Company", kind: "text" }, { key: "email", label: "Email", kind: "text" }, { key: "phone", label: "Phone / WhatsApp", kind: "text" }, { key: "notes", label: "Notes", kind: "textarea" }],
  email: [{ key: "to", label: "To email", kind: "text", required: true }, { key: "subject", label: "Subject", kind: "text", required: true }, { key: "body", label: "Message", kind: "textarea", required: true }],
  order_update: [{ key: "targetId", label: "Order", kind: "select", required: true }, { key: "delivery", label: "Delivery", kind: "select", options: ["", "pending", "active", "completed", "cancelled"] }, { key: "payment", label: "Payment", kind: "select", options: ["", "unpaid", "partial", "paid"] }, { key: "dueDate", label: "Due date", kind: "date" }],
};
export const selectOptions = (p: Proposed, s: Spec, data: Data): { value: string; label: string }[] => {
  const o = (v: string[]) => v.map((x) => ({ value: x, label: x || "(no change)" }));
  if (s.key === "marketplace") return o([...new Set([...data.settings.marketplaces.map((m) => m.name), String(p.fields.marketplace ?? "")].filter(Boolean))]);
  if (s.key === "currency") return o([...new Set([...CURRENCIES, String(p.fields.currency ?? "")].filter(Boolean))]);
  if (s.key === "targetId") return (p.candidates ?? []).map((c) => ({ value: c.id, label: c.label }));
  return o(s.options ?? []);
};

const adv = (iso: string, c: Cycle) => format({ weekly: addWeeks, monthly: addMonths, quarterly: (d: Date, n: number) => addMonths(d, 3 * n), yearly: addYears }[c](parseISO(iso), 1), "yyyy-MM-dd");
const tok = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);

/** Turns the AI's raw proposal into a reviewable card: applies defaults (marking assumptions) and resolves existing records. */
export function normalize(raw: AIResponse["records"][number], data: Data): Proposed {
  const today = format(new Date(), "yyyy-MM-dd"), cur = data.settings.currency, f: Fields = { ...raw.fields }, assumed: string[] = [];
  const def = (k: string, v: Fields[string], flag = true) => { if (f[k] === undefined || f[k] === "") { f[k] = v; if (flag) assumed.push(k); } };
  const canon = (v: unknown) => data.settings.marketplaces.find((m) => m.name.toLowerCase() === String(v ?? "").toLowerCase())?.name;
  if (f.marketplace) f.marketplace = canon(f.marketplace) ?? f.marketplace;
  const p: Proposed = { id: uid(), type: raw.type, summary: raw.summary, fields: f, assumed, missing: raw.missing ?? [], ambiguity: raw.ambiguity, status: "pending" };
  switch (raw.type) {
    case "order": {
      def("currency", cur); def("marketplace", "Direct"); def("delivery", "active", false); def("payment", "unpaid", false);
      if (f.feePct === undefined) f.feePct = data.settings.marketplaces.find((m) => m.name === f.marketplace)?.feePct ?? 0;
      break; }
    case "income": def("currency", cur); def("date", today); def("category", "Freelance"); def("marketplace", "Direct"); break;
    case "expense": def("currency", cur); def("date", today); def("category", "Other"); def("method", "Card", false); break;
    case "task": def("kind", "work", false); def("priority", "medium", false); def("category", "General", false);
      if (!f.due && typeof f.reminder === "string") f.due = f.reminder.slice(0, 10); break;
    case "note": def("category", "General", false); break;
    case "client":
      if (!f.name && f.client) f.name = f.client;
      break;
    case "email":
      if (!f.to && f.email) f.to = f.email;
      break;
    case "subscription": {
      const ex = data.subscriptions.find((s) => s.name.toLowerCase() === String(f.name ?? "").toLowerCase());
      f.recordExpense = !!raw.fields.renewed;
      if (ex) { p.existingId = ex.id; f.name = ex.name; def("cycle", ex.cycle, false); def("currency", ex.currency, false); def("amount", ex.amount); def("category", ex.category, false); def("nextBilling", adv(ex.nextBilling, (f.cycle as Cycle) || ex.cycle)); }
      else { def("cycle", "monthly"); def("currency", cur); def("category", "Software", false); def("nextBilling", raw.fields.renewed ? adv(today, (f.cycle as Cycle) || "monthly") : today); }
      break; }
    case "order_update": {
      const words = tok(String(f.matchText ?? "")), amt = typeof f.matchAmount === "number" ? f.matchAmount : undefined;
      const scored = data.orders.filter((o) => o.delivery !== "cancelled" || f.delivery === "pending").map((o) => {
        const hay = tok(`${o.title} ${o.client} ${o.marketplace}`);
        return { o, score: words.filter((w) => hay.some((h) => h.includes(w) || w.includes(h))).length + (amt !== undefined && o.gross === amt ? 2 : 0) };
      }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score || b.o.orderDate.localeCompare(a.o.orderDate)).slice(0, 5);
      p.candidates = scored.map(({ o }) => ({ id: o.id, label: `${o.title} · ${o.client || o.marketplace} · ${o.gross} ${o.currency}` }));
      if (scored.length && (scored.length === 1 || scored[0].score > scored[1].score)) f.targetId = scored[0].o.id;
      else if (scored.length > 1) p.ambiguity = p.ambiguity ?? "Several orders match. Pick the right one.";
      for (const k of ["delivery", "payment", "dueDate"]) if (f[k] === undefined) f[k] = "";
      break; }
  }
  return p;
}

export function validate(p: Proposed, data: Data): Record<string, string> {
  const err: Record<string, string> = {}, f = p.fields;
  for (const s of SPECS[p.type]) {
    const v = f[s.key];
    if (s.required && (v === undefined || v === "")) err[s.key] = "Required";
    else if (s.kind === "number" && v !== undefined && v !== "" && (!Number.isFinite(Number(v)) || Number(v) < 0 || (s.key === "amount" && Number(v) <= 0))) err[s.key] = s.key === "amount" ? "Must be greater than 0" : "Invalid number";
    else if (s.key === "feePct" && Number(v) > 100) err[s.key] = "Max 100";
    else if (s.kind === "date" && v && !/^\d{4}-\d{2}-\d{2}$/.test(String(v))) err[s.key] = "Invalid date";
  }
  if (p.type === "order_update") {
    if (!p.candidates?.length) err.targetId = "No matching order found";
    else if (!f.targetId) err.targetId = "Choose an order";
    if (!f.delivery && !f.payment && !f.dueDate) err.delivery = "Choose a change to apply";
    if (f.targetId && !data.orders.some((o) => o.id === f.targetId)) err.targetId = "Order no longer exists";
  }
  return err;
}

type Store = { add: (c: any, i: any) => string; update: (c: any, id: string, p: any) => void; remove: (c: any, id: string) => void }; // eslint-disable-line
type ClientUpdater = (clientKey: string, profile: { name?: string; email?: string; company?: string; phone?: string; notes?: string }) => void;

/** Saves a confirmed proposal with the same side effects as the manual pages. Returns a short confirmation. */
export function commit(p: Proposed, data: Data, s: Store, updateClientProfile?: ClientUpdater): string {
  const f = p.fields, today = format(new Date(), "yyyy-MM-dd"), now = new Date().toISOString();
  const str = (k: string) => (f[k] === undefined ? "" : String(f[k]).trim());
  const num = (k: string) => Number(f[k]);
  const incomeFor = (o: { net: number; currency: string; client: string; title: string; marketplace: string }) => ({ amount: o.net, currency: o.currency, source: o.client || o.title, category: "Orders", marketplace: o.marketplace, date: today, notes: `Order: ${o.title}` });
  switch (p.type) {
    case "order": {
      const { fee, net } = calcFee(num("amount"), Number(f.feePct) || 0);
      const order = { title: str("title"), client: str("client"), marketplace: str("marketplace"), description: "", gross: num("amount"), currency: str("currency") || data.settings.currency, feePct: Number(f.feePct) || 0, fee, net,
        orderDate: today, dueDate: str("dueDate") || undefined, delivery: str("delivery") || "active", payment: str("payment") || "unpaid", notes: "" };
      const incomeId = order.payment === "paid" && order.delivery !== "cancelled" ? s.add("income", incomeFor(order)) : undefined;
      s.add("orders", { ...order, ...(incomeId ? { incomeId } : {}) });
      return `Order "${order.title}" created`; }
    case "income": s.add("income", { amount: num("amount"), currency: str("currency"), source: str("source"), category: str("category"), marketplace: str("marketplace"), date: str("date"), notes: str("notes") }); return "Income added";
    case "expense": s.add("expenses", { amount: num("amount"), currency: str("currency"), category: str("category"), method: str("method") || "Card", date: str("date"), notes: str("notes"), recurring: false }); return "Expense added";
    case "task": s.add("tasks", { title: str("title"), kind: str("kind") || "work", priority: str("priority") || "medium", category: str("category") || "General", eventType: str("eventType") || str("category") || "General", due: str("due") || undefined, reminder: str("reminder") || undefined, done: false, createdAt: now }); return "Task added";
    case "note": s.add("notes", { title: str("title"), body: str("body").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, "<br>"), pinned: false, category: str("category") || "General", createdAt: now, updatedAt: now }); return "Note added";
    case "email":
      throw new Error("Email sending is handled asynchronously.");
    case "client": {
      const name = str("name") || str("client");
      const key = name.toLowerCase();
      if (!updateClientProfile) throw new Error("Client profile updater unavailable");
      updateClientProfile(key, {
        name,
        company: str("company"),
        email: str("email"),
        phone: str("phone"),
        notes: str("notes"),
      });
      return `Client "${name}" added`; }
    case "subscription": {
      const sub = { name: str("name"), provider: "", amount: num("amount"), currency: str("currency"), cycle: str("cycle") as Cycle, nextBilling: str("nextBilling"), status: "active" as const, category: str("category") || "Software" };
      if (p.existingId && data.subscriptions.some((x) => x.id === p.existingId)) { const { provider: _p, ...patch } = sub; void _p; s.update("subscriptions", p.existingId, patch); } else s.add("subscriptions", sub);
      if (f.recordExpense) s.add("expenses", { amount: sub.amount, currency: sub.currency, category: "Subscriptions", method: "Card", date: today, notes: `${sub.name} renewal`, recurring: true, cycle: sub.cycle });
      return p.existingId ? `${sub.name} updated` : `${sub.name} added`; }
    case "order_update": {
      const o = data.orders.find((x) => x.id === f.targetId) as Order;
      const patch: Partial<Order> = {}; if (f.delivery) patch.delivery = f.delivery as Order["delivery"]; if (f.payment) patch.payment = f.payment as Order["payment"]; if (f.dueDate) patch.dueDate = String(f.dueDate);
      const next = { ...o, ...patch };
      const paid = next.payment === "paid" && next.delivery !== "cancelled";
      if (paid && o.incomeId) {
        s.update("income", o.incomeId, { amount: next.net });
        s.update("orders", o.id, patch);
      } else if (paid) {
        const incomeId = s.add("income", incomeFor(next));
        s.update("orders", o.id, { ...patch, incomeId });
      } else if (o.incomeId) {
        s.update("orders", o.id, { ...patch, incomeId: undefined });
        s.remove("income", o.incomeId);
      } else {
        s.update("orders", o.id, patch);
      }
      return `"${o.title}" updated`; }
  }
}
