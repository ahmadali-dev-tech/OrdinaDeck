import { format } from "date-fns";
import { SUPABASE_ANON, supabase } from "@/lib/supabase";
import type { AIResponse } from "./types";

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/, "");
const ENDPOINT =
  (import.meta.env.VITE_AI_ENDPOINT as string | undefined) ||
  (import.meta.env.PROD && SUPABASE_URL
    ? `${SUPABASE_URL}/functions/v1/ai-command`
    : "/api/ai-command");
export interface AIContext { today: string; weekday: string; timezone: string; currency: string; marketplaces: string[]; source: "text" | "voice" }
export const buildContext = (currency: string, marketplaces: string[], source: "text" | "voice" = "text"): AIContext => ({
  today: format(new Date(), "yyyy-MM-dd"), weekday: format(new Date(), "EEEE"), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, currency, marketplaces, source,
});

/** Sends only the conversation text plus date/currency/marketplace names. No stored records leave the device. */
export async function askAI(messages: { role: "user" | "assistant"; content: string }[], context: AIContext): Promise<AIResponse> {
  if (!navigator.onLine) throw new Error("You're offline. AI commands need an internet connection.");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  let session = supabase ? (await supabase.auth.getSession()).data.session : null;
  // A bloated JWT (e.g. a base64 avatar saved in user_metadata) makes the headers too large -> HTTP 431.
  // Refresh once so the token is re-issued from the cleaned-up metadata.
  if (supabase && session && session.access_token.length > 6000) {
    const refreshed = await supabase.auth.refreshSession().catch(() => null);
    if (refreshed?.data.session) session = refreshed.data.session;
  }
  if (SUPABASE_ANON) headers.apikey = SUPABASE_ANON;
  if (session) headers.Authorization = `Bearer ${session.access_token}`;
  let res: Response;
  try {
    res = await fetch(ENDPOINT, { method: "POST", headers, body: JSON.stringify({ messages, context }), signal: AbortSignal.timeout(40000) });
  } catch (e) {
    throw new Error((e as Error).name === "TimeoutError" ? "The AI service took too long to respond." : import.meta.env.PROD ? "Can't reach the AI service. Make sure the `ai-command` Edge Function is deployed and ALLOWED_ORIGIN includes this site." : "Can't reach the AI service. In development, make sure `npm run dev:ai` is running.");
  }
  const body = await res.json().catch(() => ({}));
  if (res.status === 431) throw new Error("Your login token is too large. Sign out and sign in again (and clear localhost cookies in dev), then retry.");
  if (!res.ok) throw new Error(body.error || `AI request failed (${res.status}).`);
  return body as AIResponse;
}
