import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import { applyQueuedOperations, cacheData, clearCachedDataIfSynced, isVersionConflict, listQueuedOperations, queueOperation, readCachedData, removeQueuedOperation } from "../src/store/offlineDb";
import type { Data } from "../src/store/types";

const emptyData: Data = {
  orders: [], income: [], expenses: [], subscriptions: [], tasks: [], notes: [],
  settings: { name: "", currency: "USD", dark: false, marketplaces: [], voiceLang: "en-US" },
};

test("cached data is stored separately for each account", async () => {
  const firstUser = `offline-${crypto.randomUUID()}`;
  const secondUser = `offline-${crypto.randomUUID()}`;
  const firstData = { ...emptyData, settings: { ...emptyData.settings, name: "First" } };
  await cacheData(firstUser, firstData);
  assert.equal((await readCachedData(firstUser))?.settings.name, "First");
  assert.equal(await readCachedData(secondUser), null);
});

test("sign-out cache cleanup removes synced snapshots but preserves snapshots with queued writes", async () => {
  const userId = `offline-${crypto.randomUUID()}`;
  const otherUserId = `offline-${crypto.randomUUID()}`;
  const cached = { ...emptyData, settings: { ...emptyData.settings, name: "Private workspace" } };
  await cacheData(userId, cached);
  await cacheData(otherUserId, emptyData);
  await queueOperation(userId, { kind: "insert", table: "tasks", id: "task-pending", row: { title: "Offline task" } }, { id: "task-pending", title: "Offline task" }, null);

  assert.equal(await clearCachedDataIfSynced(userId), false);
  assert.deepEqual(await readCachedData(userId), cached);

  const [pending] = await listQueuedOperations(userId);
  await removeQueuedOperation(pending.id);
  assert.equal(await clearCachedDataIfSynced(userId), true);
  assert.equal(await readCachedData(userId), null);
  assert.deepEqual(await readCachedData(otherUserId), emptyData);
});

test("queued writes coalesce while preserving their original conflict version", async () => {
  const userId = `offline-${crypto.randomUUID()}`;
  await queueOperation(userId, { kind: "update", table: "tasks", id: "task-1", row: { title: "First" } }, { id: "task-1", title: "First" }, "version-1");
  await queueOperation(userId, { kind: "update", table: "tasks", id: "task-1", row: { done: true } }, { id: "task-1", title: "First", done: true }, "version-2");

  const [pending] = await listQueuedOperations(userId);
  assert.equal((await listQueuedOperations(userId)).length, 1);
  assert.equal(pending.baseUpdatedAt, "version-1");
  assert.deepEqual(pending.op, { kind: "update", table: "tasks", id: "task-1", row: { title: "First", done: true } });
  assert.deepEqual(pending.localItem, { id: "task-1", title: "First", done: true });
});

test("creating and deleting an unsynced record removes its queued insert", async () => {
  const userId = `offline-${crypto.randomUUID()}`;
  await queueOperation(userId, { kind: "insert", table: "tasks", id: "task-2", row: { title: "Draft" } }, { id: "task-2", title: "Draft" }, null);
  await queueOperation(userId, { kind: "delete", table: "tasks", id: "task-2" }, null, null);
  assert.deepEqual(await listQueuedOperations(userId), []);
});

test("pending creates are restored even when there is no cached snapshot", async () => {
  const userId = `offline-${crypto.randomUUID()}`;
  const localTask = { id: "task-3", title: "Work offline" };
  await queueOperation(userId, { kind: "insert", table: "tasks", id: localTask.id, row: { title: localTask.title } }, localTask, null);
  const restored = applyQueuedOperations(emptyData, await listQueuedOperations(userId));
  assert.deepEqual(restored.tasks, [localTask]);
});

test("version checks detect remote updates/deletions and honor an explicit local choice", () => {
  assert.equal(isVersionConflict("v1", "v1"), false);
  assert.equal(isVersionConflict("v1", "v2"), true);
  assert.equal(isVersionConflict("v1", undefined), true);
  assert.equal(isVersionConflict("v1", "v2", true), false);
  assert.equal(isVersionConflict(null, "v2"), false);
});
