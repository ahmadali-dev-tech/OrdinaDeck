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
