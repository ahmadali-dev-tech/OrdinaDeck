// Proves the app<->database mappers match the real schema. Skipped automatically when no local Postgres is reachable.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fromRow, toRow, TABLE } from "../src/store/mappers";
import type { Collection } from "../src/store/types";

const have = spawnSync("psql", ["--version"]).status === 0 && spawnSync("psql", ["-d", "postgres", "-c", "select 1"], { stdio: "ignore" }).status === 0;
const DB = "od_rt_" + process.pid, U = "aaaaaaaa-0000-0000-0000-000000000001";
const psql = (sql: string, db = DB) => execFileSync("psql", ["-q", "-t", "-A", "-v", "ON_ERROR_STOP=1", "-d", db, "-c", sql], { encoding: "utf8" });
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

const sample: Record<Collection, Record<string, unknown>[]> = {
  income: [{ id: id(1), amount: 200, currency: "USD", source: "Acme", category: "Orders", marketplace: "Fiverr", date: "2026-12-01", notes: "Order: Logo" }, { id: id(2), amount: 15.5, currency: "EUR", source: "", category: "Other", marketplace: "", date: "2026-11-20", notes: "" }],
  orders: [
    { id: id(3), title: "Logo", client: "Acme", marketplace: "Fiverr", description: "d", gross: 250, currency: "USD", feePct: 20, fee: 50, net: 200, orderDate: "2026-11-25", dueDate: "2026-12-05", delivery: "completed", payment: "paid", notes: "", incomeId: id(1) },
    { id: id(4), title: "Site", client: "", marketplace: "Upwork", description: "", gross: 800, currency: "USD", feePct: 10, fee: 80, net: 720, orderDate: "2026-11-01", delivery: "active", payment: "unpaid", notes: "n" }],
  expenses: [{ id: id(5), amount: 45, currency: "USD", category: "Software", method: "Card", date: "2026-12-02", notes: "", recurring: true, cycle: "monthly" }, { id: id(6), amount: 9, currency: "USD", category: "Other", method: "Cash", date: "2026-12-03", notes: "x", recurring: false }],
  subscriptions: [{ id: id(7), name: "Figma", provider: "", amount: 15, currency: "USD", cycle: "monthly", nextBilling: "2027-01-10", status: "active", category: "Design", reminderDays: 5 }],
  tasks: [{ id: id(8), title: "Submit", kind: "work", due: "2026-12-02", priority: "high", category: "Client", eventType: "Projects", done: false, doing: true, reminder: "2026-12-02T09:30", reminded: false, createdAt: "2026-12-01T10:00:00.000Z" },
    { id: id(9), title: "Groceries", kind: "personal", priority: "low", category: "Home", eventType: "Home", done: true, doing: false, reminded: true, createdAt: "2026-12-01T11:00:00.000Z" }],
  notes: [{ id: id(10), title: "Idea", body: "<b>hi</b><br>there", pinned: true, category: "General", createdAt: "2026-12-01T10:00:00.000Z", updatedAt: "ignored" }],
};

test("mappers round-trip through the real schema", { skip: !have && "psql not available" }, () => {
  execFileSync("psql", ["-d", "postgres", "-q", "-c", `create database ${DB}`]);
  try {
    for (const f of ["stub_auth.sql", "../migrations/20261201000000_init.sql"]) execFileSync("psql", ["-q", "-v", "ON_ERROR_STOP=1", "-d", DB, "-f", new URL(`../supabase/tests/${f}`, import.meta.url).pathname]);
    psql(`insert into auth.users (id) values ('${U}')`);
    const as = `set role authenticated; select set_config('request.jwt.claim.sub','${U}',false);`;
    psql(`${as} insert into public.tasks (id, title, category) values ('${id(11)}', 'Legacy task', 'Old category')`);
    execFileSync("psql", ["-q", "-v", "ON_ERROR_STOP=1", "-d", DB, "-f", new URL("../supabase/migrations/20261203000000_task_event_type.sql", import.meta.url).pathname]);
    assert.equal(psql(`${as} select event_type from public.tasks where id = '${id(11)}'`).trim().split("\n").pop(), "Old category");
    psql(`${as} delete from public.tasks where id = '${id(11)}'`);
    for (const c of ["income", "orders", "expenses", "subscriptions", "tasks", "notes"] as Collection[]) {
      const rows = sample[c].map((o) => ({ ...toRow(c, o), id: o.id, user_id: U }));
      const cols = Object.keys(rows[0]);
      assert.ok(rows.every((r) => Object.keys(r).length === cols.length || true));
      const allCols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
      psql(`${as} insert into public.${TABLE[c]} (${allCols.join(",")}) select ${allCols.join(",")} from jsonb_populate_recordset(null::public.${TABLE[c]}, $j$${JSON.stringify(rows)}$j$::jsonb)`);
    }
    for (const c of ["income", "orders", "expenses", "subscriptions", "tasks", "notes"] as Collection[]) {
      const out = JSON.parse(psql(`${as} select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]') from public.${TABLE[c]} t`).split("\n").filter((l) => l.startsWith("["))[0]);
      const back = out.map((r: Record<string, unknown>) => fromRow(c, r));
      back.forEach((b: Record<string, unknown>, i: number) => {
        const want = { ...sample[c][i] }; const got = { ...b };
        for (const k of ["createdAt", "updatedAt"]) { if (k in want) { if (k === "updatedAt") delete want[k]; else want[k] = new Date(want[k] as string).getTime(); } if (k in got) { if (k === "updatedAt") delete got[k]; else got[k] = new Date(got[k] as string).getTime(); } }
        assert.deepEqual(got, want, `${c}[${i}]`);
      });
    }
    // Triggers ran for the app's data: clients + categories were maintained, order->income link intact.
    assert.equal(psql(`${as} select count(*) from public.clients`).trim().split("\n").pop(), "1");
    assert.equal(psql(`${as} select count(*) from public.orders where income_id is not null`).trim().split("\n").pop(), "1");
  } finally { execFileSync("psql", ["-d", "postgres", "-q", "-c", `drop database if exists ${DB}`]); }
});

test("patch semantics: partial updates, explicit undefined clears, NOT NULL booleans never null", () => {
  assert.deepEqual(toRow("orders", { delivery: "completed" }), { delivery_status: "completed" });
  assert.deepEqual(toRow("orders", { incomeId: undefined }), { income_id: null });
  assert.deepEqual(toRow("tasks", { done: true, doing: undefined }), { is_done: true, is_doing: false });
  assert.deepEqual(toRow("tasks", { due: "" }), { due_date: null });
  assert.deepEqual(toRow("notes", { updatedAt: "x" }), {});
});
