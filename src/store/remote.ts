import { supabase } from "@/lib/supabase";
import { DEFAULT_MARKETPLACES } from "@/lib/fees";
import { TABLE, fromRow, marketplacesToItems, prefsToRow, toRow, type Row } from "./mappers";
import {
  applyQueuedOperations,
  listQueuedOperations,
  isVersionConflict,
  removeQueuedOperation,
  updateQueuedOperation,
  type Op,
  type PendingOperation,
} from "./offlineDb";
import { isRetainerDuplicateError } from "./syncErrors";
import type { Collection, Data, Settings } from "./types";

const COLLECTIONS = Object.keys(TABLE) as Collection[];
const sb = () => { if (!supabase) throw new Error("Cloud sync is not configured."); return supabase; };
const check = (e: { message: string } | null) => { if (e) throw new Error(e.message); };

async function fetchAll(table: string): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb().from(table).select("*").order("created_at", { ascending: false }).order("id").range(from, from + 999);
    check(error); out.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) return out;
  }
}

export async function hydrate(userId: string): Promise<Data> {
  const [profile, prefs, mps, ...cols] = await Promise.all([
    sb().from("profiles").select("display_name").eq("id", userId).maybeSingle(),
    sb().from("user_preferences").select("*").eq("user_id", userId).maybeSingle(),
    sb().from("marketplace_settings").select("name, fee_pct").order("sort_order"),
    ...COLLECTIONS.map((c) => fetchAll(TABLE[c])),
  ]);
  check(profile.error); check(prefs.error); check(mps.error);
  const data = { settings: {
    name: (profile.data?.display_name as string) ?? "", currency: (prefs.data?.base_currency as string) ?? "USD", dark: !!prefs.data?.dark_mode, voiceLang: (prefs.data?.voice_lang as string) ?? "en-US",
    marketplaces: mps.data?.length ? mps.data.map((m) => ({ name: m.name as string, feePct: Number(m.fee_pct) })) : DEFAULT_MARKETPLACES,
  } } as Data;
  COLLECTIONS.forEach((c, i) => { (data as unknown as Record<string, unknown>)[c] = (cols[i] as Row[]).map((r) => fromRow(c, r)); });
  return data;
}

class SyncConflict extends Error {
  constructor(readonly remoteItem: Row | null) {
    super("This record changed in the cloud while you were offline.");
  }
}

async function findRemoteRow(table: string, id: string): Promise<Row | null> {
  const { data, error } = await sb().from(table).select("*").eq("id", id).maybeSingle();
  check(error);
  return (data as Row | null) ?? null;
}

async function sanitizeOrderIncomeRef(row: Row): Promise<Row> {
  const incomeId = row.income_id;
  if (typeof incomeId !== "string" || !incomeId) return row;
  const incomeExists = await findRemoteRow("income_transactions", incomeId);
  return incomeExists ? row : { ...row, income_id: null };
}

function pickNextEntry(entries: PendingOperation[]): PendingOperation | undefined {
  const actionable = entries.filter((item) => item.status !== "conflict");
  if (!actionable.length) return undefined;
  const pendingIncomeIds = new Set(
    actionable
      .filter((e) => e.op.kind !== "settings" && e.op.table === "income" && e.op.kind !== "delete")
      .map((e) => (e.op as { id: string }).id)
  );
  const ready = actionable.find((e) => {
    if (e.op.kind === "settings") return true;
    if (e.op.table === "orders" && (e.op.kind === "insert" || e.op.kind === "update")) {
      const incId = e.op.row.income_id;
      if (typeof incId === "string" && incId && pendingIncomeIds.has(incId)) return false;
    }
    return true;
  });
  return ready ?? actionable[0];
}

async function run(op: Op, pending?: PendingOperation) {
  const s = sb();
  if (op.kind === "insert") {
    const row = op.table === "orders" ? await sanitizeOrderIncomeRef(op.row) : op.row;
    const { error } = await s.from(TABLE[op.table]).upsert({ ...row, id: op.id }, { onConflict: "id" });
    // Another device already created this retainer period: treat as synced so it cannot block the queue.
    // The next hydrate pulls the server copy, and the local duplicate disappears.
    if (op.table === "orders" && isRetainerDuplicateError(error as { code?: string; message?: string; details?: string } | null)) return;
    check(error);
  } else if (op.kind === "update" || op.kind === "delete") {
    const table = TABLE[op.table];
    const current = await findRemoteRow(table, op.id);
    if (!current && op.kind === "delete") return;
    if (pending && isVersionConflict(pending.baseUpdatedAt, current?.updated_at, pending.force)) {
      throw new SyncConflict(current ? fromRow(op.table, current) : null);
    }

    if (op.kind === "update") {
      if (!current && pending?.force && pending.localItem) {
        const rawRow = toRow(op.table, pending.localItem as Row);
        const row = op.table === "orders" ? await sanitizeOrderIncomeRef(rawRow) : rawRow;
        check((await s.from(table).upsert({ ...row, id: op.id }, { onConflict: "id" })).error);
        return;
      }
      if (!current) throw new SyncConflict(null);
      const row = op.table === "orders" ? await sanitizeOrderIncomeRef(op.row) : op.row;
      let query = s.from(table).update(row).eq("id", op.id);
      if (!pending?.force && pending?.baseUpdatedAt) query = query.eq("updated_at", pending.baseUpdatedAt);
      const { data, error } = await query.select("id").maybeSingle();
      check(error);
      if (!data) {
        const latest = await findRemoteRow(table, op.id);
        throw new SyncConflict(latest ? fromRow(op.table, latest) : null);
      }
    } else {
      let query = s.from(table).delete().eq("id", op.id);
      if (!pending?.force && pending?.baseUpdatedAt) query = query.eq("updated_at", pending.baseUpdatedAt);
      const { data, error } = await query.select("id").maybeSingle();
      check(error);
      if (!data) {
        const latest = await findRemoteRow(table, op.id);
        if (latest) throw new SyncConflict(fromRow(op.table, latest));
      }
    }
  }
  else {
    if (op.patch.name !== undefined) check((await s.from("profiles").upsert({ id: op.userId, display_name: op.patch.name.slice(0, 80) })).error);
    const p = prefsToRow(op.patch); if (Object.keys(p).length) check((await s.from("user_preferences").upsert({ user_id: op.userId, ...p })).error);
    if (op.marketplaces) check((await s.rpc("replace_marketplaces", { items: marketplacesToItems(op.marketplaces) })).error);
  }
}

export interface SyncResult {
  changed: boolean;
  pending: PendingOperation[];
  error?: string;
}

const activeSyncs = new Map<string, Promise<SyncResult>>();
export function syncQueued(userId: string): Promise<SyncResult> {
  const active = activeSyncs.get(userId);
  if (active) return active;
  const sync = (async (): Promise<SyncResult> => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return { changed: false, pending: await listQueuedOperations(userId) };
    let changed = false;
    let errorMessage: string | undefined;
    while (true) {
      const entries = await listQueuedOperations(userId);
      const entry = pickNextEntry(entries);
      if (!entry) break;
      try {
        await run(entry.op, entry);
        await removeQueuedOperation(entry.id);
        changed = true;
      } catch (error) {
        if (error instanceof SyncConflict) {
          await updateQueuedOperation(entry.id, { status: "conflict", remoteItem: error.remoteItem, error: undefined });
          continue;
        }
        errorMessage = error instanceof Error ? error.message : String(error);
        await updateQueuedOperation(entry.id, { status: "error", error: errorMessage });
        break;
      }
    }
    return { changed, pending: await listQueuedOperations(userId), ...(errorMessage ? { error: errorMessage } : {}) };
  })().finally(() => activeSyncs.delete(userId));
  activeSyncs.set(userId, sync);
  return sync;
}

/** One-time upload of data created in local mode. Parents first so foreign keys resolve. */
export async function importLocal(local: Data, userId: string) {
  const s = sb();
  for (const c of ["income", "expenses", "subscriptions", "tasks", "notes", "orders"] as Collection[]) {
    const rows = (local[c] as unknown as Row[]).map((x) => ({ ...toRow(c, x), id: x.id }));
    for (let i = 0; i < rows.length; i += 100) check((await s.from(TABLE[c]).upsert(rows.slice(i, i + 100), { onConflict: "id" })).error);
  }
  await run({ kind: "settings", userId, patch: { name: local.settings.name, currency: local.settings.currency, dark: local.settings.dark, voiceLang: local.settings.voiceLang }, marketplaces: local.settings.marketplaces });
}
export const localKey = "ordinadeck:v1";
export function readLocal(): Data | null {
  try { const d = JSON.parse(localStorage.getItem(localKey) || "null"); if (!d || !["orders", "income", "expenses", "subscriptions", "tasks", "notes"].some((k) => d[k]?.length)) return null;
    const arr = (k: string) => (Array.isArray(d[k]) ? d[k] : []);
    return { orders: arr("orders"), income: arr("income"), expenses: arr("expenses"), subscriptions: arr("subscriptions"), tasks: arr("tasks"), notes: arr("notes"),
      settings: { name: "", currency: "USD", dark: false, voiceLang: "en-US", ...d.settings, marketplaces: d.settings?.marketplaces?.length ? d.settings.marketplaces : DEFAULT_MARKETPLACES } }; } catch { return null; }
}
