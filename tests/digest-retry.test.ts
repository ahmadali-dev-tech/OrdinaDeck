import test from "node:test";
import assert from "node:assert/strict";
import { MAX_EMAIL_ATTEMPTS, RETRY_GAP_MS, afterFailure, retryDecision } from "../src/lib/digestRetry";
import { isRetainerDuplicateError } from "../src/store/syncErrors";

const day = "2026-12-14", t0 = 1_000_000;

test("first attempt sends; failures wait 30 minutes, then retry, then give up", () => {
  assert.equal(retryDecision(null, day, t0), "send");
  let s = afterFailure(null, day, t0);
  assert.equal(s.attempts, 1);
  assert.equal(retryDecision(s, day, t0 + 30_000), "wait");
  assert.equal(retryDecision(s, day, t0 + RETRY_GAP_MS), "send");
  for (let i = 1; i < MAX_EMAIL_ATTEMPTS; i++) s = afterFailure(s, day, t0 + i * RETRY_GAP_MS);
  assert.equal(retryDecision(s, day, t0 + 10 * RETRY_GAP_MS), "giveup");
});

test("state from a previous day or corrupt storage is ignored", () => {
  const old = { day: "2026-12-07", attempts: 3, nextAt: 0 };
  assert.equal(retryDecision(old, day, t0), "send");
  assert.equal(afterFailure(old, day, t0).attempts, 1);
  assert.equal(retryDecision({ day, attempts: Number.NaN, nextAt: 0 }, day, t0), "send");
});

test("only the retainer unique index violation is treated as already synced", () => {
  assert.equal(isRetainerDuplicateError({ code: "23505", message: 'duplicate key value violates unique constraint "orders_retainer_due_uidx"' }), true);
  assert.equal(isRetainerDuplicateError({ code: "23505", message: 'duplicate key value violates unique constraint "orders_pkey"' }), false);
  assert.equal(isRetainerDuplicateError({ code: "42501", message: "orders_retainer_due_uidx" }), false);
  assert.equal(isRetainerDuplicateError(null), false);
});
