import { addDays, format, parseISO, startOfDay, subDays } from "date-fns";
import type { Data, Order } from "@/store/types";
import type { WorkspaceExtras } from "./workspaceExtras";
import { convertAmount } from "./currency";
import { money } from "./utils";

export interface WeeklyDigest {
  from: string;
  to: string;
  currency: string;
  revenue: number;
  expenses: number;
  profit: number;
  hours: number;
  topClient: { name: string; amount: number } | null;
  completedOrdersCount: number;
  pendingOrdersCount: number;
  overdueInvoicesCount: number;
  overdueInvoicesAmount: number;
  overdueCount: number;
  renewalsCount: number;
  prompt: string;
  summaryText: string;
}

export const isInvoiceOverdue = (o: Order, now = new Date()): boolean =>
  o.payment !== "paid" &&
  o.delivery !== "cancelled" &&
  !!o.dueDate &&
  parseISO(o.dueDate) < startOfDay(now);

export const isDeliveryOverdue = (o: Order, now = new Date()): boolean =>
  !["completed", "cancelled"].includes(o.delivery) &&
  !!o.dueDate &&
  parseISO(o.dueDate) < startOfDay(now);

export function buildWeeklyDigest(data: Data, extras: WorkspaceExtras, now = new Date()): WeeklyDigest {
  const cur = data.settings.currency;
  const from = format(subDays(now, 6), "yyyy-MM-dd");
  const to = format(now, "yyyy-MM-dd");
  const val = (amt: number, c: string) =>
    extras.useConversion ? convertAmount(amt, c, cur, extras.exchangeRates) : c === cur ? amt : 0;

  const weekInc = data.income.filter((i) => i.date.slice(0, 10) >= from && i.date.slice(0, 10) <= to);
  const weekExp = data.expenses.filter((e) => e.date.slice(0, 10) >= from && e.date.slice(0, 10) <= to);
  const revenue = weekInc.reduce((s, i) => s + val(i.amount, i.currency), 0);
  const expenses = weekExp.reduce((s, e) => s + val(e.amount, e.currency), 0);
  const profit = revenue - expenses;

  const hours =
    extras.timeLogs
      .filter((l) => l.createdAt.slice(0, 10) >= from && l.createdAt.slice(0, 10) <= to)
      .reduce((s, l) => s + l.seconds, 0) / 3600;

  const byClient: Record<string, number> = {};
  weekInc.forEach((i) => {
    const k = (i.source || "").trim();
    if (k) byClient[k] = (byClient[k] || 0) + val(i.amount, i.currency);
  });
  const topEntry = Object.entries(byClient).sort((a, b) => b[1] - a[1])[0];
  const topClient = topEntry ? { name: topEntry[0], amount: topEntry[1] } : null;

  const completedOrders = data.orders.filter(
    (o) => o.delivery === "completed" && o.orderDate >= from && o.orderDate <= to
  );
  const pendingOrders = data.orders.filter((o) => o.delivery === "active" || o.delivery === "pending");
  const overdueInvoices = data.orders.filter((o) => isInvoiceOverdue(o, now));
  const overdueInvoicesAmount = overdueInvoices.reduce((s, o) => {
    const paid = extras.orderPayments.filter((p) => p.orderId === o.id).reduce((a, p) => a + p.amount, 0);
    return s + val(Math.max(0, o.net - paid), o.currency);
  }, 0);

  const today = startOfDay(now);
  const overdueTasks = data.tasks.filter((t) => !t.done && t.due && parseISO(t.due) < today);
  const nextWeek = format(addDays(today, 7), "yyyy-MM-dd");
  const renewals = data.subscriptions.filter(
    (s) => s.status === "active" && s.nextBilling >= to && s.nextBilling <= nextWeek
  );

  const prompt = [
    `Give me a concise weekly business digest ("what happened last week" and "what's pending") plus 3 prioritized next actions based on my OrdinaDeck numbers for ${from} to ${to}:`,
    `- Revenue: ${money(revenue, cur)}`,
    `- Expenses: ${money(expenses, cur)}`,
    `- Net profit: ${money(profit, cur)}`,
    `- Orders completed: ${completedOrders.length} · Active/pending orders: ${pendingOrders.length}`,
    `- Overdue invoices: ${overdueInvoices.length} (${money(overdueInvoicesAmount, cur)})`,
    `- Billable hours tracked: ${hours.toFixed(1)}h`,
    `- Top-earning client this week: ${topClient ? `${topClient.name} (${money(topClient.amount, cur)})` : "None recorded"}`,
    `- Overdue tasks (${overdueTasks.length}): ${overdueTasks.slice(0, 5).map((t) => t.title).join(", ") || "None"}`,
    `- Upcoming renewals in next 7 days (${renewals.length}): ${renewals.map((r) => `${r.name} (${money(r.amount, r.currency)})`).join(", ") || "None"}`,
  ].join("\n");

  const summaryText = [
    `OrdinaDeck Weekly Summary (${from} to ${to})`,
    "",
    "Last 7 days:",
    `• Revenue: ${money(revenue, cur)}`,
    `• Expenses: ${money(expenses, cur)}`,
    `• Net profit: ${money(profit, cur)}`,
    `• Billable hours: ${hours.toFixed(1)}h`,
    `• Orders completed: ${completedOrders.length}`,
    ...(topClient ? [`• Top client: ${topClient.name} (${money(topClient.amount, cur)})`] : []),
    "",
    "What's pending:",
    `• Active / pending orders: ${pendingOrders.length}`,
    `• Overdue invoices: ${overdueInvoices.length} (${money(overdueInvoicesAmount, cur)})`,
    `• Overdue tasks: ${overdueTasks.length}`,
    `• Renewals next 7 days: ${renewals.length}`,
  ].join("\n");

  return {
    from,
    to,
    currency: cur,
    revenue,
    expenses,
    profit,
    hours,
    topClient,
    completedOrdersCount: completedOrders.length,
    pendingOrdersCount: pendingOrders.length,
    overdueInvoicesCount: overdueInvoices.length,
    overdueInvoicesAmount,
    overdueCount: overdueTasks.length,
    renewalsCount: renewals.length,
    prompt,
    summaryText,
  };
}
