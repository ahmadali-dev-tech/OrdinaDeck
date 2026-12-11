// Two-way Telegram Bot Webhook for OrdinaDeck
// Deploy: supabase functions deploy telegram-webhook --no-verify-jwt
// Secrets: supabase secrets set TELEGRAM_BOT_TOKEN=... GEMINI_API_KEY=... SERVICE_ROLE_KEY=...

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sendResendEmail } from "../_shared/resend.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY =
  Deno.env.get("SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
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

async function upsertClient(
  sb: ReturnType<typeof createClient>,
  userId: string,
  input: { name: string; company?: string; email?: string; phone?: string; notes?: string }
): Promise<{ ok: boolean; error?: string; updated?: boolean; name: string }> {
  const name = input.name.trim().slice(0, 200);
  if (!name) return { ok: false, error: "Client name is required.", name: "" };
  const clientKey = name.toLowerCase();
  const company = (input.company || "").trim().slice(0, 200);
  const email = (input.email || "").trim().slice(0, 200);
  const phone = (input.phone || "").trim().slice(0, 30);
  const notes = (input.notes || "").trim().slice(0, 2000);

  const { data: existingProfile } = await sb
    .from("client_profiles")
    .select("client_key, company, email, phone, notes")
    .eq("user_id", userId)
    .eq("client_key", clientKey)
    .maybeSingle();

  const { error: profErr } = await sb.from("client_profiles").upsert(
    {
      user_id: userId,
      client_key: clientKey,
      company: company || existingProfile?.company || "",
      email: email || existingProfile?.email || "",
      phone: phone || existingProfile?.phone || "",
      notes: notes || existingProfile?.notes || "",
    },
    { onConflict: "user_id,client_key" }
  );
  if (profErr) return { ok: false, error: profErr.message, name };

  const { data: existingClient } = await sb
    .from("clients")
    .select("id")
    .eq("user_id", userId)
    .ilike("name", name)
    .maybeSingle();

  if (!existingClient) {
    await sb.from("clients").insert({ user_id: userId, name });
  }

  return { ok: true, updated: Boolean(existingProfile), name };
}

interface WorkspaceSnapshot {
  income: Record<string, unknown>[];
  expenses: Record<string, unknown>[];
  orders: Record<string, unknown>[];
  tasks: Record<string, unknown>[];
  subscriptions: Record<string, unknown>[];
  clients: Record<string, unknown>[];
}

async function callGemini(
  prompt: string,
  currency: string,
  today: string,
  snapshot: WorkspaceSnapshot
): Promise<{
  reply?: string;
  actions?: {
    type: "income" | "expense" | "task" | "order" | "note" | "client" | "email";
    to?: string;
    subject?: string;
    body?: string;
    name?: string;
    company?: string;
    email?: string;
    phone?: string;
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
    "gemini-3.5-flash-lite",
    "gemini-2.5-flash",
    "gemini-2.0-flash",
    "gemini-2.5-flash-lite",
    "gemini-1.5-flash",
  ].filter(Boolean);

  const sys = `You are OrdinaDeck's Telegram assistant for a freelancer. Today is ${today}. Base currency is ${currency}.

You have live read access to the user's OrdinaDeck database snapshot below:
${JSON.stringify(snapshot)}

Rules:
1. If the user asks a question about their income, sources/resources, expenses, orders, tasks, clients, or subscriptions, answer accurately using ONLY the database snapshot above (include exact amounts, currencies, sources/marketplaces, and dates). Never say you don't have access to their database. If there are genuinely 0 matching records in the snapshot, say so clearly.
<<<<<<< HEAD
2. If the user describes NEW income received, an expense/renewal paid, a new order, a task/reminder, a note, a new/updated client, or wants to send an email (type "email" with to/client, subject, body), extract them into "actions" as JSON (and keep "reply" short).
=======
<<<<<<< HEAD
2. If the user describes NEW income received, an expense/renewal paid, a new order, a task/reminder, a note, a new/updated client, or wants to send an email (type "email" with to/client, subject, body), extract them into "actions" as JSON (and keep "reply" short).
=======
2. If the user describes NEW income received, an expense/renewal paid, a new order, a task/reminder, a note, or a new/updated client (name, company, email, phone, notes) to log, extract them into "actions" as JSON (and keep "reply" short).
>>>>>>> c45ba91708c436fd37ab6279bdfe07f464e7a4a4
>>>>>>> 642829c9d35e8e4c23483afab62b62a518bf24c7
3. Return ONLY valid JSON matching:
{
  "reply": "Helpful answer using the snapshot, or confirmation if no actions",
  "actions": [
<<<<<<< HEAD
    { "type": "income"|"expense"|"task"|"order"|"note"|"client"|"email", "to": "...", "subject": "...", "body": "...", "title": "...", "name": "...", "company": "...", "email": "...", "phone": "...", "source": "...", "client": "...", "category": "...", "marketplace": "Direct|Upwork|Fiverr|...", "amount": 100, "currency": "${currency}", "date": "YYYY-MM-DD", "dueDate": "YYYY-MM-DD", "notes": "..." }
=======
<<<<<<< HEAD
    { "type": "income"|"expense"|"task"|"order"|"note"|"client"|"email", "to": "...", "subject": "...", "body": "...", "title": "...", "name": "...", "company": "...", "email": "...", "phone": "...", "source": "...", "client": "...", "category": "...", "marketplace": "Direct|Upwork|Fiverr|...", "amount": 100, "currency": "${currency}", "date": "YYYY-MM-DD", "dueDate": "YYYY-MM-DD", "notes": "..." }
=======
    { "type": "income"|"expense"|"task"|"order"|"note"|"client", "title": "...", "name": "...", "company": "...", "email": "...", "phone": "...", "source": "...", "client": "...", "category": "...", "marketplace": "Direct|Upwork|Fiverr|...", "amount": 100, "currency": "${currency}", "date": "YYYY-MM-DD", "dueDate": "YYYY-MM-DD", "notes": "..." }
>>>>>>> c45ba91708c436fd37ab6279bdfe07f464e7a4a4
>>>>>>> 642829c9d35e8e4c23483afab62b62a518bf24c7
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
          generationConfig: { responseMimeType: "application/json", maxOutputTokens: 1200 },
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
      `Welcome to *OrdinaDeck*!\n\nYour Telegram Chat ID is:\n\`${chatId}\`\n\nPaste this ID in *OrdinaDeck → Settings → Notifications → Telegram Bot Chat ID*.\n\nCommands:\n• \`/summary\` — Active orders & open tasks\n• \`/add <task>\` — Create a new task\n• \`/addclient <name>\` — Add a new client\n• Ask questions (e.g. "What income did I receive this month?") or log items in natural language!`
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
  } else if (lower.startsWith("/addclient ") || lower.startsWith("client:")) {
    const clientName = text.replace(/^(\/addclient\s+|client:)/i, "").trim();
    if (clientName) {
      const res = await upsertClient(sb, match.user_id, { name: clientName });
      if (res.ok) {
        await sendTelegram(chatId, `${res.updated ? "Updated" : "Added"} client in OrdinaDeck: *${res.name}*`);
      } else {
        await sendTelegram(chatId, `Client error: ${res.error}`);
      }
    }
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
    const [incRes, expRes, ordRes, tskRes, subRes, cliRes] = await Promise.all([
      sb.from("income_transactions").select("amount, currency, source, category, marketplace, payment_date, notes").eq("user_id", match.user_id).order("payment_date", { ascending: false }).limit(50),
      sb.from("expense_transactions").select("amount, currency, category, payment_method, expense_date, notes").eq("user_id", match.user_id).order("expense_date", { ascending: false }).limit(50),
      sb.from("orders").select("title, client_name, marketplace, gross_amount, net_amount, currency, order_date, due_date, delivery_status, payment_status").eq("user_id", match.user_id).order("order_date", { ascending: false }).limit(30),
      sb.from("tasks").select("title, priority, due_date, is_done").eq("user_id", match.user_id).eq("is_done", false).limit(30),
      sb.from("subscriptions").select("name, amount, currency, billing_cycle, next_billing_date, status").eq("user_id", match.user_id).eq("status", "active").limit(30),
      sb.from("client_profiles").select("client_key, company, email, phone, notes").eq("user_id", match.user_id).limit(50),
    ]);

    const snapshot: WorkspaceSnapshot = {
      income: incRes.data ?? [],
      expenses: expRes.data ?? [],
      orders: ordRes.data ?? [],
      tasks: tskRes.data ?? [],
      subscriptions: subRes.data ?? [],
      clients: cliRes.data ?? [],
    };

    const parsed = await callGemini(text, cur, today, snapshot);
    const saved: string[] = [];
    const errors: string[] = [];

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
        else errors.push(`Income error: ${error.message}`);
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
        else errors.push(`Expense error: ${error.message}`);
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
        else errors.push(`Order error: ${error.message}`);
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
        else errors.push(`Task error: ${error.message}`);
      } else if (act.type === "note" && (act.notes || act.title)) {
        const { error } = await sb.from("notes").insert({
          user_id: match.user_id,
          title: act.title || "Telegram Note",
          body: act.notes || act.title || "",
          category: act.category || "General",
        });
        if (!error) saved.push(`✓ Note: ${act.title || "Saved"}`);
        else errors.push(`Note error: ${error.message}`);
      } else if (act.type === "email" && (act.subject || act.body || act.notes)) {
        let to = String(act.to || act.email || "").trim();
        const clientLookup = String(act.client || act.name || "").trim();
        if (!to && clientLookup) {
          const { data: cp } = await sb
            .from("client_profiles")
            .select("email")
            .eq("user_id", match.user_id)
            .ilike("client_key", `%${clientLookup.toLowerCase()}%`)
            .limit(1)
            .maybeSingle();
          if (cp?.email) to = String(cp.email).trim();
        }
        const subject = String(act.subject || act.title || "Message from OrdinaDeck").trim();
        const body = String(act.body || act.notes || "").trim();
        if (!to) {
          errors.push(`Email error: no email address found${clientLookup ? ` for ${clientLookup}` : ""}.`);
        } else if (!body) {
          errors.push("Email error: message body is required.");
        } else {
          const res = await sendResendEmail({ to, subject, text: body });
          if (res.ok) saved.push(`✓ Email sent to ${to} (${subject})`);
          else errors.push(`Email error: ${res.error}`);
        }
      }
      } else if (act.type === "client" && (act.name || act.client || act.title)) {
        const clientName = String(act.name || act.client || act.title || "").trim();
        const res = await upsertClient(sb, match.user_id, {
          name: clientName,
          company: act.company,
          email: act.email,
          phone: act.phone,
          notes: act.notes,
        });
        if (res.ok) saved.push(`✓ Client: ${res.name}${act.company ? ` (${act.company})` : ""}`);
        else errors.push(`Client error: ${res.error}`);
      }
    }

    if (saved.length > 0) {
      await sendTelegram(chatId, `*Saved to OrdinaDeck:*\n${saved.join("\n")}`);
    } else if (errors.length > 0) {
      await sendTelegram(chatId, errors.join("\n"));
    } else {
      await sendTelegram(chatId, parsed.reply || "Done.");
    }
  }

  return new Response("OK", { status: 200 });
});
