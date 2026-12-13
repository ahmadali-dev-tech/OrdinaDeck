import test from "node:test";
import assert from "node:assert/strict";
import { parseReceipt } from "../src/lib/receipt";
import { computeInsights } from "../src/store/insights";
import type { Data } from "../src/store/types";

const baseData = (orders: Data["orders"]): Data => ({
  orders,
  income: [],
  expenses: [],
  subscriptions: [],
  tasks: [],
  notes: [],
  settings: { name: "W", currency: "USD", dark: false, marketplaces: [], voiceLang: "en-US" },
});

test("parseReceipt reads total, date and vendor", () => {
  const g = parseReceipt("Cafe Roma\nLatte 4.50\nSubtotal 9.00\nTotal 10.35\n2026-12-04");
  assert.equal(g.amount, 10.35);
  assert.equal(g.date, "2026-12-04");
  assert.equal(g.vendor, "Cafe Roma");
});

test("parseReceipt handles dd/mm/yyyy and empty input", () => {
  assert.equal(parseReceipt("Shop\nTOTAL 1,250.00\n25/12/2026").date, "2026-12-25");
  assert.equal(parseReceipt("").amount, undefined);
});

test("computeInsights reports topShare and dormantClients", () => {
  const ins = computeInsights(
    baseData([
      { id: "1", title: "A1", client: "Ali", marketplace: "Direct", description: "", gross: 300, currency: "USD", feePct: 0, fee: 0, net: 300, orderDate: "2026-01-10", delivery: "completed", payment: "paid", notes: "" },
      { id: "2", title: "A2", client: "ali", marketplace: "Direct", description: "", gross: 100, currency: "USD", feePct: 0, fee: 0, net: 100, orderDate: "2026-02-15", delivery: "completed", payment: "paid", notes: "" },
      { id: "3", title: "S1", client: "Sam", marketplace: "Direct", description: "", gross: 100, currency: "USD", feePct: 0, fee: 0, net: 100, orderDate: "2026-12-01", delivery: "completed", payment: "paid", notes: "" },
    ]),
    { from: "2026-01-01", to: "2026-12-31" },
  );
  assert.equal(Math.round(ins.clientInsights.topShare), 80);
  assert.equal(ins.clientInsights.dormantClients, 1);
});
