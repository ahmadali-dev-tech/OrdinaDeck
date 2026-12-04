import test from "node:test";
import assert from "node:assert/strict";
import { csvCell, toCsv } from "../src/lib/csv";
import { computeInsights, previousRange, presetRange } from "../src/store/insights";
import type { Data } from "../src/store/types";

const base: Data = {
  orders: [
    { id: "o1", title: "Logo", client: "A", marketplace: "Fiverr", description: "", gross: 250, currency: "USD", feePct: 20, fee: 50, net: 200, orderDate: "2026-11-05", delivery: "completed", payment: "paid", notes: "" },
    { id: "o2", title: "Site", client: "B", marketplace: "Upwork", description: "", gross: 1000, currency: "USD", feePct: 10, fee: 100, net: 900, orderDate: "2026-11-10", delivery: "active", payment: "unpaid", notes: "" },
    { id: "o3", title: "Cancelled", client: "C", marketplace: "Fiverr", description: "", gross: 500, currency: "USD", feePct: 20, fee: 100, net: 400, orderDate: "2026-11-11", delivery: "cancelled", payment: "unpaid", notes: "" },
    { id: "o4", title: "Euro job", client: "D", marketplace: "Direct", description: "", gross: 300, currency: "EUR", feePct: 0, fee: 0, net: 300, orderDate: "2026-11-12", delivery: "active", payment: "unpaid", notes: "" },
  ],
  income: [
    { id: "i1", amount: 200, currency: "USD", source: "Fiverr", category: "Freelance", marketplace: "Fiverr", date: "2026-10-15", notes: "" },
    { id: "i2", amount: 300, currency: "USD", source: "Upwork", category: "Freelance", marketplace: "Upwork", date: "2026-11-15", notes: "" },
    { id: "i3", amount: 999, currency: "EUR", source: "X", category: "Freelance", marketplace: "", date: "2026-11-16", notes: "" },
  ],
  expenses: [{ id: "e1", amount: 50, currency: "USD", category: "Software", method: "Card", date: "2026-11-03", notes: "", recurring: false }],
  subscriptions: [
    { id: "s1", name: "Figma", provider: "", amount: 15, currency: "USD", cycle: "monthly", nextBilling: "2026-12-10", status: "active", category: "Design" },
    { id: "s2", name: "Old", provider: "", amount: 99, currency: "USD", cycle: "monthly", nextBilling: "2026-12-10", status: "cancelled", category: "Design" },
  ],
  tasks: [], notes: [],
  settings: { name: "", currency: "USD", dark: false, marketplaces: [], voiceLang: "en-US" },
};
const range = { from: "2026-10-01", to: "2026-11-30" };

test("csv escapes quotes/commas and neutralises formulas but keeps negative numbers", () => {
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
  assert.equal(csvCell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
  assert.equal(csvCell("@cmd"), "'@cmd");
  assert.equal(csvCell(-5), "-5");
  assert.equal(csvCell(undefined), "");
  assert.ok(toCsv(["a"], [["x"]]).startsWith("\uFEFFa\r\nx"));
});
test("previousRange has equal length and ends the day before", () => {
  assert.deepEqual(previousRange({ from: "2026-11-01", to: "2026-11-30" }), { from: "2026-10-02", to: "2026-10-31" });
});
test("presets start on the expected day", () => {
  const now = new Date(2026, 11, 2);
  assert.equal(presetRange("month", now).from, "2026-12-01");
  assert.equal(presetRange("quarter", now).from, "2026-10-01");
  assert.equal(presetRange("year", now).from, "2026-01-01");
  assert.equal(presetRange("30d", now).from, "2026-11-03");
});
test("insights: fees/net exclude cancelled and other-currency orders; income excludes other currencies", () => {
  const r = computeInsights(base, range);
  assert.equal(r.fees, 150); assert.equal(r.gross, 1250); assert.equal(r.net, 1100);
  assert.equal(r.income, 500); assert.equal(r.spend, 50); assert.equal(r.profit, 450);
  assert.equal(r.excluded, 1);
  assert.equal(r.marketplaces[0].name, "Upwork");
  assert.equal(r.topPlatform?.name, "Upwork");
  assert.equal(r.outstanding, 900);
});
test("insights: monthly growth and subscriptions", () => {
  const r = computeInsights(base, range);
  assert.deepEqual(r.months.map((m) => m.key), ["2026-10", "2026-11"]);
  assert.equal(r.months[0].growth, null); assert.equal(Math.round(r.months[1].growth!), 50);
  assert.equal(r.subMonthly, 15); assert.equal(r.subAnnual, 180); assert.equal(r.activeSubs, 1); assert.equal(r.cancelledSubs, 1);
});
test("insights: empty period is flagged", () => {
  assert.equal(computeInsights(base, { from: "2025-01-01", to: "2025-01-31" }).empty, true);
});
