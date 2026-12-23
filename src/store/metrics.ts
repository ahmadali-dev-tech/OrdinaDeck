import { addDays, differenceInCalendarDays, eachDayOfInterval, eachMonthOfInterval, endOfDay, format, isWithinInterval, parseISO, startOfDay, startOfMonth, startOfQuarter, startOfWeek, startOfYear, subMonths, subQuarters, subWeeks, subYears } from "date-fns";
import type { Cycle, Data } from "./types";
import { convertAmount } from "@/lib/currency";

export type Period = "week" | "month" | "quarter" | "year";
export interface Range { start: Date; end: Date }
export interface MetricsOptions {
  useConversion?: boolean;
  exchangeRates?: Record<string, number>;
  taxRatePct?: number;
  orderPayments?: { orderId: string; amount: number }[];
  timeLogs?: { seconds: number; createdAt: string }[];
  subcontractorPayouts?: { amount: number; currency: string; paidDate?: string; createdAt: string }[];
}

export function ranges(period: Period, now = new Date()): { cur: Range; prev: Range } {
  const end = endOfDay(now);
  const starts = { week: startOfWeek(now, { weekStartsOn: 1 }), month: startOfMonth(now), quarter: startOfQuarter(now), year: startOfYear(now) };
  const start = starts[period];
  const prevStart = { week: subWeeks, month: subMonths, quarter: subQuarters, year: subYears }[period](start, 1);
  const elapsed = differenceInCalendarDays(end, start);
  return { cur: { start, end }, prev: { start: prevStart, end: endOfDay(addDays(prevStart, elapsed)) } };
}
const inR = (iso: string | undefined, r: Range) => !!iso && isWithinInterval(parseISO(iso), r);
export const monthly = (amount: number, c: Cycle) => ({ weekly: (amount * 52) / 12, monthly: amount, quarterly: amount / 3, yearly: amount / 12 }[c]);

export function compute(data: Data, period: Period, now = new Date(), opts?: MetricsOptions) {
  const cur = data.settings.currency;
  const convert = !!opts?.useConversion;
  const rates = opts?.exchangeRates;
  const val = (amount: number, currency: string) => convert ? convertAmount(amount, currency, cur, rates) : amount;

  const { cur: R, prev: P } = ranges(period, now);
  const inc = convert ? data.income.map((i) => ({ ...i, amount: val(i.amount, i.currency) })) : data.income.filter((i) => i.currency === cur);
  const exp = convert ? data.expenses.map((e) => ({ ...e, amount: val(e.amount, e.currency) })) : data.expenses.filter((e) => e.currency === cur);
  const sum = (l: { amount: number; date: string }[], r: Range) => l.filter((x) => inR(x.date, r)).reduce((s, x) => s + x.amount, 0);
  const earn = sum(inc, R), earnP = sum(inc, P), spend = sum(exp, R), spendP = sum(exp, P);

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

  const today = startOfDay(now);
  const overdueOrders = data.orders.filter((o) => o.dueDate && !["completed", "cancelled"].includes(o.delivery) && parseISO(o.dueDate) < today);

  const daily = period === "week" || period === "month";
  const buckets = daily
    ? eachDayOfInterval(R).map((d) => ({ key: format(d, "yyyy-MM-dd"), label: format(d, period === "week" ? "EEE" : "d") }))
    : eachMonthOfInterval(R).map((d) => ({ key: format(d, "yyyy-MM"), label: format(d, "MMM") }));
  const kLen = daily ? 10 : 7;
  const series = buckets.map((b) => {
    const income = inc.filter((i) => i.date.slice(0, kLen) === b.key).reduce((s, x) => s + x.amount, 0);
    const expense = exp.filter((e) => e.date.slice(0, kLen) === b.key).reduce((s, x) => s + x.amount, 0);
    return { label: b.label, income, expense };
  });
  const monthlyProfit = eachMonthOfInterval({ start: subMonths(startOfMonth(now), 5), end: now }).map((d) => {
    const k = format(d, "yyyy-MM");
    const i = inc.filter((x) => x.date.slice(0, 7) === k).reduce((s, x) => s + x.amount, 0);
    const e = exp.filter((x) => x.date.slice(0, 7) === k).reduce((s, x) => s + x.amount, 0);
    return { label: format(d, "MMM"), profit: i - e };
  });
  const byPlatform: Record<string, number> = {};
  inc.filter((i) => inR(i.date, R)).forEach((i) => { const k = i.marketplace || "Direct"; byPlatform[k] = (byPlatform[k] || 0) + i.amount; });
  const platforms = Object.entries(byPlatform).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);

  const transactions = [
    ...inc.map((i) => ({ id: i.id, type: "income" as const, label: i.source || i.category, amount: i.amount, date: i.date })),
    ...exp.map((e) => ({ id: e.id, type: "expense" as const, label: e.category, amount: e.amount, date: e.date })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);

  const openTasks = data.tasks.filter((t) => !t.done);
  const subPayouts = (opts?.subcontractorPayouts ?? []).filter((sp) => convert || sp.currency === cur);
  const subTotal = subPayouts
    .filter((sp) => inR(sp.paidDate || sp.createdAt.slice(0, 10), R))
    .reduce((s, sp) => s + val(sp.amount, sp.currency), 0);
  const profit = earn - spend;
  const taxRatePct = opts?.taxRatePct ?? 0;
  const taxEstimate = profit > 0 && taxRatePct > 0 ? (profit * taxRatePct) / 100 : 0;

  const monthPrefix = format(now, "yyyy-MM");
  const monthEarn = inc.filter((x) => x.date.slice(0, 7) === monthPrefix).reduce((s, x) => s + x.amount, 0);
  const monthHours = (opts?.timeLogs ?? []).filter((l) => l.createdAt.slice(0, 7) === monthPrefix).reduce((s, l) => s + l.seconds, 0) / 3600;

  return {
    earn, earnP, spend, spendP, subTotal, profit, netAfterSub: profit - subTotal, profitP: earnP - spendP, taxEstimate, afterTaxProfit: profit - taxEstimate,
    monthEarn, monthHours, outstanding, subMonthly,
    counts: {
      active: data.orders.filter((o) => o.delivery === "active").length,
      completed: data.orders.filter((o) => o.delivery === "completed").length,
      pendingPay: data.orders.filter((o) => o.delivery !== "cancelled" && o.payment !== "paid").length,
      overdue: overdueOrders.length,
    },
    series, monthlyProfit, platforms, transactions,
    overdueTasks: openTasks.filter((t) => t.due && parseISO(t.due) < today),
    upcomingTasks: openTasks.filter((t) => t.due && parseISO(t.due) >= today).sort((a, b) => a.due!.localeCompare(b.due!)).slice(0, 5),
    renewals: active.filter((s) => inR(s.nextBilling, { start: today, end: addDays(today, 14) })).sort((a, b) => a.nextBilling.localeCompare(b.nextBilling)),
    recentOrders: [...data.orders].sort((a, b) => b.orderDate.localeCompare(a.orderDate)).slice(0, 6),
    recentNotes: [...data.notes].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4),
    otherCurrency: convert ? 0 : data.income.length + data.expenses.length - inc.length - exp.length,
  };
}

export function monthlySeries(items: { amount: number; date: string; currency: string }[], currency: string, n = 6, now = new Date(), opts?: MetricsOptions) {
  const convert = !!opts?.useConversion;
  const rates = opts?.exchangeRates;
  return eachMonthOfInterval({ start: subMonths(startOfMonth(now), n - 1), end: now }).map((d) => {
    const k = format(d, "yyyy-MM");
    return {
      label: format(d, "MMM"),
      value: items
        .filter((x) => (convert || x.currency === currency) && x.date.slice(0, 7) === k)
        .reduce((s, x) => s + (convert ? convertAmount(x.amount, x.currency, currency, rates) : x.amount), 0),
    };
  });
}
export const sumMonth = (items: { amount: number; date: string; currency: string }[], currency: string, offset = 0, now = new Date(), opts?: MetricsOptions) =>
  monthlySeries(items, currency, offset + 1, now, opts)[0].value;
