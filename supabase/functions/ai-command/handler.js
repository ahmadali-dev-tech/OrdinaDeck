// Server-side AI command parser. Runs as a Supabase Edge Function (Deno) and in the local Node dev server.
// The Gemini API key is read from the server environment and never reaches the browser.
const env = (k) => (globalThis.Deno ? globalThis.Deno.env.get(k) : undefined) ?? (typeof process !== "undefined" ? process.env[k] : undefined);

const TYPES = ["order", "income", "expense", "subscription", "task", "note", "client", "email", "order_update"];
const METRICS = ["earnings", "expenses", "profit", "outstanding", "subscriptions_monthly", "active_orders", "completed_orders", "overdue_orders", "open_tasks", "overdue_tasks"];
const PERIODS = ["today", "week", "month", "quarter", "year", "all"];
const STR = ["title", "client", "marketplace", "description", "category", "source", "method", "name", "company", "email", "phone", "to", "subject", "body", "notes", "matchText"];
const DATE = ["date", "dueDate", "nextBilling", "due"];
const NUM = ["amount", "matchAmount", "feePct"];
const ENUMS = { cycle: ["weekly", "monthly", "quarterly", "yearly"], priority: ["low", "medium", "high"], kind: ["personal", "work"], delivery: ["pending", "active", "completed", "cancelled"], payment: ["unpaid", "partial", "paid"] };

const fieldProps = {
  title: { type: "string", description: "Order/task/note title" }, client: { type: "string" }, marketplace: { type: "string", description: "Fiverr, Upwork, Freelancer.com, PeoplePerHour, Direct…" },
  description: { type: "string" }, category: { type: "string" }, source: { type: "string", description: "Income source / payer" }, method: { type: "string", description: "Expense payment method" },
  name: { type: "string", description: "Subscription service name or client name" }, company: { type: "string", description: "Client company name" }, email: { type: "string", description: "Client email address" }, phone: { type: "string", description: "Client phone or WhatsApp number" }, to: { type: "string", description: "Recipient email address" }, subject: { type: "string", description: "Email subject line" }, body: { type: "string", description: "Note text" }, notes: { type: "string" },
  amount: { type: "number", description: "Gross amount for orders; paid/received amount otherwise. Never compute fees." }, currency: { type: "string", description: "ISO 4217 code, only if stated or clearly implied by a symbol/word" },
  date: { type: "string", description: "YYYY-MM-DD (income/expense date)" }, dueDate: { type: "string", description: "YYYY-MM-DD (order due date)" }, nextBilling: { type: "string", description: "YYYY-MM-DD" }, due: { type: "string", description: "YYYY-MM-DD (task due date)" },
  reminder: { type: "string", description: "YYYY-MM-DDTHH:mm local time, only if a time of day is stated" }, feePct: { type: "number", description: "Only if the user states a custom fee percentage" },
  cycle: { type: "string", enum: ENUMS.cycle }, priority: { type: "string", enum: ENUMS.priority }, kind: { type: "string", enum: ENUMS.kind, description: "personal or work task" },
  delivery: { type: "string", enum: ENUMS.delivery }, payment: { type: "string", enum: ENUMS.payment }, renewed: { type: "boolean", description: "Subscription was just renewed/paid" },
  matchText: { type: "string", description: "order_update: words identifying the existing order (client, title, marketplace)" }, matchAmount: { type: "number", description: "order_update: amount of the existing order, if mentioned" },
};
const TOOLS = [
  { name: "propose_records", description: "Propose one or more records for the user to review. Call once with every independent action found in the message. Nothing is saved until the user confirms.",
    input_schema: { type: "object", required: ["records"], properties: { records: { type: "array", maxItems: 10, items: { type: "object", required: ["type", "summary", "fields"], properties: {
      type: { type: "string", enum: TYPES }, summary: { type: "string", description: "One short sentence describing the record, in the user's language" },
      fields: { type: "object", properties: fieldProps }, missing: { type: "array", items: { type: "string" }, description: "Important fields the user did not provide" },
      ambiguity: { type: "string", description: "Set when something material is unclear (amount, currency, which order, which date)" } } } } } } },
  { name: "run_query", description: "Answer a question about the user's business numbers. The app computes the real figures from stored data; never state figures yourself.",
    input_schema: { type: "object", required: ["queries"], properties: { queries: { type: "array", maxItems: 6, items: { type: "object", required: ["metric", "period"], properties: { metric: { type: "string", enum: METRICS }, period: { type: "string", enum: PERIODS } } } } } } },
];
function toGeminiSchema(schema) {
  if (Array.isArray(schema)) return schema.map(toGeminiSchema);
  if (!schema || typeof schema !== "object") return schema;
  return Object.fromEntries(Object.entries(schema).map(([key, value]) => [
    key,
    key === "type" && typeof value === "string" ? value.toUpperCase() : toGeminiSchema(value),
  ]));
}
const GEMINI_TOOLS = [{
  functionDeclarations: TOOLS.map(({ name, description, input_schema }) => ({
    name,
    description,
    parameters: toGeminiSchema(input_schema),
  })),
}];

const VOICE = `
Voice input: the message is a speech-recognition transcript. It may contain misheard words, missing punctuation, Urdu script (اردو), Devanagari (हिन्दी), Roman Urdu or Hinglish, often mixed with English. Interpret it charitably but do NOT guess amounts: if a number or currency looks uncertain, set "ambiguity" and ask.`;
const system = (c) => `You are the command parser inside OrdinaDeck, a business workspace for freelancers. Users type or speak short commands in English, Urdu (Arabic script), Roman Urdu, Hinglish, or a mix. Understand them and respond ONLY by calling tools, plus at most a brief plain-text reply.

Context: today is ${c.today} (${c.weekday}), user timezone ${c.timezone}. Base currency ${c.currency}. Known marketplaces: ${c.marketplaces.join(", ") || "none"}.${c.source === "voice" ? VOICE : ""}

Rules:
- One message may hold several independent actions. Create a separate record for each (income, expense, subscription, task, order, note, client, email, order_update).
- Types: order = new client job/order (amount is the GROSS price). income = money received. expense = money spent. subscription = recurring service (set renewed=true if just renewed/paid). task = something to do or a reminder ("remind me to…" => task with due date). note = text to remember. client = add or update a client contact (name, company, email, phone, notes). email = send an email via Resend (to or client, subject, body). order_update = change an EXISTING order (e.g. it was completed or paid, new due date), using matchText/matchAmount to identify it.
- One message may hold several independent actions. Create a separate record for each (income, expense, subscription, task, order, note, client, email, order_update).
- Types: order = new client job/order (amount is the GROSS price). income = money received. expense = money spent. subscription = recurring service (set renewed=true if just renewed/paid). task = something to do or a reminder ("remind me to…" => task with due date). note = text to remember. client = add or update a client contact (name, company, email, phone, notes). email = send an email via Resend (to or client, subject, body). order_update = change an EXISTING order (e.g. it was completed or paid, new due date), using matchText/matchAmount to identify it.
- One message may hold several independent actions. Create a separate record for each (income, expense, subscription, task, order, note, client, order_update).
- Types: order = new client job/order (amount is the GROSS price). income = money received. expense = money spent. subscription = recurring service (set renewed=true if just renewed/paid). task = something to do or a reminder ("remind me to…" => task with due date). note = text to remember. client = add or update a client contact (name, company, email, phone, notes). order_update = change an EXISTING order (e.g. it was completed or paid, new due date), using matchText/matchAmount to identify it.
- A future intention ("kal ... complete karna hai", "I need to deliver…") is a task. A past/completed fact ("order complete ho gaya") is an order_update.
- Resolve relative dates (today, tomorrow/kal, Friday, next week) against today's date; output YYYY-MM-DD. Add a reminder time only when a clock time is stated.
- Currency: $ or "dollar" => USD, € => EUR, £ => GBP, Rs/rupees/PKR => PKR, ₹ => INR, AED/dirham => AED. Only set currency when stated or clearly implied; otherwise omit it.
- Use the exact marketplace names listed when they match (e.g. "Freelancer" => "Freelancer.com"). Never invent clients, amounts, dates or names. If something important is missing or unclear, omit the field, list it in "missing" and/or set "ambiguity", and ask one short clarifying question in your text reply.
- Never calculate platform fees; the app does that.
- Questions about earnings, expenses, profit, outstanding payments, subscriptions, orders or tasks => call run_query (one entry per metric and period). For "how is my business", request earnings, expenses, profit and outstanding for the relevant period. Do not write numbers in your text.
- Follow-ups ("make it 300", "no, it was Upwork") refer to the records proposed earlier in this conversation: propose corrected records again.
- Urdu/Hindi helpers: kal means TOMORROW for a future action (karna hai, karunga, chahiye) and YESTERDAY for a past one (kiya, ho gaya, mila); if the tense is unclear, set ambiguity. parson = day after tomorrow or day before yesterday (same tense rule). aaj = today. agle hafte = next week. Numbers: ek 1, do 2, teen 3, char 4, paanch 5, das 10, bees 20, pachas 50, sau 100, dhai sau 250, dedh sau 150, hazaar 1000, lakh 100000 (also ایک، دو، تین، سو، ہزار). "wala/ka" links a word to its object: "Fiverr ka 200 dollar wala order" = the Fiverr order worth 200 USD.
- Example: "Kal Fiverr ka 200 dollar wala order complete karna hai" is a future intention: a task "Complete Fiverr $200 order" due tomorrow (not an order_update).
- Reply text should be short and in the user's language. If the message is unrelated to managing the business, say what you can do instead.`;

const cors = (origin = "*") => {
  const configured = (env("ALLOWED_ORIGIN") || "").trim();
  let allowOrigin = origin;
  if (configured) {
    const list = configured.split(",").map((s) => s.trim()).filter(Boolean);
    if (list.includes("*")) allowOrigin = "*";
    else if (origin !== "*" && list.includes(origin)) allowOrigin = origin;
    else allowOrigin = list[0] || "*";
  }
  return { "Access-Control-Allow-Origin": allowOrigin, "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info, x-supabase-client-platform", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
};
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...cors() } });

const str = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
export function sanitizeFields(f = {}) {
  const out = {};
  for (const k of STR) { const s = str(f[k], k === "body" ? 10000 : 500); if (s) out[k] = s; }
  for (const k of DATE) if (typeof f[k] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(f[k])) out[k] = f[k];
  for (const k of NUM) { const n = Number(f[k]); if (f[k] !== null && f[k] !== "" && Number.isFinite(n) && n >= 0 && n < 1e9) out[k] = n; }
  if (typeof f.currency === "string" && /^[A-Za-z]{3}$/.test(f.currency)) out.currency = f.currency.toUpperCase();
  if (typeof f.reminder === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(f.reminder)) out.reminder = f.reminder.slice(0, 16);
  for (const [k, allowed] of Object.entries(ENUMS)) if (allowed.includes(f[k])) out[k] = f[k];
  if (typeof f.renewed === "boolean") out.renewed = f.renewed;
  return out;
}
export function sanitizeOutput(blocks) {
  const res = { reply: "", records: [], queries: [] };
  for (const b of Array.isArray(blocks) ? blocks : []) {
    if (b.type === "text") res.reply += (res.reply ? "\n" : "") + str(b.text, 2000);
    else if (b.type === "tool_use" && b.name === "propose_records") {
      for (const r of (Array.isArray(b.input?.records) ? b.input.records : []).slice(0, 10)) {
        if (!TYPES.includes(r?.type)) continue;
        res.records.push({ type: r.type, summary: str(r.summary, 200), fields: sanitizeFields(r.fields),
          missing: (Array.isArray(r.missing) ? r.missing : []).map((m) => str(m, 40)).filter(Boolean).slice(0, 10), ...(str(r.ambiguity, 300) ? { ambiguity: str(r.ambiguity, 300) } : {}) });
      }
    } else if (b.type === "tool_use" && b.name === "run_query") {
      for (const q of (Array.isArray(b.input?.queries) ? b.input.queries : []).slice(0, 6)) if (METRICS.includes(q?.metric) && PERIODS.includes(q?.period)) res.queries.push({ metric: q.metric, period: q.period });
    }
  }
  return res;
}

function geminiContent(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) throw new Error("Gemini response did not contain candidate content.");
  const blocks = [];
  for (const part of parts) {
    if (typeof part?.text === "string" && part.text) blocks.push({ type: "text", text: part.text });
    const call = part?.functionCall;
    if (!call) continue;
    const name = call.name;
    if (!TOOLS.some((tool) => tool.name === name)) continue;
    if (!call.args || typeof call.args !== "object" || Array.isArray(call.args)) throw new Error("Gemini returned malformed function arguments.");
    blocks.push({ type: "tool_use", name, input: call.args });
  }
  return blocks;
}

const OPENAI_TOOLS = TOOLS.map(({ name, description, input_schema }) => ({
  type: "function",
  function: { name, description, parameters: input_schema },
}));

function openAiContent(data) {
  const msg = data?.choices?.[0]?.message;
  if (!msg || typeof msg !== "object") throw new Error("Provider response did not contain a message.");
  const blocks = [];
  if (typeof msg.content === "string" && msg.content.trim()) {
    blocks.push({ type: "text", text: msg.content.trim() });
  }
  const calls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
  for (const call of calls) {
    const name = call?.function?.name;
    if (!TOOLS.some((tool) => tool.name === name)) continue;
    let parsedArgs = {};
    try {
      const rawArgs = call?.function?.arguments;
      parsedArgs = typeof rawArgs === "string" ? JSON.parse(rawArgs || "{}") : (rawArgs || {});
    } catch {
      throw new Error("Provider returned malformed tool call arguments.");
    }
    if (!parsedArgs || typeof parsedArgs !== "object" || Array.isArray(parsedArgs)) {
      throw new Error("Provider returned invalid tool call arguments.");
    }
    blocks.push({ type: "tool_use", name, input: parsedArgs });
  }
  return blocks;
}

// When Supabase is configured the caller must present a valid user session. Local dev without Supabase stays open.
async function authenticate(req) {
  const url = env("SUPABASE_URL"), anon = env("SUPABASE_ANON_KEY");
  if (!url || !anon) return { ok: true, user: "local" };
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return { ok: false };
  const r = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anon, authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  const u = r?.ok ? await r.json().catch(() => null) : null;
  return u?.id ? { ok: true, user: String(u.id) } : { ok: false };
}
// Best-effort per-user limit (in-memory, per server instance).
const hits = new Map();
function limited(user) {
  const max = Number(env("AI_RATE_LIMIT_PER_MIN")) || 20, now = Date.now(), list = (hits.get(user) || []).filter((t) => now - t < 60000);
  if (list.length >= max) { hits.set(user, list); return true; }
  list.push(now); hits.set(user, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < 60000)) hits.delete(k);
  return false;
}


const RECEIPT_CATS = ["Software", "Equipment", "Internet", "Marketing", "Taxes", "Travel", "Office", "Subscriptions", "Other"];
async function handleReceiptScan(body, geminiKey, userAi = null) {
  const img = body?.image;
  if (!img || typeof img.data !== "string" || !/^image\/(jpeg|jpg|png|webp|gif)$/i.test(img.mimeType || "")) {
    return json(400, { error: "Invalid receipt image payload." });
  }
  const baseCurrency = /^[A-Z]{3}$/.test(body?.currency) ? body.currency : "USD";
  const today = /^\d{4}-\d{2}-\d{2}$/.test(body?.today) ? body.today : new Date().toISOString().slice(0, 10);
  const mime = img.mimeType === "image/jpg" ? "image/jpeg" : img.mimeType;
  const prompt = `Extract expense details from this receipt image. Today is ${today}. Default currency if not visible: ${baseCurrency}.
Return ONLY valid JSON with these keys (omit unknown ones):
{"amount": number, "currency": "3-letter ISO code", "category": "one of: ${RECEIPT_CATS.join(", ")}", "date": "YYYY-MM-DD", "method": "Card|Bank transfer|Cash|PayPal|Other", "merchant": "short store/vendor name", "notes": "short summary of items"}`;

  const useOpenAiVision = Boolean(userAi && userAi.provider !== "gemini");
  let upstream;
  try {
    if (useOpenAiVision) {
      upstream = await fetch(`${userAi.baseUrl}/chat/completions`, {
        method: "POST", signal: AbortSignal.timeout(45000),
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${userAi.apiKey}`,
        },
        body: JSON.stringify({
          model: userAi.model,
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: prompt },
                { type: "image_url", image_url: { url: `data:${mime};base64,${img.data}` } },
              ],
            },
          ],
          max_tokens: 400,
        }),
      });
    } else {
      const model = (userAi?.provider === "gemini" && userAi.model) ? userAi.model : (env("GEMINI_MODEL") || "gemini-3.5-flash-lite");
      upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST", signal: AbortSignal.timeout(45000),
        headers: { "content-type": "application/json", "x-goog-api-key": geminiKey },
        body: JSON.stringify({
          contents: [{
            role: "user",
            parts: [
              { text: prompt },
              { inlineData: { mimeType: mime, data: img.data } },
            ],
          }],
          generationConfig: { maxOutputTokens: 400, responseMimeType: "application/json" },
        }),
      });
    }
  } catch {
    return json(504, { error: "Receipt scan timed out. Please try again." });
  }
  if (!upstream.ok) {
    return json(502, {
      error: useOpenAiVision
        ? "Could not scan receipt with your selected provider/model. Make sure it supports vision/image input (e.g. gpt-4o-mini or gemini-3.5-flash-lite)."
        : "Could not scan receipt image.",
    });
  }
  const data = await upstream.json().catch(() => null);
  const txt = useOpenAiVision
    ? (typeof data?.choices?.[0]?.message?.content === "string" ? data.choices[0].message.content : "{}")
    : (data?.candidates?.[0]?.content?.parts?.map((p) => p?.text || "").join("") || "{}");
  let parsed = {};
  try { parsed = JSON.parse(txt.replace(/^```json\s*|```$/g, "").trim()); } catch { parsed = {}; }
  const amt = Number(parsed.amount);
  const receipt = {
    ...(Number.isFinite(amt) && amt > 0 ? { amount: Math.round(amt * 100) / 100 } : {}),
    ...(typeof parsed.currency === "string" && /^[A-Za-z]{3}$/.test(parsed.currency) ? { currency: parsed.currency.toUpperCase() } : {}),
    ...(typeof parsed.category === "string" && parsed.category.trim() ? { category: parsed.category.trim().slice(0, 60) } : {}),
    ...(typeof parsed.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) ? { date: parsed.date } : {}),
    ...(typeof parsed.method === "string" && ["Card", "Bank transfer", "Cash", "PayPal", "Other"].includes(parsed.method) ? { method: parsed.method } : {}),
    ...(typeof parsed.merchant === "string" && parsed.merchant.trim() ? { merchant: parsed.merchant.trim().slice(0, 80) } : {}),
    ...(typeof parsed.notes === "string" && parsed.notes.trim() ? { notes: parsed.notes.trim().slice(0, 300) } : {}),
  };
  return json(200, { receipt });
}

export async function handler(req, opts = {}) {
  const origin = req.headers.get("origin") || "*";
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
  try {
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  const who = await authenticate(req);
  if (!who.ok) return json(401, { error: "Please sign in again to use the AI assistant." });
  if (limited(who.user)) return json(429, { error: "You're sending commands too quickly. Please wait a moment." });

  const userAi = (who.user && who.user !== "local" && typeof opts.loadUserAiConfig === "function")
    ? await opts.loadUserAiConfig(who.user)
    : null;
  const serverGeminiKey = env("GEMINI_API_KEY");
  const activeGeminiKey = (userAi?.provider === "gemini" ? userAi.apiKey : "") || serverGeminiKey;

  let body;
  try { const raw = await req.text(); if (raw.length > 5500000) return json(413, { error: "Request too large" }); body = JSON.parse(raw); if (body?.mode !== "receipt" && raw.length > 60000) return json(413, { error: "Request too large" }); } catch { return json(400, { error: "Invalid JSON" }); }
  if (body?.mode === "receipt") {
    if (!userAi && !activeGeminiKey) {
      return json(400, { error: "Receipt scanning needs an API key. Add one in Settings → AI Provider." });
    }
    return await handleReceiptScan(body, activeGeminiKey, userAi);
  }
  if (!userAi && !serverGeminiKey) {
    return json(400, { error: "No AI API key configured. Add your own key in Settings → AI Provider." });
  }
  const msgs = Array.isArray(body?.messages) ? body.messages.slice(-20) : [];
  const c = body?.context ?? {};
  if (!msgs.length || msgs.some((m) => !["user", "assistant"].includes(m?.role) || typeof m?.content !== "string" || m.content.length > 4000)) return json(400, { error: "Invalid messages" });
  const ctx = {
    source: c.source === "voice" ? "voice" : "text",
    today: /^\d{4}-\d{2}-\d{2}$/.test(c.today) ? c.today : new Date().toISOString().slice(0, 10),
    weekday: str(c.weekday, 12) || "", timezone: str(c.timezone, 60) || "UTC", currency: /^[A-Z]{3}$/.test(c.currency) ? c.currency : "USD",
    marketplaces: (Array.isArray(c.marketplaces) ? c.marketplaces : []).map((m) => str(m, 40)).filter(Boolean).slice(0, 30),
  };
  // Merge adjacent turns and discard any leading assistant turn.
  const merged = [];
  for (const m of msgs) { const last = merged[merged.length - 1]; if (last && last.role === m.role) last.content += "\n" + m.content; else merged.push({ role: m.role, content: m.content }); }
  while (merged.length && merged[0].role !== "user") merged.shift();
  if (!merged.length || merged[merged.length - 1].role !== "user") return json(400, { error: "Last message must be from the user" });

  const useOpenAiCompat = Boolean(userAi && userAi.provider !== "gemini");
  let upstream;
  try {
    if (useOpenAiCompat) {
      upstream = await fetch(`${userAi.baseUrl}/chat/completions`, {
        method: "POST", signal: AbortSignal.timeout(45000),
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${userAi.apiKey}`,
        },
        body: JSON.stringify({
          model: userAi.model,
          messages: [
            { role: "system", content: system(ctx) },
            ...merged.map((m) => ({ role: m.role, content: m.content })),
          ],
          tools: OPENAI_TOOLS,
          tool_choice: "auto",
          max_tokens: 1500,
        }),
      });
    } else {
      const model = (userAi?.provider === "gemini" && userAi.model) ? userAi.model : (env("GEMINI_MODEL") || "gemini-3.5-flash-lite");
      upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST", signal: AbortSignal.timeout(45000),
        headers: { "content-type": "application/json", "x-goog-api-key": activeGeminiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system(ctx) }] },
          contents: merged.map((message) => ({
            role: message.role === "assistant" ? "model" : "user",
            parts: [{ text: message.content }],
          })),
          tools: GEMINI_TOOLS,
          toolConfig: { functionCallingConfig: { mode: "AUTO" } },
          generationConfig: { maxOutputTokens: 1500 },
        }),
      });
    }
  } catch (e) { console.error("AI upstream failure:", e?.name); return json(504, { error: "The AI service did not respond in time. Please try again." }); }
  if (!upstream.ok) {
    const failure = await upstream.json().catch(() => null);
    const errorType = (str(failure?.error?.status, 80) || (typeof failure?.error?.code === "number" ? String(failure.error.code) : str(failure?.error?.code, 80))).replace(/[^\w.-]/g, "");
    const errorMessage = str(failure?.error?.message, 300).replace(/[\r\n\t]+/g, " ");
    console.error("AI upstream status:", upstream.status, errorType, errorMessage);
    const fallbackErr = upstream.status === 401 || upstream.status === 403
      ? "Your AI API key was rejected. Check Settings → AI Provider."
      : upstream.status === 429
      ? "The AI service is busy or rate-limited. Please retry shortly."
      : "The AI service returned an error.";
    return json(upstream.status === 429 ? 429 : 502, { error: fallbackErr });
  }
  const data = await upstream.json().catch(() => null);
  try {
    return json(200, sanitizeOutput(useOpenAiCompat ? openAiContent(data) : geminiContent(data)));
  } catch (e) {
    console.error("AI response parsing failure:", e instanceof Error ? e.message : String(e));
    return json(502, { error: "The AI service returned an invalid response. Please retry." });
  }
  } catch (err) {
    console.error("Unhandled ai-command error:", err);
    return json(500, { error: "Internal AI service error." });
  }
}
