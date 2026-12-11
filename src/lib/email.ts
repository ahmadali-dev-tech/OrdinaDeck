import { cloudEnabled, supabase } from "@/lib/supabase";
import { money } from "@/lib/utils";
import type { Order } from "@/store/types";

export interface SendEmailPayload {
  to: string;
  subject: string;
  body: string;
  replyTo?: string;
}

export async function sendEmail(payload: SendEmailPayload): Promise<{ id?: string }> {
  if (!cloudEnabled || !supabase) {
    throw new Error("Cloud sync must be enabled to send emails.");
  }

  const { data, error } = await supabase.functions.invoke("send-email", {
    body: payload,
  });

  if (error) {
    let detail = error.message || "Failed to send email.";
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === "function") {
      const body = await ctx.json().catch(() => null);
      if (body?.error) detail = String(body.error);
    }
    throw new Error(detail);
  }
  if (data && typeof data === "object" && "ok" in data && !data.ok) {
    throw new Error(String((data as { error?: string }).error || "Failed to send email."));
  }

  return { id: (data as { id?: string } | null)?.id };
}

export function orderEmailTemplate(order: Order, remaining: number, workspaceName?: string) {
  const sender = workspaceName?.trim() || "OrdinaDeck";
  const client = order.client?.trim() || "there";
  const lines = [
    `Hi ${client},`,
    "",
    `Here is an update on your order "${order.title}" (${order.marketplace}):`,
    `• Delivery status: ${order.delivery}`,
    `• Payment status: ${order.payment}`,
    `• Total: ${money(order.net, order.currency)}`,
    ...(remaining > 0 ? [`• Balance remaining: ${money(remaining, order.currency)}`] : []),
    ...(order.dueDate ? [`• Due date: ${order.dueDate}`] : []),
    "",
    "Please let me know if you have any questions.",
    "",
    `Best regards,`,
    sender,
  ];
  return {
    subject: `Order Update: ${order.title}`,
    body: lines.join("\n"),
  };
}
