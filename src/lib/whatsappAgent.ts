import { SUPABASE_ANON, supabase } from "./supabase";

export type AgentConnectionStatus =
  | "not_connected"
  | "connecting"
  | "connected"
  | "connection_error"
  | "reconnection_required"
  | "unsupported";

export interface WhatsAppAgentConnection {
  id?: string;
  agent_identifier?: string;
  key_last4?: string;
  creator_linked: boolean;
  connection_status: AgentConnectionStatus;
  last_error?: string;
  connected_at?: string | null;
  last_verified_at?: string | null;
}

export interface WhatsAppNotificationPreferences {
  daily_summary_enabled: boolean;
  task_reminders_enabled: boolean;
  pending_task_notifications_enabled: boolean;
  order_updates_enabled: boolean;
  payment_reminders_enabled: boolean;
  subscription_reminders_enabled: boolean;
  income_notifications_enabled: boolean;
  expense_notifications_enabled: boolean;
  custom_reminders_enabled: boolean;
  daily_summary_time: string;
  reminder_delivery_time: string;
  task_reminder_frequency: "daily" | "twice_daily" | "weekdays" | "hourly";
  payment_reminder_days_before: number;
  subscription_warning_days_before: number;
  timezone: string;
  quiet_hours_start: string;
  quiet_hours_end: string;
}

export interface WhatsAppReminder {
  id: string;
  title: string;
  description: string;
  reminder_type: "daily_summary" | "weekly_summary" | "task_deadline" | "payment_due" | "subscription_renewal" | "custom";
  scheduled_at: string;
  timezone: string;
  recurrence_rule: "" | "daily" | "weekly" | "monthly";
  delivery_channel: "whatsapp_agent" | "telegram";
  delivery_status: "scheduled" | "processing" | "sent" | "failed" | "cancelled";
  retry_count: number;
  last_attempt_at?: string | null;
  error_message?: string;
}

export interface WhatsAppAgentLog {
  id: string;
  event_type: string;
  action_name: string;
  execution_status: "success" | "error" | "pending" | "skipped";
  error_message: string;
  created_at: string;
}

export interface WhatsAppAgentAudit {
  id: string;
  action_type: string;
  entity_type: string;
  summary: string;
  confirmation_status: string;
  execution_status: string;
  created_at: string;
}

export interface WhatsAppAgentStatusPayload {
  connection: WhatsAppAgentConnection;
  preferences: WhatsAppNotificationPreferences | null;
  reminders: WhatsAppReminder[];
  logs: WhatsAppAgentLog[];
  audit: WhatsAppAgentAudit[];
}

export const DEFAULT_PREFERENCES: WhatsAppNotificationPreferences = {
  daily_summary_enabled: true,
  task_reminders_enabled: true,
  pending_task_notifications_enabled: true,
  order_updates_enabled: true,
  payment_reminders_enabled: true,
  subscription_reminders_enabled: true,
  income_notifications_enabled: false,
  expense_notifications_enabled: false,
  custom_reminders_enabled: true,
  daily_summary_time: "09:00",
  reminder_delivery_time: "09:00",
  task_reminder_frequency: "daily",
  payment_reminder_days_before: 2,
  subscription_warning_days_before: 3,
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  quiet_hours_start: "22:00",
  quiet_hours_end: "07:00",
};

const BASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/, "") || "";

async function callEdgeFunction<T>(fnName: string, method: "GET" | "POST" = "POST", body?: unknown): Promise<T> {
  if (!supabase || !BASE_URL) {
    throw new Error("Cloud sync (Supabase) must be enabled to connect your WhatsApp AI Agent.");
  }
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData?.session?.access_token;
  if (!token) throw new Error("Please sign in to manage your WhatsApp AI Agent.");

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
  if (SUPABASE_ANON) headers.apikey = SUPABASE_ANON;

  const res = await fetch(`${BASE_URL}/functions/v1/${fnName}`, {
    method,
    headers,
    body: method === "POST" && body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json?.error || `Request failed (${res.status})`) as Error & { connection_status?: AgentConnectionStatus };
    if (json?.connection_status) err.connection_status = json.connection_status;
    throw err;
  }
  return json as T;
}

export function fetchWhatsAppAgentStatus(): Promise<WhatsAppAgentStatusPayload> {
  return callEdgeFunction<WhatsAppAgentStatusPayload>("get-whatsapp-agent-status", "GET");
}

export function connectWhatsAppAgent(apiKey: string, agentIdentifier?: string) {
  return callEdgeFunction<{ ok: boolean; connection: WhatsAppAgentConnection; message: string }>(
    "connect-whatsapp-agent",
    "POST",
    { apiKey, agentIdentifier },
  );
}

export function verifyWhatsAppAgent() {
  return callEdgeFunction<{ ok: boolean; connection: WhatsAppAgentConnection; message: string }>(
    "verify-whatsapp-agent",
    "POST",
    {},
  );
}

export function disconnectWhatsAppAgent() {
  return callEdgeFunction<{ ok: boolean }>("disconnect-whatsapp-agent", "POST", {});
}

export function sendTestWhatsAppReminder(message: string) {
  return callEdgeFunction<{ ok: boolean; error?: string }>("send-whatsapp-reminder", "POST", { message });
}

export async function saveWhatsAppPreferences(userId: string, prefs: WhatsAppNotificationPreferences) {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase
    .from("whatsapp_notification_preferences")
    .upsert({ user_id: userId, ...prefs }, { onConflict: "user_id" });
  if (error) throw new Error(error.message);
}

export async function createCustomWhatsAppReminder(
  userId: string,
  input: { title: string; description?: string; scheduled_at: string; timezone: string; recurrence_rule: "" | "daily" | "weekly" | "monthly" },
) {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data, error } = await supabase
    .from("whatsapp_reminders")
    .insert({
      user_id: userId,
      title: input.title.trim(),
      description: (input.description || "").trim(),
      reminder_type: "custom",
      scheduled_at: new Date(input.scheduled_at).toISOString(),
      timezone: input.timezone || "UTC",
      recurrence_rule: input.recurrence_rule,
      delivery_channel: "whatsapp_agent",
      delivery_status: "scheduled",
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return data as WhatsAppReminder;
}

export async function cancelWhatsAppReminder(userId: string, reminderId: string) {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase
    .from("whatsapp_reminders")
    .update({ delivery_status: "cancelled" })
    .eq("id", reminderId)
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}


export async function scheduleMondayWeeklySummary(userId: string, timezone: string) {
  if (!supabase) throw new Error("Supabase is not configured.");
  // Compute next Monday 09:00 UTC/local
  const now = new Date();
  const day = now.getDay();
  const daysUntilMon = day === 1 ? 7 : (8 - day) % 7 || 7;
  const nextMon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysUntilMon, 9, 0, 0);
  const { data: existing } = await supabase
    .from("whatsapp_reminders")
    .select("id")
    .eq("user_id", userId)
    .eq("reminder_type", "weekly_summary")
    .eq("delivery_status", "scheduled")
    .maybeSingle();
  if (existing) return existing;
  const { data, error } = await supabase
    .from("whatsapp_reminders")
    .insert({
      user_id: userId,
      title: "Monday Weekly Business Summary",
      description: "Automated weekly recap of completed work, revenue, and pending items",
      reminder_type: "weekly_summary",
      scheduled_at: nextMon.toISOString(),
      timezone: timezone || "UTC",
      recurrence_rule: "weekly",
      delivery_channel: "whatsapp_agent",
      delivery_status: "scheduled",
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return data as WhatsAppReminder;
}


export async function cancelMondayWeeklySummary(userId: string) {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase
    .from("whatsapp_reminders")
    .update({ delivery_status: "cancelled" })
    .eq("user_id", userId)
    .eq("reminder_type", "weekly_summary")
    .eq("delivery_status", "scheduled");
  if (error) throw new Error(error.message);
}
