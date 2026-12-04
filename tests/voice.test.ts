import test from "node:test";
import assert from "node:assert/strict";
import { collect, fmtTime } from "../src/lib/useVoice";
import { handler } from "../supabase/functions/ai-command/handler.js";

const R = (t: string, isFinal: boolean) => ({ isFinal, 0: { transcript: t } });

test("collect: interim is replaced, final chunks append once", () => {
  let o = collect([R("kal fiverr", false)], 0, "");
  assert.deepEqual(o, { final: "", interim: "kal fiverr" });
  o = collect([R("kal fiverr ka 200", true), R("dollar", false)], 0, "");
  assert.deepEqual(o, { final: "kal fiverr ka 200", interim: "dollar" });
  o = collect([R("kal fiverr ka 200", true), R("dollar wala order", true)], 1, o.final);
  assert.equal(o.final, "kal fiverr ka 200 dollar wala order");
});
test("collect: drops consecutive duplicate final chunks and keeps Urdu script", () => {
  const o = collect([R("دو سو ڈالر", true)], 0, "دو سو ڈالر");
  assert.equal(o.final, "دو سو ڈالر");
});
test("fmtTime", () => { assert.equal(fmtTime(0), "0:00"); assert.equal(fmtTime(75), "1:15"); });

test("voice source adds transcript guidance; text source does not; Urdu rules always present", async () => {
  process.env.GEMINI_API_KEY = "t"; const sent: string[] = [];
  (globalThis as any).fetch = async (_u: string, init: { body: string }) => { sent.push(JSON.parse(init.body).systemInstruction.parts[0].text); return new Response(JSON.stringify({ candidates: [{ content: { parts: [] } }] }), { status: 200 }); };
  const call = (source: string) => handler(new Request("http://x", { method: "POST", body: JSON.stringify({ messages: [{ role: "user", content: "Kal Fiverr ka 200 dollar wala order complete karna hai" }], context: { today: "2026-12-01", weekday: "Tuesday", timezone: "Asia/Karachi", currency: "USD", marketplaces: ["Fiverr"], source } }) }));
  await call("voice"); await call("text");
  assert.ok(sent[0].includes("speech-recognition transcript")); assert.ok(!sent[1].includes("speech-recognition transcript"));
  assert.ok(sent[0].includes("kal means TOMORROW") && sent[1].includes("kal means TOMORROW"));
});
