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
  const serviceId = import.meta.env.VITE_EMAILJS_SERVICE_ID;
  const templateId = import.meta.env.VITE_EMAILJS_TEMPLATE_ID;
  const publicKey = import.meta.env.VITE_EMAILJS_PUBLIC_KEY;
  if (!serviceId || !templateId || !publicKey) {
    throw new Error("EmailJS is not configured.");
  }

  const res = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      service_id: serviceId,
      template_id: templateId,
      user_id: publicKey,
      template_params: {
        to_email: payload.to,
        subject: payload.subject,
        message: payload.body,
        reply_to: payload.replyTo || "",
      },
    }),
  });

  if (!res.ok) {
    throw new Error((await res.text().catch(() => "")) || "Failed to send email.");
  }
  return {};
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
