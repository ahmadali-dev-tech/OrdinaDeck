import { format } from "date-fns";
import { SUPABASE_ANON, supabase } from "@/lib/supabase";
import { money } from "@/lib/utils";
import type { Order } from "@/store/types";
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

async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  let session = supabase ? (await supabase.auth.getSession()).data.session : null;
  if (supabase && session && session.access_token.length > 6000) {
    const refreshed = await supabase.auth.refreshSession().catch(() => null);
    if (refreshed?.data.session) session = refreshed.data.session;
  }
  if (SUPABASE_ANON) headers.apikey = SUPABASE_ANON;
  if (session) headers.Authorization = `Bearer ${session.access_token}`;
  return headers;
}

/** Sends only the conversation text plus date/currency/marketplace names. No stored records leave the device. */
export async function askAI(messages: { role: "user" | "assistant"; content: string }[], context: AIContext): Promise<AIResponse> {
  if (!navigator.onLine) throw new Error("You're offline. AI commands need an internet connection.");
  const headers = await authHeaders();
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

export interface ReceiptScanResult {
  amount?: number;
  currency?: string;
  category?: string;
  date?: string;
  method?: string;
  merchant?: string;
  notes?: string;
}

const readRawBase64 = (file: File): Promise<{ mimeType: string; data: string }> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      if (idx === -1) return reject(new Error("Invalid image data"));
      resolve({ mimeType: file.type || "image/jpeg", data: result.slice(idx + 1) });
    };
    reader.onerror = () => reject(new Error("Could not read receipt image"));
    reader.readAsDataURL(file);
  });

const fileToBase64 = async (file: File): Promise<{ mimeType: string; data: string }> => {
  if (typeof document === "undefined" || typeof Image === "undefined") return readRawBase64(file);
  try {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ""));
      r.onerror = () => reject(new Error("Could not read receipt image"));
      r.readAsDataURL(file);
    });
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("Invalid image"));
      i.src = dataUrl;
    });
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    if (scale === 1 && file.size <= 1_500_000) {
      const idx = dataUrl.indexOf(",");
      return { mimeType: file.type || "image/jpeg", data: dataUrl.slice(idx + 1) };
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      if (file.size <= 4_000_000) return readRawBase64(file);
      throw new Error("Could not compress oversized receipt image. Please use a smaller JPG, PNG, or WebP.");
    }
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const compressed = canvas.toDataURL("image/jpeg", 0.85);
    const idx = compressed.indexOf(",");
    return { mimeType: "image/jpeg", data: compressed.slice(idx + 1) };
  } catch (err) {
    if (err instanceof Error && err.message.includes("oversized")) throw err;
    throw new Error("Unsupported or unreadable receipt image. Please use JPG, PNG, or WebP.");
  }
};

export async function scanReceiptWithAI(file: File, baseCurrency: string): Promise<ReceiptScanResult> {
  if (!navigator.onLine) throw new Error("You're offline. Receipt scanning needs an internet connection.");
  const image = await fileToBase64(file);
  const headers = await authHeaders();
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers,
    body: JSON.stringify({
      mode: "receipt",
      image,
      currency: baseCurrency,
      today: format(new Date(), "yyyy-MM-dd"),
    }),
    signal: AbortSignal.timeout(40000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Receipt scan failed (${res.status}).`);
  return (body.receipt || {}) as ReceiptScanResult;
}

export type FollowUpTone = "friendly" | "firm" | "final";

export function fallbackFollowUpDraft(order: Order, remaining: number, tone: FollowUpTone, workspaceName?: string): { subject: string; body: string } {
  const client = order.client?.trim() || "there";
  const sender = workspaceName?.trim() || "OrdinaDeck";
  const amt = money(remaining > 0 ? remaining : order.gross, order.currency);
  const due = order.dueDate ? ` (due ${order.dueDate})` : "";

  if (tone === "final") {
    return {
      subject: `Action Required: Overdue Invoice for ${order.title}`,
      body: `Hi ${client},\n\nI'm following up regarding the outstanding balance of ${amt} for "${order.title}"${due}, which remains unpaid.\n\nPlease let me know when payment will be processed or if there are any issues I can help resolve.\n\nBest regards,\n${sender}`,
    };
  }
  if (tone === "firm") {
    return {
      subject: `Payment Reminder: ${order.title}`,
      body: `Hi ${client},\n\nHope you're doing well. This is a quick reminder that the payment of ${amt} for "${order.title}"${due} is still pending.\n\nCould you please confirm the payment status at your earliest convenience?\n\nThank you,\n${sender}`,
    };
  }
  return {
    subject: `Friendly Check-in: ${order.title}`,
    body: `Hi ${client},\n\nHope everything is going great! Just checking in on the pending payment of ${amt} for "${order.title}"${due}.\n\nLet me know if you need the invoice link resent or have any questions.\n\nWarm regards,\n${sender}`,
  };
}

export async function draftFollowUpWithAI(
  order: Order,
  remaining: number,
  tone: FollowUpTone,
  workspaceName?: string,
): Promise<{ subject: string; body: string; fromAI: boolean }> {
  const fallback = fallbackFollowUpDraft(order, remaining, tone, workspaceName);
  if (!navigator.onLine) return { ...fallback, fromAI: false };

  const amt = money(remaining > 0 ? remaining : order.gross, order.currency);
  const prompt = [
    `Draft a short, ${tone}, polite payment follow-up message for my client.`,
    `Client: ${order.client || "Client"}`,
    `Order: ${order.title} (${order.marketplace})`,
    `Amount due: ${amt}`,
    order.dueDate ? `Due date: ${order.dueDate}` : "",
    `Sender name: ${workspaceName || "Me"}`,
    `Reply with ONLY the message body (no JSON, no markdown code blocks).`,
  ].filter(Boolean).join("\n");

  try {
    const res = await askAI([{ role: "user", content: prompt }], buildContext(order.currency, [order.marketplace]));
    const text = res.reply?.trim();
    if (text && text.length > 20) {
      return { subject: fallback.subject, body: text, fromAI: true };
    }
  } catch {
    // Graceful fallback to template if AI endpoint is unavailable
  }
  return { ...fallback, fromAI: false };
}
