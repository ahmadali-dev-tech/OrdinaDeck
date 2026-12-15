import test from "node:test";
import assert from "node:assert/strict";
import { calcBankTakeHome } from "../src/lib/currency";

test("calcBankTakeHome deducts withdrawal % + fixed fee and applies FX spread", () => {
  const res = calcBankTakeHome(
    180,
    "USD",
    "PKR",
    { USD: 278 },
    { withdrawalFeePct: 2, withdrawalFixedFee: 1, fxSpreadPct: 2 },
  );
  // 2% of 180 = 3.60; + 1 = 4.60; afterWithdrawal = 175.40
  assert.equal(res.withdrawalFee, 4.6);
  assert.equal(res.afterWithdrawal, 175.4);
  // effectiveFxRate = 278 * 0.98 = 272.44
  assert.equal(res.effectiveFxRate, 272.44);
  assert.equal(res.bankAmount, 47785.98);
  assert.equal(res.bankCurrency, "PKR");
});

test("calcBankTakeHome ignores FX spread when order currency matches base currency", () => {
  const res = calcBankTakeHome(
    10000,
    "PKR",
    "PKR",
    { USD: 278 },
    { withdrawalFeePct: 1, withdrawalFixedFee: 100, fxSpreadPct: 3 },
  );
  assert.equal(res.withdrawalFee, 200);
  assert.equal(res.effectiveFxRate, 1);
  assert.equal(res.bankAmount, 9800);
});
