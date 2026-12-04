import type { Marketplace } from "@/store/types";
export const DEFAULT_MARKETPLACES: Marketplace[] = [
  { name: "Fiverr", feePct: 20 }, { name: "Upwork", feePct: 10 }, { name: "Freelancer.com", feePct: 10 },
  { name: "PeoplePerHour", feePct: 15 }, { name: "Direct", feePct: 0 }, { name: "Other", feePct: 0 },
];
export const CURRENCIES = ["USD", "EUR", "GBP", "PKR", "INR", "AED", "CAD", "AUD"];
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
/** Gross - Platform Fee = Net */
export function calcFee(gross: number, pct: number) {
  const fee = round2((gross * pct) / 100);
  return { fee, net: round2(gross - fee) };
}
