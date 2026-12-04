// Scheduled Supabase Edge Function: sends automated WhatsApp reminders & weekly digest
// Deploy: supabase functions deploy whatsapp-reminders
// Secrets:
//   supabase secrets set WHATSAPP_TOKEN=... WHATSAPP_PHONE_NUMBER_ID=... CRON_SECRET=...
// Trigger via Supabase Cron (pg_cron + pg_net) daily with header: Authorization: Bearer <CRON_SECRET>

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const WHATSAPP_TOKEN = Deno.env.get("WHATSAPP_TOKEN") ?? "";
const PHONE_NUMBER_ID = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID") ?? "";
const CRON_SECRET = Deno.env.get("CRON_SECRET") ?? "";

async function sendWhatsAppText(to: string, body: string) {
  const clean = to.replace(/[^\d]/g, "");
  if (!clean || !WHATSAPP_TOKEN || !PHONE_NUMBER_ID) return;
  const res = await fetch(`https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${WHATSAPP_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: clean,
      type: "text",
      text: { body },
    }),
  });
  if (!res.ok) {
    console.error("WhatsApp API error:", res.status, await res.text());
  }
}

Deno.serve(async (req) => {
  if (CRON_SECRET && req.headers.get("authorization") !== `Bearer ${CRON_SECRET}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    return new Response("Missing Supabase service role env", { status: 500 });
  }

  const sb = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const today = new Date().toISOString().slice(0, 10);
  const in3Days = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
  const isMonday = new Date().getUTCDay() === 1;

  const { data: users, error } = await sb
    .from("user_preferences")
    .select("user_id, base_currency, whatsapp_phone, whatsapp_task_reminders, whatsapp_renewal_alerts, whatsapp_weekly_digest")
    .neq("whatsapp_phone", "");

  if (error) return new Response(error.message, { status: 500 });

  let sent = 0;
  for (const pref of users ?? []) {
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
      await sendWhatsAppText(pref.whatsapp_phone, `*OrdinaDeck Reminder*\n\n${lines.join("\n")}`);
      sent++;
    }
  }

  return new Response(JSON.stringify({ ok: true, sent }), {
    headers: { "Content-Type": "application/json" },
  });
});
