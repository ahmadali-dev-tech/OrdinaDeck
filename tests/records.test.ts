import test from "node:test";
import assert from "node:assert/strict";
import { format, addMonths } from "date-fns";
import { normalize, validate, commit } from "../src/ai/records";
import { runQuery } from "../src/ai/query";
import { DEFAULT_MARKETPLACES } from "../src/lib/fees";
import type { Data } from "../src/store/types";

const today = format(new Date(), "yyyy-MM-dd");
const base = (): Data => ({ orders: [], income: [], expenses: [], subscriptions: [], tasks: [], notes: [], settings: { name: "", currency: "USD", dark: false, marketplaces: DEFAULT_MARKETPLACES } });
function fakeStore(d: Data) { let n = 0;
  return { add: (c: string, i: object) => { const id = "id" + ++n; (d as any)[c].unshift({ ...i, id }); return id; },
    update: (c: string, id: string, p: object) => { const x = (d as any)[c].find((y: any) => y.id === id); Object.assign(x, p); },
    remove: (c: string, id: string) => { (d as any)[c] = (d as any)[c].filter((y: any) => y.id !== id); } }; }

test("multi-action example: income + subscription + task", () => {
  const d = base(), s = fakeStore(d);
  const recs = [
    { type: "income" as const, summary: "", fields: { amount: 500, marketplace: "upwork", source: "website development" }, missing: [] },
    { type: "subscription" as const, summary: "", fields: { name: "Figma", amount: 15, cycle: "monthly", renewed: true }, missing: [] },
    { type: "task" as const, summary: "", fields: { title: "Submit the project", due: "2026-12-02" }, missing: [] },
  ].map((r) => normalize(r, d));
  assert.equal(recs[0].fields.marketplace, "Upwork"); assert.ok(recs[0].assumed.includes("currency"));
  assert.deepEqual(recs.map((r) => Object.keys(validate(r, d)).length), [0, 0, 0]);
  recs.forEach((r) => commit(r, d, s as any));
  assert.equal(d.income[0].amount, 500); assert.equal(d.income[0].date, today);
  assert.equal(d.subscriptions[0].nextBilling, format(addMonths(new Date(), 1), "yyyy-MM-dd"));
  assert.equal(d.expenses[0].category, "Subscriptions"); assert.equal(d.tasks[0].due, "2026-12-02");
});
test("missing amount blocks confirmation", () => {
  const d = base(); const p = normalize({ type: "income", summary: "", fields: { marketplace: "Upwork" }, missing: ["amount"] }, d);
  assert.equal(validate(p, d).amount, "Required");
});
test("order fee, paid order creates income, renewal updates existing subscription", () => {
  const d = base(), s = fakeStore(d);
  commit(normalize({ type: "order", summary: "", fields: { title: "Logo", marketplace: "Fiverr", amount: 250, payment: "paid" }, missing: [] }, d), d, s as any);
  assert.equal(d.orders[0].net, 200); assert.equal(d.income[0].amount, 200); assert.equal(d.orders[0].incomeId, d.income[0].id);
  d.subscriptions.push({ id: "s1", name: "Figma", provider: "", amount: 12, currency: "USD", cycle: "monthly", nextBilling: "2026-12-10", status: "active", category: "Design" });
  const p = normalize({ type: "subscription", summary: "", fields: { name: "figma", amount: 15, renewed: true }, missing: [] }, d);
  assert.equal(p.existingId, "s1"); assert.equal(p.fields.nextBilling, "2027-01-10");
  commit(p, d, s as any); assert.equal(d.subscriptions.length, 1); assert.equal(d.subscriptions[0].amount, 15);
});
test("order_update matching: unique, ambiguous, none", () => {
  const d = base(); const mk = (id: string, client: string) => ({ id, title: "Logo", client, marketplace: "Fiverr", description: "", gross: 200, currency: "USD", feePct: 20, fee: 40, net: 160, orderDate: "2026-11-01", delivery: "active" as const, payment: "unpaid" as const, notes: "" });
  d.orders.push(mk("o1", "Acme"), mk("o2", "Zed"));
  const one = normalize({ type: "order_update", summary: "", fields: { matchText: "acme logo", delivery: "completed" }, missing: [] }, d);
  assert.equal(one.fields.targetId, "o1");
  const amb = normalize({ type: "order_update", summary: "", fields: { matchText: "fiverr", matchAmount: 200, delivery: "completed" }, missing: [] }, d);
  assert.ok(amb.ambiguity); assert.equal(validate(amb, d).targetId, "Choose an order");
  const none = normalize({ type: "order_update", summary: "", fields: { matchText: "nothing here", delivery: "completed" }, missing: [] }, d);
  assert.equal(validate(none, d).targetId, "No matching order found");
});
test("queries use stored data only", () => {
  const d = base(); d.income.push({ id: "i", amount: 300, currency: "USD", source: "", category: "", marketplace: "", date: today, notes: "" }); d.expenses.push({ id: "e", amount: 50, currency: "USD", category: "", method: "", date: today, notes: "", recurring: false });
  assert.equal(runQuery(d, "profit", "week").value, 250); assert.equal(runQuery(d, "earnings", "all").value, 300);
});
