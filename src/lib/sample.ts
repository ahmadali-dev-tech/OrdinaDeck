import { format, subDays, addDays } from "date-fns";
import type { Data } from "@/store/types";
import { uid } from "./utils";
const d = (n: number) => format(n >= 0 ? addDays(new Date(), n) : subDays(new Date(), -n), "yyyy-MM-dd");
/** Developer testing aid. Only runs when the user clicks "Load sample data". */
export function sampleData(base: Data): Data {
  const order = (title: string, client: string, mp: string, gross: number, feePct: number, od: number, due: number, delivery: Data["orders"][0]["delivery"], payment: Data["orders"][0]["payment"]) => {
    const fee = +(gross * feePct / 100).toFixed(2);
    return { id: uid(), title, client, marketplace: mp, description: "", gross, currency: base.settings.currency, feePct, fee, net: +(gross - fee).toFixed(2), orderDate: d(od), dueDate: d(due), delivery, payment, notes: "" };
  };
  const inc = (amount: number, mp: string, ago: number) => ({ id: uid(), amount, currency: base.settings.currency, source: mp, category: "Freelance", marketplace: mp, date: d(-ago), notes: "" });
  const exp = (amount: number, category: string, ago: number) => ({ id: uid(), amount, currency: base.settings.currency, category, method: "Card", date: d(-ago), notes: "", recurring: false });
  const c = base.settings.currency, now = new Date().toISOString();
  return {
    ...base,
    orders: [order("Logo design", "Acme Co", "Fiverr", 250, 20, -6, 3, "active", "unpaid"), order("Landing page", "Sam K.", "Upwork", 800, 10, -20, -2, "active", "unpaid"), order("Brand kit", "Lumen", "Fiverr", 400, 20, -30, -15, "completed", "paid")],
    income: [inc(320, "Fiverr", 2), inc(500, "Upwork", 9), inc(180, "Fiverr", 22), inc(650, "Upwork", 40), inc(300, "Direct", 70)],
    expenses: [exp(45, "Software", 3), exp(120, "Equipment", 15), exp(30, "Internet", 33)],
    subscriptions: [{ id: uid(), name: "Figma", provider: "Figma Inc.", amount: 15, currency: c, cycle: "monthly", nextBilling: d(5), status: "active", category: "Design" }],
    tasks: [{ id: uid(), title: "Submit client project", kind: "work", due: d(1), priority: "high", category: "Client", eventType: "Client", done: false, createdAt: now }, { id: uid(), title: "Send invoice", kind: "work", due: d(-1), priority: "medium", category: "Billing", eventType: "Billing", done: false, createdAt: now }],
    notes: [{ id: uid(), title: "Pricing ideas", body: "Raise logo package price.", pinned: false, category: "General", createdAt: now, updatedAt: now }],
  };
}
