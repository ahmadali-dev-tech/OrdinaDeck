// Two-way Telegram Bot Webhook for OrdinaDeck
// Deploy: supabase functions deploy telegram-webhook --no-verify-jwt
// Secrets: supabase secrets set TELEGRAM_BOT_TOKEN=... GEMINI_API_KEY=...
// Set webhook once:
//   https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook?url=https://<ref>.supabase.co/functions/v1/telegram-webhook

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SERVICE_ROLE_KEY") ?? "";
const BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const GEMINI_MODEL = Deno.env.get("GEMINI_MODEL") ?? "gemini-2.5-flash-lite";

async function sendTelegram(chatId: string | number, text: string) {
  if (!BOT_TOKEN) {
    console.error("Missing TELEGRAM_BOT_TOKEN secret");
    return;
  }
  const url = `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: "Markdown" }),
  });
  if (!res.ok) {
    const errText = await res.text();
    console.warn("Telegram Markdown send failed, retrying plain text:", res.status, errText);
    const plain = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
    if (!plain.ok) {
      console.error("Telegram plain send failed:", plain.status, await plain.text());
    }
  }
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
                text: `You are OrdinaDeck's concise Telegram assistant for a freelancer (base currency: ${currency}). Reply briefly in plain text.\n\nUser message: ${prompt}`,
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
  if (req.method !== "POST") return new Response("OK", { status: 200 });

  const update = await req.json().catch(() => null);
  const msg = update?.message;
  const chatId = msg?.chat?.id;
  const text = (msg?.text as string | undefined)?.trim();

  if (!chatId || !text) return new Response("OK", { status: 200 });

  if (text === "/start" || text.toLowerCase() === "id") {
    await sendTelegram(
      chatId,
      `Welcome to *OrdinaDeck*!\n\nYour Telegram Chat ID is:\n\`${chatId}\`\n\nPaste this ID in *OrdinaDeck → Settings → Notifications → Telegram Chat ID* to link your account.\n\nCommands:\n• \`/summary\` — Active orders & open tasks\n• \`/add <task>\` — Create a new task\n• Or ask any question!`
    );
    return new Response("OK", { status: 200 });
  }

  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    await sendTelegram(chatId, "Server config error: missing SUPABASE_URL or SERVICE_ROLE_KEY.");
    return new Response("OK", { status: 200 });
  }

  const sb = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: match, error: matchErr } = await sb
    .from("user_preferences")
    .select("user_id, base_currency")
    .eq("telegram_chat_id", String(chatId))
    .limit(1)
    .maybeSingle();

  if (matchErr) {
    console.error("user_preferences lookup error:", matchErr);
    await sendTelegram(chatId, `Database lookup error: ${matchErr.message}`);
    return new Response("OK", { status: 200 });
  }

  if (!match) {
    await sendTelegram(
      chatId,
      `This chat (\`${chatId}\`) is not linked to an OrdinaDeck account yet.\nPaste \`${chatId}\` into *OrdinaDeck → Settings → Notifications → Telegram Chat ID*.`
    );
    return new Response("OK", { status: 200 });
  }

  const lower = text.toLowerCase();
  if (lower === "/summary" || lower === "summary" || lower === "status" || lower === "/tasks" || lower === "tasks") {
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
    await sendTelegram(chatId, reply);
  } else if (lower.startsWith("/add ") || lower.startsWith("task:") || lower.startsWith("remind:")) {
    const title = text.replace(/^(\/add\s+|task:|remind:)/i, "").trim();
    if (title) {
      await sb.from("tasks").insert({
        user_id: match.user_id,
        title,
        kind: "work",
        priority: "medium",
        category: "General",
        event_type: "General",
      });
      await sendTelegram(chatId, `Added task to OrdinaDeck: *${title}*`);
    }
  } else {
    const answer = await askGemini(text, match.base_currency || "USD");
    await sendTelegram(chatId, answer);
  }

  return new Response("OK", { status: 200 });
});
