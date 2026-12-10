// Device Session Tracker & Remote Logout Edge Function
// Deploy: supabase functions deploy device-session

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const TELEGRAM_BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info, x-supabase-client-platform",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...cors },
  });

async function notifyNewDeviceTelegram(
  sb: ReturnType<typeof createClient>,
  userId: string,
  deviceName: string,
  location: string,
  ip: string
) {
  if (!TELEGRAM_BOT_TOKEN) return;
  const { data: pref } = await sb
    .from("user_preferences")
    .select("telegram_chat_id, telegram_enabled")
    .eq("user_id", userId)
    .maybeSingle();

  if (!pref?.telegram_enabled || !pref?.telegram_chat_id) return;

  const text = [
    `*New Device Login Detected*`,
    `Device: ${deviceName}`,
    `Location: ${location}${ip ? ` (${ip})` : ""}`,
    `Time: ${new Date().toISOString().replace("T", " ").slice(0, 16)} UTC`,
    ``,
    `If this wasn't you, open OrdinaDeck → Settings → Profile & account → Logged-in Devices to log it out.`,
  ].join("\n");

  const url = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: pref.telegram_chat_id, text, parse_mode: "Markdown" }),
  }).catch(() => null);

  if (res && !res.ok) {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: pref.telegram_chat_id, text }),
    }).catch(() => null);
  }
}

function getClientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return req.headers.get("x-real-ip")?.trim() ?? "";
}

async function resolveLocation(req: Request, ip: string): Promise<string> {
  const cfCity = req.headers.get("cf-ipcity")?.trim();
  const cfCountry = req.headers.get("cf-ipcountry")?.trim();
  if (cfCity && cfCountry) return `${cfCity}, ${cfCountry}`;
  if (cfCountry && cfCountry !== "XX") return cfCountry;

  if (ip && !ip.startsWith("127.") && !ip.startsWith("10.") && !ip.startsWith("192.168.")) {
    try {
      const res = await fetch(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, {
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) {
        const d = await res.json();
        const parts = [d.city, d.country_name || d.country].filter(Boolean);
        if (parts.length) return parts.join(", ");
      }
    } catch {
      // Fallback gracefully
    }
  }
  return "Unknown location";
}

function maskIp(ip: string): string {
  if (!ip) return "";
  if (ip.includes(".")) {
    const p = ip.split(".");
    if (p.length === 4) return `${p[0]}.${p[1]}.*.*`;
  }
  return ip.slice(0, 12) + "…";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  try {
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) return json(401, { error: "Missing authorization token" });

  const authRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
  }).catch(() => null);
  const userObj = authRes?.ok ? await authRes.json().catch(() => null) : null;
  if (!userObj?.id) return json(401, { error: "Unauthorized: invalid or expired session" });
  const userId = String(userObj.id);

  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const body = await req.json().catch(() => ({}));
  const action = body?.action as string | undefined;

  if (action === "register") {
    const deviceId = String(body?.device_id ?? "").trim().slice(0, 120);
    if (!deviceId) return json(400, { error: "Missing device_id" });

    const ip = getClientIp(req);
    const location = await resolveLocation(req, ip);
    const now = new Date().toISOString();

    const { data: existing } = await sb
      .from("user_sessions")
      .select("id, logged_in_at, revoked_at")
      .eq("user_id", userId)
      .eq("device_id", deviceId)
      .maybeSingle();

    const freshLogin = Boolean(body?.fresh_login) || !existing || Boolean(existing.revoked_at);

    const { error: upsertErr } = await sb.from("user_sessions").upsert(
      {
        user_id: userId,
        device_id: deviceId,
        device_name: String(body?.device_name ?? "Browser").slice(0, 120),
        browser: String(body?.browser ?? "").slice(0, 60),
        os: String(body?.os ?? "").slice(0, 60),
        location,
        ip_address: maskIp(ip),
        logged_in_at: freshLogin ? now : existing!.logged_in_at,
        last_active_at: now,
        revoked_at: null,
      },
      { onConflict: "user_id,device_id" }
    );
    if (upsertErr) return json(500, { error: upsertErr.message });
    if (!existing) {
      await notifyNewDeviceTelegram(sb, userId, String(body?.device_name ?? "Browser"), location, maskIp(ip));
    }
  } else if (action === "revoke") {
    const targetId = String(body?.target_device_id ?? "").trim();
    if (!targetId) return json(400, { error: "Missing target_device_id" });
    const { error } = await sb
      .from("user_sessions")
      .update({ revoked_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("device_id", targetId);
    if (error) return json(500, { error: error.message });
  } else if (action === "test_telegram") {
    if (!TELEGRAM_BOT_TOKEN) return json(500, { error: "TELEGRAM_BOT_TOKEN secret is not set in Supabase." });
    const { data: pref, error: prefErr } = await sb
      .from("user_preferences")
      .select("telegram_chat_id, telegram_enabled")
      .eq("user_id", userId)
      .maybeSingle();
    if (prefErr) return json(500, { error: prefErr.message });
    if (!pref?.telegram_chat_id) return json(400, { error: "No Telegram Chat ID saved in your cloud preferences yet." });
    if (!pref.telegram_enabled) return json(400, { error: "Telegram bot is currently paused in Settings." });

    const tgRes = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: pref.telegram_chat_id,
        text: "OrdinaDeck test alert: Your Telegram reminders and new-device login alerts are connected!",
      }),
    });
    if (!tgRes.ok) {
      const errText = await tgRes.text().catch(() => "");
      return json(502, { error: `Telegram API error (${tgRes.status}): ${errText}` });
    }
    return json(200, { ok: true });
  } else if (action === "revoke_others") {
    const currentId = String(body?.current_device_id ?? "").trim();
    const { error } = await sb
      .from("user_sessions")
      .update({ revoked_at: new Date().toISOString() })
      .eq("user_id", userId)
      .neq("device_id", currentId);
    if (error) return json(500, { error: error.message });
  }

  const { data: sessions, error: listErr } = await sb
    .from("user_sessions")
    .select("id, device_id, device_name, browser, os, location, ip_address, logged_in_at, last_active_at")
    .eq("user_id", userId)
    .is("revoked_at", null)
    .order("last_active_at", { ascending: false });

  if (listErr) return json(500, { error: listErr.message });
  return json(200, { sessions: sessions ?? [] });
  } catch (err) {
    return json(500, { error: err instanceof Error ? err.message : "Internal server error" });
  }
});
