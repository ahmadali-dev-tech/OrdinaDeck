import test from "node:test";
import assert from "node:assert/strict";
import { handler, sanitizeOutput } from "../supabase/functions/ai-command/handler.js";

const req = (body) => new Request("http://x/api/ai-command", { method: "POST", body: JSON.stringify(body) });
const good = { messages: [{ role: "user", content: "Add $150 income from Upwork" }], context: { today: "2026-12-01", weekday: "Tuesday", timezone: "Asia/Karachi", currency: "USD", marketplaces: ["Upwork"] } };

test("503 when API key missing", async () => {
  delete process.env.GEMINI_API_KEY;
  assert.equal((await handler(req(good))).status, 503);
});
test("validates input and forwards a sanitized result", async () => {
  process.env.GEMINI_API_KEY = "test";
  assert.equal((await handler(req({ messages: [] }))).status, 400);
  assert.equal((await handler(req({ messages: [{ role: "assistant", content: "hi" }] }))).status, 400);
  let sent, sentUrl;
  globalThis.fetch = async (url, init) => { sent = JSON.parse(init.body); sentUrl = String(url); assert.equal(init.headers["x-goog-api-key"], "test");
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [
      { text: "Done" },
      { functionCall: { name: "propose_records", args: { records: [
        { type: "income", summary: "Income", fields: { amount: "150", currency: "usd", marketplace: "Upwork", date: "2026-12-01", evil: "x", payment: "bogus" }, missing: [] },
        { type: "hack", summary: "x", fields: {} }] } } },
      { functionCall: { name: "run_query", args: { queries: [{ metric: "profit", period: "week" }, { metric: "drop", period: "week" }] } } },
    ] } }] }), { status: 200 }); };
  const r = await handler(req({ ...good, messages: [{ role: "user", content: "a" }, { role: "user", content: "b" }] }));
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(sent.contents.length, 1);
  assert.equal(sent.contents[0].role, "user");
  assert.equal(sent.contents[0].parts[0].text, "a\nb");
  assert.ok(sentUrl.includes("/models/gemini-3.5-flash-lite:generateContent"));
  assert.ok(sent.systemInstruction.parts[0].text.includes("OrdinaDeck"));
  assert.equal(sent.tools[0].functionDeclarations[0].name, "propose_records");
  assert.equal(sent.tools[0].functionDeclarations[0].parameters.type, "OBJECT");
  assert.equal(sent.tools[0].functionDeclarations[0].parameters.properties.records.type, "ARRAY");
  assert.deepEqual(j.records.map((x) => x.type), ["income"]);
  assert.deepEqual(j.records[0].fields, { marketplace: "Upwork", date: "2026-12-01", amount: 150, currency: "USD" });
  assert.deepEqual(j.queries, [{ metric: "profit", period: "week" }]);
});
test("upstream errors are not leaked", async () => {
  globalThis.fetch = async () => new Response("secret details", { status: 500 });
  const r = await handler(req(good)); assert.equal(r.status, 502);
  assert.ok(!(await r.text()).includes("secret"));
});
test("malformed Gemini function arguments return a clear service error", async () => {
  process.env.GEMINI_API_KEY = "test";
  globalThis.fetch = async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [
    { functionCall: { name: "propose_records", args: [] } },
  ] } }] }), { status: 200 });
  const r = await handler(req(good));
  assert.equal(r.status, 502);
  assert.match((await r.json()).error, /invalid response/i);
});
test("logs provider error details without returning them to the client", async () => {
  process.env.GEMINI_API_KEY = "test";
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  let log = "";
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { status: "UNAUTHENTICATED", message: "invalid API key" } }), { status: 401 });
  console.error = (...args) => { log = args.join(" "); };
  try {
    const r = await handler(req(good));
    assert.equal(r.status, 502);
    assert.ok(log.includes("401 UNAUTHENTICATED invalid API key"));
    assert.ok(!(await r.text()).includes("invalid API key"));
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalError;
  }
});
test("sanitizeOutput strips bad numbers and dates", () => {
  const o = sanitizeOutput([{ type: "tool_use", name: "propose_records", input: { records: [{ type: "task", summary: "t", fields: { title: "x", due: "tomorrow", amount: -5 } }] } }]);
  assert.deepEqual(o.records[0].fields, { title: "x" });
});

test("with Supabase configured: 401 without a valid session, rate limit per user", async () => {
  process.env.GEMINI_API_KEY = "t"; process.env.SUPABASE_URL = "https://p.supabase.co"; process.env.SUPABASE_ANON_KEY = "anon"; process.env.AI_RATE_LIMIT_PER_MIN = "2";
  let upstream = 0;
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith("/auth/v1/user")) return init.headers.authorization === "Bearer good" ? new Response(JSON.stringify({ id: "user-1" }), { status: 200 }) : new Response("{}", { status: 401 });
    upstream++; return new Response(JSON.stringify({ candidates: [{ content: { parts: [] } }] }), { status: 200 });
  };
  const call = (token) => handler(new Request("http://x", { method: "POST", headers: token ? { authorization: `Bearer ${token}` } : {}, body: JSON.stringify(good) }));
  assert.equal((await call()).status, 401); assert.equal((await call("bad")).status, 401); assert.equal(upstream, 0);
  assert.equal((await call("good")).status, 200); assert.equal((await call("good")).status, 200); assert.equal((await call("good")).status, 429);
  assert.equal(upstream, 2);
  delete process.env.SUPABASE_URL; delete process.env.SUPABASE_ANON_KEY; delete process.env.AI_RATE_LIMIT_PER_MIN;
});

test("sanitizeOutput preserves client fields", () => {
  const o = sanitizeOutput([
    {
      type: "tool_use",
      name: "propose_records",
      input: {
        records: [
          {
            type: "client",
            summary: "Add client Ali",
            fields: { name: "Ali Khan", company: "Acme Studio", email: "ali@acme.com", phone: "+923001234567", notes: "VIP" },
          },
        ],
      },
    },
  ]);
  assert.equal(o.records.length, 1);
  assert.equal(o.records[0].type, "client");
  assert.deepEqual(o.records[0].fields, {
    name: "Ali Khan",
    company: "Acme Studio",
    email: "ali@acme.com",
    phone: "+923001234567",
    notes: "VIP",
  });
});
