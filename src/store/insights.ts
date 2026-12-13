import { addDays, differenceInCalendarDays, eachMonthOfInterval, endOfMonth, format, parseISO, startOfMonth, startOfQuarter, startOfYear, subDays, subMonths } from "date-fns";
import type { Data } from "./types";
import { monthly } from "./metrics";
import { convertAmount } from "@/lib/currency";

export interface DateRange { from: string; to: string }
export type Preset = "month" | "30d" | "quarter" | "year" | "12m" | "custom";
export interface InsightsOptions {
  useConversion?: boolean;
  exchangeRates?: Record<string, number>;
  taxRatePct?: number;
  timeLogs?: { entityType: string; entityId: string; seconds: number; createdAt: string }[];
  orderPayments?: { orderId: string; amount: number }[];
}

const iso = (d: Date) => format(d, "yyyy-MM-dd");
const within = (d: string | undefined, r: DateRange) => !!d && d.slice(0, 10) >= r.from && d.slice(0, 10) <= r.to;

export function presetRange(p: Exclude<Preset, "custom">, now = new Date()): DateRange {
  const to = iso(now);
  switch (p) {
    case "month": return { from: iso(startOfMonth(now)), to };
    case "30d": return { from: iso(subDays(now, 29)), to };
    case "quarter": return { from: iso(startOfQuarter(now)), to };
    case "year": return { from: iso(startOfYear(now)), to };
    case "12m": return { from: iso(startOfMonth(subMonths(now, 11))), to };
  }
}

export function previousRange(r: DateRange): DateRange {
  const days = differenceInCalendarDays(parseISO(r.to), parseISO(r.from)) + 1;
  return { from: iso(addDays(parseISO(r.from), -days)), to: iso(addDays(parseISO(r.from), -1)) };
}

const sum = (l: { amount: number }[]) => l.reduce((s, x) => s + x.amount, 0);
const group = <T,>(l: T[], key: (x: T) => string, val: (x: T) => number) => {
  const m: Record<string, number> = {};
  l.forEach((x) => { const k = key(x) || "Uncategorized"; m[k] = (m[k] || 0) + val(x); });
  return Object.entries(m).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
};

export function computeInsights(data: Data, range: DateRange, opts?: InsightsOptions) {
  const cur = data.settings.currency, prev = previousRange(range);
  const convert = !!opts?.useConversion;
  const rates = opts?.exchangeRates;
  const val = (amount: number, currency: string) => convert ? convertAmount(amount, currency, cur, rates) : amount;

  const inc = convert ? data.income.map((i) => ({ ...i, amount: val(i.amount, i.currency) })) : data.income.filter((i) => i.currency === cur);
  const exp = convert ? data.expenses.map((e) => ({ ...e, amount: val(e.amount, e.currency) })) : data.expenses.filter((e) => e.currency === cur);
  const income = sum(inc.filter((i) => within(i.date, range))), incomeP = sum(inc.filter((i) => within(i.date, prev)));
  const spend = sum(exp.filter((e) => within(e.date, range))), spendP = sum(exp.filter((e) => within(e.date, prev)));

  const orders = (convert
    ? data.orders.map((o) => ({ ...o, gross: val(o.gross, o.currency), fee: val(o.fee, o.currency), net: val(o.net, o.currency) }))
    : data.orders.filter((o) => o.currency === cur)
  ).filter((o) => o.delivery !== "cancelled" && within(o.orderDate, range));

  const fees = orders.reduce((s, o) => s + o.fee, 0);
  const gross = orders.reduce((s, o) => s + o.gross, 0), net = orders.reduce((s, o) => s + o.net, 0);
  const mp: Record<string, { orders: number; gross: number; fees: number; net: number }> = {};
  orders.forEach((o) => { const k = o.marketplace || "Direct"; const r = (mp[k] ||= { orders: 0, gross: 0, fees: 0, net: 0 }); r.orders++; r.gross += o.gross; r.fees += o.fee; r.net += o.net; });
  const marketplaces = Object.entries(mp).map(([name, v]) => ({
    name,
    ...v,
    feePct: v.gross ? (v.fees / v.gross) * 100 : 0,
    aov: v.orders ? v.gross / v.orders : 0,
    avgNet: v.orders ? v.net / v.orders : 0,
  })).sort((a, b) => b.net - a.net);

  const clientMap = new Map<string, { name: string; orders: number; gross: number; net: number; lastDate: string }>();
  orders.forEach((o) => {
    const raw = (o.client || "").trim();
    if (!raw) return;
    const key = raw.toLowerCase();
    const entry = clientMap.get(key) || { name: raw, orders: 0, gross: 0, net: 0, lastDate: "" };
    entry.orders += 1;
    entry.gross += o.gross;
    entry.net += o.net;
    if (o.orderDate && o.orderDate > entry.lastDate) entry.lastDate = o.orderDate;
    clientMap.set(key, entry);
  });
  const allOrderClients = [...clientMap.values()];
  const repeatClients = allOrderClients.filter((c) => c.orders >= 2).length;
  const totalOrderClients = allOrderClients.length;
  const repeatRate = totalOrderClients > 0 ? (repeatClients / totalOrderClients) * 100 : 0;
  const dormantClients = allOrderClients.filter(
    (c) => c.orders >= 2 && c.lastDate && differenceInCalendarDays(new Date(), parseISO(c.lastDate)) > 60
  ).length;
  const topClients = allOrderClients
    .sort((a, b) => b.net - a.net)
    .slice(0, 5)
    .map((c) => ({ ...c, sharePct: net > 0 ? (c.net / net) * 100 : 0 }));
  const topShare = topClients[0]?.sharePct ?? 0;

  const incomeByMp = group(inc.filter((i) => within(i.date, range)), (i) => i.marketplace || "Direct", (i) => i.amount);
  const months = eachMonthOfInterval({ start: parseISO(range.from), end: parseISO(range.to) }).map((d) => {
    const k = format(d, "yyyy-MM");
    const i = sum(inc.filter((x) => x.date.slice(0, 7) === k && within(x.date, range))), e = sum(exp.filter((x) => x.date.slice(0, 7) === k && within(x.date, range)));
    return { key: k, label: format(d, "MMM yy"), income: i, expense: e, profit: i - e, end: endOfMonth(d) };
  }).map((m, idx, all) => ({ ...m, growth: idx === 0 || all[idx - 1].income === 0 ? null : ((m.income - all[idx - 1].income) / all[idx - 1].income) * 100 }));

  const active = convert
    ? data.subscriptions.filter((s) => s.status === "active")
    : data.subscriptions.filter((s) => s.status === "active" && s.currency === cur);
  const subMonthly = active.reduce((s, x) => s + monthly(val(x.amount, x.currency), x.cycle), 0);

  const paidByOrder = new Map<string, number>();
  (opts?.orderPayments ?? []).forEach((p) => paidByOrder.set(p.orderId, (paidByOrder.get(p.orderId) ?? 0) + p.amount));
  const outstanding = data.orders
    .filter((o) => (convert || o.currency === cur) && o.delivery !== "cancelled" && o.payment !== "paid")
    .reduce((s, o) => {
      const paid = Math.min(o.net, paidByOrder.get(o.id) ?? 0);
      return s + val(Math.max(0, o.net - paid), o.currency);
    }, 0);

  const inRangeIncomeCount = data.income.filter((i) => within(i.date, range)).length, inRangeExpenseCount = data.expenses.filter((e) => within(e.date, range)).length;

  const profit = income - spend;
  const taxRatePct = opts?.taxRatePct ?? 0;
  const taxEstimate = profit > 0 && taxRatePct > 0 ? (profit * taxRatePct) / 100 : 0;

  const logsInRange = (opts?.timeLogs ?? []).filter((l) => within(l.createdAt, range));
  const totalSeconds = logsInRange.reduce((s, l) => s + l.seconds, 0);
  const totalHours = totalSeconds / 3600;
  const hourlyRate = totalHours > 0 ? income / totalHours : null;

  return {
    currency: cur, range, prev, income, incomeP, spend, spendP, profit, profitP: incomeP - spendP,
    taxEstimate, afterTaxProfit: profit - taxEstimate, totalHours, hourlyRate,
    fees, gross, net, marketplaces, topPlatform: incomeByMp[0] ?? null, incomeByMp, months,
    clientInsights: { topClients, repeatClients, totalOrderClients, repeatRate, topShare, dormantClients },
    expenseByCategory: group(exp.filter((e) => within(e.date, range)), (e) => e.category, (e) => e.amount),
    subMonthly, subAnnual: subMonthly * 12, activeSubs: active.length, cancelledSubs: data.subscriptions.filter((s) => s.status === "cancelled").length,
    subByCategory: group(active, (s) => s.category, (s) => monthly(val(s.amount, s.currency), s.cycle)),
    outstanding, orderCount: orders.length,
    excluded: convert ? 0 : inRangeIncomeCount + inRangeExpenseCount - inc.filter((i) => within(i.date, range)).length - exp.filter((e) => within(e.date, range)).length,
    empty: orders.length + inc.filter((i) => within(i.date, range)).length + exp.filter((e) => within(e.date, range)).length === 0,
  };
}
export type Insights = ReturnType<typeof computeInsights>;

export function insightsCsv(ins: Insights) {
  return {
    monthly: { headers: ["Month", `Income (${ins.currency})`, `Expenses (${ins.currency})`, `Profit (${ins.currency})`, "Income growth vs previous month (%)"],
      rows: ins.months.map((m) => [m.key, m.income, m.expense, m.profit, m.growth === null ? "" : Number(m.growth.toFixed(1))]) },
    marketplaces: { headers: ["Marketplace", "Orders", `Gross (${ins.currency})`, `Platform fees (${ins.currency})`, `Net (${ins.currency})`, "Effective fee (%)"],
      rows: ins.marketplaces.map((m) => [m.name, m.orders, m.gross, m.fees, m.net, Number(m.feePct.toFixed(2))]) },
  };
}
