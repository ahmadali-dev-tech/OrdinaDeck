import { round2 } from "./fees";

/** Default approximate rates relative to 1 USD. Users can customize rates in Settings. */
export const DEFAULT_USD_RATES: Record<string, number> = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  PKR: 278,
  INR: 84,
  AED: 3.67,
  CAD: 1.39,
  AUD: 1.53,
};

export function defaultRatesForBase(base: string): Record<string, number> {
  const basePerUsd = DEFAULT_USD_RATES[base] ?? 1;
  const out: Record<string, number> = {};
  for (const [cur, perUsd] of Object.entries(DEFAULT_USD_RATES)) {
    // 1 unit of `cur` in `base` = basePerUsd / perUsd
    out[cur] = Number((basePerUsd / perUsd).toFixed(4));
  }
  out[base] = 1;
  return out;
}

/** Fetches live FX rates from open.er-api.com and returns 1 foreign unit -> base currency. */
export async function fetchLiveRates(base: string, currencies: string[]): Promise<Record<string, number>> {
  const res = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`, {
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Exchange rate service returned ${res.status}`);
  const json = await res.json();
  if (json?.result !== "success" || !json?.rates) {
    throw new Error("Unexpected response from exchange rate service");
  }
  const out: Record<string, number> = {};
  for (const cur of currencies) {
    if (cur === base) {
      out[cur] = 1;
      continue;
    }
    const perBase = Number(json.rates[cur]);
    if (perBase > 0) {
      out[cur] = Number((1 / perBase).toFixed(4));
    }
  }
  return out;
}

export function convertAmount(
  amount: number,
  fromCurrency: string,
  baseCurrency: string,
  rates?: Record<string, number>
): number {
  if (!fromCurrency || fromCurrency === baseCurrency) return amount;
  const rate = rates?.[fromCurrency];
  if (rate && rate > 0) return round2(amount * rate);
  const fromUsd = DEFAULT_USD_RATES[fromCurrency];
  const baseUsd = DEFAULT_USD_RATES[baseCurrency];
  if (fromUsd && baseUsd) return round2((amount / fromUsd) * baseUsd);
  return amount;
}


export interface BankDeductionConfig {
  withdrawalFeePct?: number;
  withdrawalFixedFee?: number;
  fxSpreadPct?: number;
}

export interface BankTakeHomeResult {
  orderNet: number;
  afterWithdrawal: number;
  withdrawalFee: number;
  fxRate: number;
  effectiveFxRate: number;
  bankAmount: number;
  bankCurrency: string;
}

export function calcBankTakeHome(
  net: number,
  fromCurrency: string,
  baseCurrency: string,
  rates?: Record<string, number>,
  deductions?: BankDeductionConfig,
): BankTakeHomeResult {
  const wPct = Math.max(0, Math.min(100, Number(deductions?.withdrawalFeePct ?? 0)));
  const wFixed = Math.max(0, Number(deductions?.withdrawalFixedFee ?? 0));
  const spread = Math.max(0, Math.min(50, Number(deductions?.fxSpreadPct ?? 0)));

  const pctFee = round2((net * wPct) / 100);
  const withdrawalFee = round2(Math.min(net, pctFee + wFixed));
  const afterWithdrawal = round2(Math.max(0, net - withdrawalFee));

  const sameCurrency = !fromCurrency || fromCurrency === baseCurrency;
  let fxRate = 1;
  if (!sameCurrency) {
    const custom = rates?.[fromCurrency];
    if (custom && custom > 0) fxRate = custom;
    else {
      const fromUsd = DEFAULT_USD_RATES[fromCurrency];
      const baseUsd = DEFAULT_USD_RATES[baseCurrency];
      if (fromUsd && baseUsd) fxRate = baseUsd / fromUsd;
    }
  }
  const effectiveFxRate = sameCurrency ? 1 : Number((fxRate * (1 - spread / 100)).toFixed(4));
  const bankAmount = sameCurrency ? afterWithdrawal : round2(afterWithdrawal * effectiveFxRate);

  return {
    orderNet: net,
    afterWithdrawal,
    withdrawalFee,
    fxRate,
    effectiveFxRate,
    bankAmount,
    bankCurrency: baseCurrency,
  };
}
