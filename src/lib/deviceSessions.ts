import { SUPABASE_ANON, supabase } from "@/lib/supabase";

export interface DeviceSession {
  id: string;
  device_id: string;
  device_name: string;
  browser: string;
  os: string;
  location: string;
  ip_address: string;
  logged_in_at: string;
  last_active_at: string;
}

const DEVICE_ID_KEY = "ordinadeck_device_id";
const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/, "");

export function getDeviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return "browser-session";
  }
}

export function getDeviceInfo(): { device_name: string; browser: string; os: string } {
  if (typeof navigator === "undefined") {
    return { device_name: "Web Browser", browser: "Browser", os: "Unknown" };
  }
  const ua = navigator.userAgent;

  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/OPR\/|Opera/i.test(ua)) browser = "Opera";
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = "Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = "Safari";

  let os = "Unknown OS";
  if (/iPhone/i.test(ua)) os = "iPhone";
  else if (/iPad/i.test(ua)) os = "iPad";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/Windows NT/i.test(ua)) os = "Windows";
  else if (/Mac OS X/i.test(ua)) os = "macOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  return {
    device_name: `${browser} on ${os}`,
    browser,
    os,
  };
}

async function callSessionFunction(payload: Record<string, unknown>): Promise<DeviceSession[] | null> {
  if (!supabase || !SUPABASE_URL) return null;
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return null;

  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/device-session`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...(SUPABASE_ANON ? { apikey: SUPABASE_ANON } : {}),
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return Array.isArray(json?.sessions) ? (json.sessions as DeviceSession[]) : null;
  } catch {
    return null;
  }
}

export async function registerCurrentDevice(freshLogin = false): Promise<DeviceSession[]> {
  if (!supabase) return [];
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user?.id;
  if (!userId) return [];

  const device_id = getDeviceId();
  const info = getDeviceInfo();

  const fnResult = await callSessionFunction({
    action: "register",
    device_id,
    fresh_login: freshLogin,
    ...info,
  });
  if (fnResult) return fnResult;

  // Fallback directly to Supabase table if Edge Function is not deployed yet
  const now = new Date().toISOString();
  const { data: existing } = await supabase
    .from("user_sessions")
    .select("logged_in_at, revoked_at")
    .eq("user_id", userId)
    .eq("device_id", device_id)
    .maybeSingle();

  await supabase.from("user_sessions").upsert(
    {
      user_id: userId,
      device_id,
      ...info,
      location: Intl.DateTimeFormat().resolvedOptions().timeZone || "Browser session",
      logged_in_at: freshLogin || !existing || existing.revoked_at ? now : existing.logged_in_at,
      last_active_at: now,
      revoked_at: null,
    },
    { onConflict: "user_id,device_id" }
  );

  return listDeviceSessions();
}

export async function listDeviceSessions(): Promise<DeviceSession[]> {
  if (!supabase) return [];
  const fnResult = await callSessionFunction({ action: "list" });
  if (fnResult) return fnResult;

  const { data } = await supabase
    .from("user_sessions")
    .select("id, device_id, device_name, browser, os, location, ip_address, logged_in_at, last_active_at")
    .is("revoked_at", null)
    .order("last_active_at", { ascending: false });

  return (data as DeviceSession[] | null) ?? [];
}

export async function revokeDeviceSession(targetDeviceId: string): Promise<DeviceSession[]> {
  if (!supabase) return [];
  const fnResult = await callSessionFunction({ action: "revoke", target_device_id: targetDeviceId });
  if (fnResult) return fnResult;

  await supabase
    .from("user_sessions")
    .update({ revoked_at: new Date().toISOString() })
    .eq("device_id", targetDeviceId);

  return listDeviceSessions();
}

export async function revokeOtherDeviceSessions(): Promise<DeviceSession[]> {
  if (!supabase) return [];
  const currentId = getDeviceId();
  const fnResult = await callSessionFunction({ action: "revoke_others", current_device_id: currentId });
  await supabase.auth.signOut({ scope: "others" }).catch(() => null);
  if (fnResult) return fnResult;

  await supabase
    .from("user_sessions")
    .update({ revoked_at: new Date().toISOString() })
    .neq("device_id", currentId);

  return listDeviceSessions();
}

export async function isCurrentDeviceRevoked(userId: string): Promise<boolean> {
  if (!supabase) return false;
  const deviceId = getDeviceId();
  const { data, error } = await supabase
    .from("user_sessions")
    .select("revoked_at")
    .eq("user_id", userId)
    .eq("device_id", deviceId)
    .maybeSingle();

  if (error || !data) return false;
  return Boolean(data.revoked_at);
}

export async function sendTelegramTest(): Promise<void> {
  if (!supabase || !SUPABASE_URL) throw new Error("Cloud sync is not enabled.");
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Please sign in first.");
  const res = await fetch(`${SUPABASE_URL}/functions/v1/device-session`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(SUPABASE_ANON ? { apikey: SUPABASE_ANON } : {}),
    },
    body: JSON.stringify({ action: "test_telegram" }),
    signal: AbortSignal.timeout(8000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || `Edge Function error (${res.status}). Make sure device-session is deployed.`);
}
