import { endOfDay, isWithinInterval, parseISO, startOfDay } from "date-fns";
import { compute, ranges } from "@/store/metrics";
import type { Data } from "@/store/types";
import type { QueryResult } from "./types";

const L: Record<string, string> = { earnings: "Earnings", expenses: "Expenses", profit: "Net profit", outstanding: "Outstanding payments", subscriptions_monthly: "Monthly subscriptions", active_orders: "Active orders", completed_orders: "Completed orders", overdue_orders: "Overdue orders", open_tasks: "Open tasks", overdue_tasks: "Overdue tasks" };
const P: Record<string, string> = { today: "today", week: "this week", month: "this month", quarter: "this quarter", year: "this year", all: "all time" };

/** Figures come from stored data, never from the AI. */
export function runQuery(data: Data, metric: string, period: string): QueryResult {
  const cur = data.settings.currency, now = new Date();
  const within = (iso: string) => {
    if (period === "all") return true;
    const r = period === "today" ? { start: startOfDay(now), end: endOfDay(now) } : ranges(period as "week", now).cur;
    return isWithinInterval(parseISO(iso), r);
  };
  const sum = (l: { amount: number; date: string; currency: string }[]) => l.filter((x) => x.currency === cur && within(x.date)).reduce((s, x) => s + x.amount, 0);
  const m = compute(data, "month", now);
  const label = `${L[metric] ?? metric} · ${["outstanding", "subscriptions_monthly", "active_orders", "completed_orders", "overdue_orders", "open_tasks", "overdue_tasks"].includes(metric) ? "now" : P[period] ?? period}`;
  const money = (value: number): QueryResult => ({ label, value, kind: "money", currency: cur });
  const count = (value: number): QueryResult => ({ label, value, kind: "count", currency: cur });
  switch (metric) {
    case "earnings": return money(sum(data.income));
    case "expenses": return money(sum(data.expenses));
    case "profit": return money(sum(data.income) - sum(data.expenses));
    case "outstanding": return money(m.outstanding);
    case "subscriptions_monthly": return money(m.subMonthly);
    case "active_orders": return count(m.counts.active);
    case "completed_orders": return count(m.counts.completed);
    case "overdue_orders": return count(m.counts.overdue);
    case "open_tasks": return count(data.tasks.filter((t) => !t.done).length);
    default: return count(m.overdueTasks.length);
  }
}
