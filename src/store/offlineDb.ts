import Dexie, { type Table } from "dexie";
import type { Collection, Data, Settings } from "./types";
import type { Row } from "./mappers";

export type Op =
  | { kind: "insert"; table: Collection; id: string; row: Row }
  | { kind: "update"; table: Collection; id: string; row: Row }
  | { kind: "delete"; table: Collection; id: string }
  | { kind: "settings"; userId: string; patch: Partial<Settings>; marketplaces?: Settings["marketplaces"] };

export interface PendingOperation {
  id: string;
  userId: string;
  entityKey: string;
  createdAt: number;
  baseUpdatedAt: string | null;
  op: Op;
  localItem: Row | Settings | null;
  status: "pending" | "conflict" | "error";
  force?: boolean;
  remoteItem?: Row | null;
  error?: string;
}

interface CachedData {
  userId: string;
  savedAt: number;
  data: Data;
}

class OfflineDatabase extends Dexie {
  cache!: Table<CachedData, string>;
  queue!: Table<PendingOperation, string>;

  constructor() {
    super("ordinadeck-offline");
    this.version(1).stores({
      cache: "userId",
      queue: "id,userId,entityKey,[userId+entityKey],[userId+createdAt]",
    });
  }
}

const db = new OfflineDatabase();

export async function readCachedData(userId: string): Promise<Data | null> {
  return (await db.cache.get(userId))?.data ?? null;
}

export async function cacheData(userId: string, data: Data): Promise<void> {
  await db.cache.put({ userId, data, savedAt: Date.now() });
}

export async function clearCachedDataIfSynced(userId: string): Promise<boolean> {
  return db.transaction("rw", db.cache, db.queue, async () => {
    const pendingCount = await db.queue.where("userId").equals(userId).count();
    if (pendingCount > 0) return false;
    await db.cache.delete(userId);
    return true;
  });
}

function entityKey(op: Op): string {
  return op.kind === "settings" ? "settings" : `${op.table}:${op.id}`;
}

export function mergeQueuedOps(previous: Op, next: Op): Op | null {
  if (previous.kind === "settings" && next.kind === "settings") {
    return {
      kind: "settings",
      userId: next.userId,
      patch: { ...previous.patch, ...next.patch },
      marketplaces: next.marketplaces ?? previous.marketplaces,
    };
  }
  if (previous.kind === "settings" || next.kind === "settings") return next;

  if (previous.kind === "insert" && next.kind === "delete") return null;
  if (previous.kind === "insert" && next.kind === "update") return { ...previous, row: { ...previous.row, ...next.row } };
  if (previous.kind === "delete" && next.kind === "insert") return next;
  if (next.kind === "delete") return next;
  if (previous.kind === "update" && next.kind === "update") return { ...previous, row: { ...previous.row, ...next.row } };
  return next;
}

export function isVersionConflict(base: string | null, remote: unknown, force = false): boolean {
  return !force && base !== null && remote !== base;
}

export async function queueOperation(
  userId: string,
  op: Op,
  localItem: Row | Settings | null,
  baseUpdatedAt: string | null,
): Promise<void> {
  const key = entityKey(op);
  await db.transaction("rw", db.queue, async () => {
    const previous = await db.queue.where("[userId+entityKey]").equals([userId, key]).first();
    const merged = previous ? mergeQueuedOps(previous.op, op) : op;
    if (!merged) {
      if (previous) await db.queue.delete(previous.id);
      return;
    }
    const latest = previous ? null : await db.queue.where("[userId+createdAt]")
      .between([userId, Dexie.minKey], [userId, Dexie.maxKey]).last();

    await db.queue.put({
      id: previous?.id ?? crypto.randomUUID(),
      userId,
      entityKey: key,
      createdAt: previous?.createdAt ?? Math.max(Date.now(), (latest?.createdAt ?? 0) + 1),
      baseUpdatedAt: previous?.baseUpdatedAt ?? baseUpdatedAt,
      op: merged,
      localItem,
      status: previous?.status === "conflict" ? "conflict" : "pending",
      ...(previous?.status === "conflict" ? { remoteItem: previous.remoteItem } : {}),
    });
  });
}

export async function listQueuedOperations(userId: string): Promise<PendingOperation[]> {
  return db.queue.where("[userId+createdAt]").between([userId, Dexie.minKey], [userId, Dexie.maxKey]).sortBy("createdAt");
}

export async function updateQueuedOperation(id: string, changes: Partial<PendingOperation>): Promise<void> {
  await db.queue.update(id, changes);
}

export async function removeQueuedOperation(id: string): Promise<void> {
  await db.queue.delete(id);
}

export function applyQueuedOperations(data: Data, entries: PendingOperation[]): Data {
  let next = data;
  for (const entry of entries) {
    const { op, localItem } = entry;
    if (op.kind === "settings") {
      next = { ...next, settings: { ...next.settings, ...((localItem as Settings | null) ?? op.patch) } };
      continue;
    }
    const items = next[op.table] as unknown as Row[];
    if (op.kind === "delete") {
      next = { ...next, [op.table]: items.filter((item) => item.id !== op.id) };
    } else if (localItem) {
      const record = localItem as Row & { id: string };
      const remaining = items.filter((item) => item.id !== op.id);
      next = { ...next, [op.table]: [record, ...remaining] };
    }
  }
  return next;
}
