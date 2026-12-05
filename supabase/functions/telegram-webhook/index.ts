// Two-way Telegram Bot Webhook for OrdinaDeck
// Deploy: supabase functions deploy telegram-webhook --no-verify-jwt
// Secrets: supabase secrets set TELEGRAM_BOT_TOKEN=... GEMINI_API_KEY=... SERVICE_ROLE_KEY=...

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SERVICE_ROLE_KEY") ?? "";
const BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
const GEMINI_API_KEY = (Deno.env.get("GEMINI_API_KEY") ?? "").trim();
const GEMINI_MODEL = (Deno.env.get("GEMINI_MODEL") ?? "").trim();

async function sendTelegram(chatId: string | number, text: string) {
  if (!BOT_TOKEN) return;
  const url = `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: "Markdown" }),
  });
  if (!res.ok) {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
  }
}

async function callGemini(prompt: string, currency: string, today: string): Promise<{
  reply?: string;
  actions?: {
    type: "income" | "expense" | "task" | "order" | "note";
    title?: string;
    source?: string;
    client?: string;
    category?: string;
    marketplace?: string;
    amount?: number;
    currency?: string;
    date?: string;
    dueDate?: string;
    notes?: string;
  }[];
}> {
  if (!GEMINI_API_KEY) return { reply: "GEMINI_API_KEY is missing in Supabase Secrets." };

  const models = [
    GEMINI_MODEL,
    "gemini-2.5-flash",
    "gemini-2.0-flash",
    "gemini-2.5-flash-lite",
    "gemini-3.5-flash-lite",
    "gemini-1.5-flash",
  ].filter(Boolean);

  const sys = `You are OrdinaDeck's Telegram assistant for a freelancer. Today is ${today}. Base currency is ${currency}.
If the user describes income received, an expense/renewal paid, a new order, a task/reminder, or a note, extract them into "actions" as JSON.
Return ONLY valid JSON matching:
{
  "reply": "Short helpful message or answer if no actions",
  "actions": [
    { "type": "income"|"expense"|"task"|"order"|"note", "title": "...", "source": "...", "client": "...", "category": "...", "marketplace": "Direct|Upwork|Fiverr|...", "amount": 100, "currency": "${currency}", "date": "YYYY-MM-DD", "dueDate": "YYYY-MM-DD", "notes": "..." }
  ]
}`;

  let lastError = "No response from Gemini";
  for (const model of models) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: sys }] },
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", maxOutputTokens: 1000 },
        }),
      }
    );
    if (!res.ok) {
      const errJson = await res.json().catch(() => null);
      const errMsg = errJson?.error?.message || (await res.text().catch(() => ""));
      lastError = `${model} (${res.status}): ${String(errMsg).slice(0, 180)}`;
      console.warn("Gemini error:", lastError);
      continue;
    }
    const json = await res.json().catch(() => null);
    const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) continue;
    try {
      return JSON.parse(raw);
    } catch {
      return { reply: raw };
    }
  }
  return { reply: `Gemini error: ${lastError}` };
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
      `Welcome to *OrdinaDeck*!\n\nYour Telegram Chat ID is:\n\`${chatId}\`\n\nPaste this ID in *OrdinaDeck → Settings → Notifications → Telegram Bot Chat ID*.\n\nCommands:\n• \`/summary\` — Active orders & open tasks\n• \`/add <task>\` — Create a new task\n• Or send natural language (e.g. "Received $500 from Upwork, remind me to submit tomorrow")`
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
    await sendTelegram(chatId, `Database lookup error: ${matchErr.message}`);
    return new Response("OK", { status: 200 });
  }

  if (!match) {
    await sendTelegram(
      chatId,
      `This chat (\`${chatId}\`) is not linked to an OrdinaDeck account yet.\nPaste \`${chatId}\` into *OrdinaDeck → Settings → Notifications → Telegram Bot Chat ID*.`
    );
    return new Response("OK", { status: 200 });
  }

  const today = new Date().toISOString().slice(0, 10);
  const lower = text.toLowerCase();

  if (lower === "/summary" || lower === "summary" || lower === "status" || lower === "/tasks" || lower === "tasks") {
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
    const cur = match.base_currency || "USD";
    const parsed = await callGemini(text, cur, today);
    const saved: string[] = [];

    for (const act of parsed.actions ?? []) {
      const c = (act.currency || cur).toUpperCase().slice(0, 3);
      const amt = Number(act.amount);
      if (act.type === "income" && amt > 0) {
        const { error } = await sb.from("income_transactions").insert({
          user_id: match.user_id,
          amount: amt,
          currency: c,
          source: act.source || act.client || act.title || "Client",
          category: act.category || "Freelance",
          marketplace: act.marketplace || "Direct",
          payment_date: act.date || today,
          notes: act.notes || "",
        });
        if (!error) saved.push(`✓ Income: ${amt} ${c} (${act.source || act.title || "Client"})`);
      } else if (act.type === "expense" && amt > 0) {
        const { error } = await sb.from("expense_transactions").insert({
          user_id: match.user_id,
          amount: amt,
          currency: c,
          category: act.category || "Software",
          payment_method: "Card",
          expense_date: act.date || today,
          notes: act.notes || act.title || "",
          recurring: false,
        });
        if (!error) saved.push(`✓ Expense: ${amt} ${c} (${act.title || act.category || "Expense"})`);
      } else if (act.type === "order" && amt > 0) {
        const { error } = await sb.from("orders").insert({
          user_id: match.user_id,
          title: act.title || "New Order",
          client_name: act.client || act.source || "",
          marketplace: act.marketplace || "Direct",
          gross_amount: amt,
          currency: c,
          fee_pct: 0,
          fee_amount: 0,
          net_amount: amt,
          order_date: act.date || today,
          due_date: act.dueDate || null,
          delivery_status: "active",
          payment_status: "unpaid",
          notes: act.notes || "",
        });
        if (!error) saved.push(`✓ Order: ${act.title || "New Order"} (${amt} ${c})`);
      } else if (act.type === "task" && (act.title || act.notes)) {
        const title = act.title || act.notes || "Task";
        const { error } = await sb.from("tasks").insert({
          user_id: match.user_id,
          title,
          kind: "work",
          priority: "medium",
          category: act.category || "General",
          event_type: act.category || "General",
          due_date: act.dueDate || act.date || null,
        });
        if (!error) saved.push(`✓ Task: ${title}${act.dueDate || act.date ? ` (due ${act.dueDate || act.date})` : ""}`);
      } else if (act.type === "note" && (act.notes || act.title)) {
        const { error } = await sb.from("notes").insert({
          user_id: match.user_id,
          title: act.title || "Telegram Note",
          body: act.notes || act.title || "",
          category: act.category || "General",
        });
        if (!error) saved.push(`✓ Note: ${act.title || "Saved"}`);
      }
    }

    if (saved.length > 0) {
      await sendTelegram(chatId, `*Saved to OrdinaDeck:*\n${saved.join("\n")}`);
    } else {
      await sendTelegram(chatId, parsed.reply || "Done.");
    }
  }

  return new Response("OK", { status: 200 });
});
