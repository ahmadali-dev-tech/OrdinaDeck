// Meta WhatsApp Cloud API Webhook for two-way OrdinaDeck commands
// Deploy: supabase functions deploy whatsapp-webhook --no-verify-jwt
// Secrets:
//   supabase secrets set WHATSAPP_VERIFY_TOKEN=... WHATSAPP_TOKEN=... WHATSAPP_PHONE_NUMBER_ID=... GEMINI_API_KEY=...

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const VERIFY_TOKEN = Deno.env.get("WHATSAPP_VERIFY_TOKEN") ?? "";
const WHATSAPP_TOKEN = Deno.env.get("WHATSAPP_TOKEN") ?? "";
const PHONE_NUMBER_ID = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID") ?? "";
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const GEMINI_MODEL = Deno.env.get("GEMINI_MODEL") ?? "gemini-2.5-flash-lite";

async function replyWhatsApp(to: string, body: string) {
  if (!WHATSAPP_TOKEN || !PHONE_NUMBER_ID) return;
  await fetch(`https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${WHATSAPP_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body },
    }),
  });
}

async function askGemini(prompt: string, currency: string): Promise<string> {
  if (!GEMINI_API_KEY) return "AI key is not configured on the server.";
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `You are OrdinaDeck's concise WhatsApp assistant for a freelancer (base currency: ${currency}). Reply briefly in plain text.\n\nUser message: ${prompt}`,
              },
            ],
          },
        ],
      }),
    }
  );
  if (!res.ok) return "Sorry, I couldn't process that right now.";
  const json = await res.json();
  return json?.candidates?.[0]?.content?.parts?.[0]?.text ?? "Done.";
}

Deno.serve(async (req) => {
  const url = new URL(req.url);

  // Meta Webhook verification
  if (req.method === "GET") {
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge");
    if (mode === "subscribe" && token && token === VERIFY_TOKEN) {
      return new Response(challenge ?? "", { status: 200 });
    }
    return new Response("Forbidden", { status: 403 });
  }

  if (req.method !== "POST") return new Response("Method Not Allowed", { status: 405 });

  const payload = await req.json().catch(() => null);
  const msg = payload?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
  const from = msg?.from as string | undefined;
  const text = msg?.text?.body as string | undefined;

  if (!from || !text) return new Response("OK", { status: 200 });

  const sb = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const cleanFrom = from.replace(/[^\d]/g, "");
  const { data: prefs } = await sb
    .from("user_preferences")
    .select("user_id, base_currency, whatsapp_phone")
    .neq("whatsapp_phone", "");

  const match = (prefs ?? []).find((p) => p.whatsapp_phone.replace(/[^\d]/g, "") === cleanFrom);
  if (!match) {
    await replyWhatsApp(from, "This WhatsApp number is not linked to an OrdinaDeck account. Add your number in OrdinaDeck → Settings → Notifications.");
    return new Response("OK", { status: 200 });
  }

  // Quick built-in commands + Gemini fallback
  const lower = text.trim().toLowerCase();
  if (lower === "summary" || lower === "status" || lower === "tasks") {
    const today = new Date().toISOString().slice(0, 10);
    const [{ data: tasks }, { data: orders }] = await Promise.all([
      sb.from("tasks").select("title, due_date").eq("user_id", match.user_id).eq("is_done", false).limit(5),
      sb.from("orders").select("title, net_amount, currency").eq("user_id", match.user_id).eq("delivery_status", "active").limit(5),
    ]);
    const reply = [
      `*OrdinaDeck Status (${today})*`,
      `Active orders: ${orders?.length ?? 0}`,
      ...(orders ?? []).map((o) => `• ${o.title} (${o.net_amount} ${o.currency})`),
      ``,
      `Open tasks: ${tasks?.length ?? 0}`,
      ...(tasks ?? []).map((t) => `• ${t.title}${t.due_date ? ` (${t.due_date})` : ""}`),
    ].join("\n");
    await replyWhatsApp(from, reply);
  } else if (lower.startsWith("task:") || lower.startsWith("remind:")) {
    const title = text.replace(/^(task|remind):/i, "").trim();
    if (title) {
      await sb.from("tasks").insert({ user_id: match.user_id, title, kind: "work", priority: "medium", category: "General", event_type: "General" });
      await replyWhatsApp(from, `Added task to OrdinaDeck: *${title}*`);
    }
  } else {
    const answer = await askGemini(text, match.base_currency || "USD");
    await replyWhatsApp(from, answer);
  }

  return new Response("OK", { status: 200 });
});
