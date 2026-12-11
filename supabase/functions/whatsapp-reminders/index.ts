// Scheduled Supabase Edge Function: sends automated reminders & weekly digest
// via Telegram Bot and/or Meta WhatsApp Cloud API.
// Deploy: supabase functions deploy whatsapp-reminders --no-verify-jwt
// Secrets:
//   supabase secrets set TELEGRAM_BOT_TOKEN=... SERVICE_ROLE_KEY=... CRON_SECRET=...
//   (Optional for Meta Cloud API: WHATSAPP_TOKEN=... WHATSAPP_PHONE_NUMBER_ID=...)

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sendResendEmail } from "../_shared/resend.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SERVICE_ROLE_KEY") ?? "";
const TELEGRAM_BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
const WHATSAPP_TOKEN = Deno.env.get("WHATSAPP_TOKEN") ?? "";
const PHONE_NUMBER_ID = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID") ?? "";
const CRON_SECRET = Deno.env.get("CRON_SECRET") ?? "";

async function sendTelegram(chatId: string, text: string) {
  if (!chatId || !TELEGRAM_BOT_TOKEN) return false;
  const url = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: "Markdown" }),
  });
  if (res.ok) return true;
  const fallback = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text }),
  });
  if (!fallback.ok) console.error("Telegram error:", fallback.status, await fallback.text());
  return fallback.ok;
}

async function sendMetaWhatsApp(to: string, body: string) {
  const clean = to.replace(/[^\d]/g, "");
  if (!clean || !WHATSAPP_TOKEN || !PHONE_NUMBER_ID) return false;
  const res = await fetch(`https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: clean, type: "text", text: { body } }),
  });
  if (!res.ok) console.error("WhatsApp API error:", res.status, await res.text());
  return res.ok;
}

Deno.serve(async (req) => {
  if (CRON_SECRET && req.headers.get("authorization") !== `Bearer ${CRON_SECRET}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    return new Response("Missing Supabase service role env", { status: 500 });
  }

  const sb = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const today = new Date().toISOString().slice(0, 10);
  const in3Days = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
  const isMonday = new Date().getUTCDay() === 1;

  const { data: users, error } = await sb
    .from("user_preferences")
    .select("user_id, base_currency, whatsapp_phone, telegram_chat_id, telegram_enabled, whatsapp_task_reminders, whatsapp_renewal_alerts, whatsapp_weekly_digest, email_notifications_enabled, notification_email, email_task_reminders, email_renewal_alerts, email_weekly_digest");

  if (error) return new Response(error.message, { status: 500 });

  let sentWhatsApp = 0;
  let sentTelegram = 0;
  let sentEmail = 0;

  for (const pref of users ?? []) {
    const hasWhatsApp = !!(pref.whatsapp_phone && WHATSAPP_TOKEN && PHONE_NUMBER_ID);
    const hasTelegram = !!(pref.telegram_enabled && pref.telegram_chat_id && TELEGRAM_BOT_TOKEN);
    const hasEmail = !!(pref.email_notifications_enabled && pref.notification_email);
    if (!hasWhatsApp && !hasTelegram && !hasEmail) continue;

    const lines: string[] = [];

    if (pref.whatsapp_task_reminders) {
      const { data: tasks } = await sb
        .from("tasks")
        .select("title, due_date")
        .eq("user_id", pref.user_id)
        .eq("is_done", false)
        .lte("due_date", today)
        .limit(5);
      if (tasks?.length) {
        lines.push(`*Tasks due / overdue (${tasks.length}):*`);
        tasks.forEach((t) => lines.push(`• ${t.title}${t.due_date ? ` (${t.due_date})` : ""}`));
      }
    }

    if (pref.whatsapp_renewal_alerts) {
      const { data: subs } = await sb
        .from("subscriptions")
        .select("name, amount, currency, next_billing_date")
        .eq("user_id", pref.user_id)
        .eq("status", "active")
        .lte("next_billing_date", in3Days)
        .limit(5);
      if (subs?.length) {
        if (lines.length) lines.push("");
        lines.push(`*Upcoming renewals:*`);
        subs.forEach((s) => lines.push(`• ${s.name}: ${s.amount} ${s.currency} on ${s.next_billing_date}`));
      }
    }

    if (isMonday && pref.whatsapp_weekly_digest) {
      const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString().slice(0, 10);
      const { data: inc } = await sb
        .from("income_transactions")
        .select("amount, currency")
        .eq("user_id", pref.user_id)
        .gte("payment_date", weekAgo);
      const total = (inc ?? [])
        .filter((i) => i.currency === pref.base_currency)
        .reduce((s, i) => s + Number(i.amount), 0);
      if (lines.length) lines.push("");
      lines.push(`*Weekly Revenue:* ${total.toFixed(2)} ${pref.base_currency}`);
    }

    if (lines.length) {
      const message = `*OrdinaDeck Reminder*\n\n${lines.join("\n")}`;

      if (pref.whatsapp_phone && WHATSAPP_TOKEN && PHONE_NUMBER_ID) {
        if (await sendMetaWhatsApp(pref.whatsapp_phone, message)) sentWhatsApp++;
      }

      if (hasTelegram) {
        if (await sendTelegram(pref.telegram_chat_id, message)) sentTelegram++;
      }
    }

    if (hasEmail) {
      const emailLines: string[] = [];
      if (pref.email_task_reminders) {
        const { data: tasks } = await sb.from("tasks").select("title, due_date").eq("user_id", pref.user_id).eq("is_done", false).lte("due_date", today).limit(5);
        if (tasks?.length) {
          emailLines.push(`Tasks due / overdue (${tasks.length}):`);
          tasks.forEach((t) => emailLines.push(`• ${t.title}${t.due_date ? ` (${t.due_date})` : ""}`));
        }
      }
      if (pref.email_renewal_alerts) {
        const { data: subs } = await sb.from("subscriptions").select("name, amount, currency, next_billing_date").eq("user_id", pref.user_id).eq("status", "active").lte("next_billing_date", in3Days).limit(5);
        if (subs?.length) {
          if (emailLines.length) emailLines.push("");
          emailLines.push(`Upcoming renewals (${subs.length}):`);
          subs.forEach((s) => emailLines.push(`• ${s.name}: ${s.amount} ${s.currency} on ${s.next_billing_date}`));
        }
      }
      if (isMonday && pref.email_weekly_digest) {
        const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString().slice(0, 10);
        const { data: inc } = await sb.from("income_transactions").select("amount, currency").eq("user_id", pref.user_id).gte("payment_date", weekAgo);
        const total = (inc ?? []).filter((i) => i.currency === pref.base_currency).reduce((s, i) => s + Number(i.amount), 0);
        if (emailLines.length) emailLines.push("");
        emailLines.push(`Weekly Revenue: ${total.toFixed(2)} ${pref.base_currency}`);
      }
      if (emailLines.length) {
        const res = await sendResendEmail({
          to: String(pref.notification_email).trim(),
          subject: `OrdinaDeck Reminder (${today})`,
          text: emailLines.join("\n"),
        });
        if (res.ok) sentEmail++;
      }
    }
  }

  return new Response(JSON.stringify({ ok: true, sentWhatsApp, sentTelegram, sentEmail }), {
    headers: { "Content-Type": "application/json" },
  });
});
