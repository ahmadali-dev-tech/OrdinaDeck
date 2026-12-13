import test from "node:test";
import assert from "node:assert/strict";
import { advanceCycle, collectDueRetainerOrders } from "../src/lib/retainerCatchUp";
import type { Retainer } from "../src/lib/workspaceExtras";

const baseRetainer: Retainer = {
  id: "ret-1",
  source: "Acme Co",
  category: "Retainer",
  amount: 500,
  currency: "USD",
  cycle: "monthly",
  nextDate: "2026-09-01",
  status: "active",
  marketplace: "Direct",
  autoCreateOrder: true,
};

test("advanceCycle advances weekly, monthly, quarterly, and yearly", () => {
  assert.equal(advanceCycle("2026-09-01", "weekly"), "2026-09-08");
  assert.equal(advanceCycle("2026-09-01", "monthly"), "2026-10-01");
  assert.equal(advanceCycle("2026-09-01", "quarterly"), "2026-12-01");
  assert.equal(advanceCycle("2026-09-01", "yearly"), "2027-09-01");
});

test("collectDueRetainerOrders catches up all missed periods up to today", () => {
  const { toCreate, nextDate } = collectDueRetainerOrders(baseRetainer, [], {}, "2026-11-15");
  assert.deepEqual(
    toCreate.map((x) => x.dueDate),
    ["2026-09-01", "2026-10-01", "2026-11-01"],
  );
  assert.equal(nextDate, "2026-12-01");
});

test("collectDueRetainerOrders skips periods already present in orders or processedMap", () => {
  const existingOrders = [
    { notes: "Auto-created from retainer\nRetainer ID: ret-1", dueDate: "2026-09-01", delivery: "active" as const },
    { notes: "Auto-created from retainer\nRetainer ID: ret-1", dueDate: "2026-10-01", delivery: "cancelled" as const },
  ];
  const processedMap = { "ret-1:2026-10-01": "1" };

  const { toCreate, nextDate } = collectDueRetainerOrders(baseRetainer, existingOrders, processedMap, "2026-11-15");
  assert.deepEqual(
    toCreate.map((x) => x.dueDate),
    ["2026-11-01"],
  );
  assert.equal(nextDate, "2026-12-01");
});

test("collectDueRetainerOrders ignores paused or non-auto retainers and future dates", () => {
  assert.equal(
    collectDueRetainerOrders({ ...baseRetainer, status: "paused" }, [], {}, "2026-11-15").toCreate.length,
    0,
  );
  assert.equal(
    collectDueRetainerOrders({ ...baseRetainer, autoCreateOrder: false }, [], {}, "2026-11-15").toCreate.length,
    0,
  );
  assert.equal(
    collectDueRetainerOrders({ ...baseRetainer, nextDate: "2026-12-01" }, [], {}, "2026-11-15").toCreate.length,
    0,
  );
});
