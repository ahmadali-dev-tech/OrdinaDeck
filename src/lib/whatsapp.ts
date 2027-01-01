import { format, parseISO } from "date-fns";
import type { Order } from "@/store/types";
import type { Quote } from "./workspaceExtras";
import type { WeeklyDigest } from "./digest";
import { money } from "./utils";

export function cleanPhone(raw?: string): string {
  return (raw || "").replace(/[^\d]/g, "");
}

export function whatsappUrl(phone: string | undefined, message: string): string {
  const digits = cleanPhone(phone);
  const text = encodeURIComponent(message);
  return digits ? `https://wa.me/${digits}?text=${text}` : `https://wa.me/?text=${text}`;
}

export function openWhatsApp(phone: string | undefined, message: string) {
  const url = whatsappUrl(phone, message);
  if (typeof window.open === "function") {
    window.open(url, "_blank", "noopener,noreferrer");
  } else {
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}

export function orderWhatsAppMessage(order: Order, remaining: number, workspaceName: string): string {
  const from = workspaceName || "OrdinaDeck";
  const due = order.dueDate ? format(parseISO(order.dueDate), "MMM d, yyyy") : null;
  if (order.payment === "paid") {
    return [
      `Hi ${order.client || "there"},`,
      ``,
      `Quick update on *${order.title}* (${money(order.gross, order.currency)}) — payment is marked complete. Thank you!`,
      ``,
      `— ${from}`,
    ].join("\n");
  }
  return [
    `Hi ${order.client || "there"},`,
    ``,
    `Friendly reminder regarding *${order.title}* (${order.marketplace}):`,
    `• Remaining balance: *${money(remaining, order.currency)}*`,
    due ? `• Due date: ${due}` : null,
    ``,
    `Let me know if you have any questions!`,
    `— ${from}`,
  ]
    .filter((l) => l !== null)
    .join("\n");
}

export function quoteWhatsAppMessage(quote: Quote, workspaceName: string, portalUrl?: string): string {
  const from = workspaceName || "OrdinaDeck";
  const valid = quote.validUntil ? format(parseISO(quote.validUntil), "MMM d, yyyy") : null;
  return [
    `Hi ${quote.client || "there"},`,
    ``,
    `Here is your proposal for *${quote.title}*:`,
    quote.scope ? `\n${quote.scope}\n` : null,
    `• Proposed Total: *${money(quote.gross, quote.currency)}*`,
    valid ? `• Valid until: ${valid}` : null,
    portalUrl ? `\nReview & accept your order here:\n${portalUrl}` : null,
    ``,
    `Reply here if you'd like me to get started!`,
    `— ${from}`,
  ]
    .filter((l) => l !== null)
    .join("\n");
}

export function digestWhatsAppMessage(d: WeeklyDigest): string {
  return [
    `*OrdinaDeck Weekly Digest* (${d.from} to ${d.to})`,
    ``,
    `• Revenue: *${money(d.revenue, d.currency)}*`,
    `• Expenses: ${money(d.expenses, d.currency)}`,
    `• Net Profit: *${money(d.profit, d.currency)}*`,
    `• Billable Hours: ${d.hours.toFixed(1)}h`,
    d.topClient ? `• Top Client: ${d.topClient.name} (${money(d.topClient.amount, d.currency)})` : null,
    `• Overdue Tasks: ${d.overdueCount}`,
    `• Renewals (next 7d): ${d.renewalsCount}`,
  ]
    .filter((l) => l !== null)
    .join("\n");
}
