import {
  corsHeaders,
  decryptApiKey,
  getAdminSupabase,
  jsonResponse,
} from "../_shared/whatsapp-agent-crypto.ts";
import { sendAgentMessage } from "../_shared/whatsapp-agent-platform.ts";
import { executeAgentTool } from "../_shared/whatsapp-agent-tools.ts";

function isWithinQuietHours(nowHHMM: string, startHHMM: string, endHHMM: string): boolean {
  if (!startHHMM || !endHHMM || startHHMM === endHHMM) return false;
  if (startHHMM < endHHMM) {
    return nowHHMM >= startHHMM && nowHHMM < endHHMM;
  }
  return nowHHMM >= startHHMM || nowHHMM < endHHMM;
}

function localTimeHHMM(timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone || "UTC",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(new Date());
    const h = parts.find((p) => p.type === "hour")?.value ?? "00";
    const m = parts.find((p) => p.type === "minute")?.value ?? "00";
    return `${h}:${m}`;
  } catch {
    return new Date().toISOString().slice(11, 16);
  }
}

function nextRecurrenceIso(currentIso: string, rule: string): string | null {
  const d = new Date(currentIso);
  if (Number.isNaN(d.getTime())) return null;
  if (rule === "daily") d.setUTCDate(d.getUTCDate() + 1);
  else if (rule === "weekly") d.setUTCDate(d.getUTCDate() + 7);
  else if (rule === "monthly") d.setUTCMonth(d.getUTCMonth() + 1);
  else return null;
  return d.toISOString();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("origin") ?? "*") });

  const cronSecret = Deno.env.get("CRON_SECRET") ?? "";
  if (cronSecret && req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return jsonResponse(401, { error: "Unauthorized" });
  }

  const sb = getAdminSupabase();
  const nowIso = new Date().toISOString();

  // 1. Fetch due scheduled reminders or failed reminders eligible for retry (< 3 retries)
  const { data: dueReminders, error } = await sb
    .from("whatsapp_reminders")
    .select("*")
    .in("delivery_status", ["scheduled", "failed"])
    .lte("scheduled_at", nowIso)
    .lt("retry_count", 3)
    .order("scheduled_at", { ascending: true })
    .limit(50);

  if (error) return jsonResponse(500, { error: error.message });

  let sentCount = 0;
  let failedCount = 0;
  let skippedQuiet = 0;

  for (const rem of dueReminders ?? []) {
    const [{ data: conn }, { data: pref }] = await Promise.all([
      sb
        .from("whatsapp_agent_connections")
        .select("id, encrypted_api_key, creator_user_id, connection_status")
        .eq("user_id", rem.user_id)
        .maybeSingle(),
      sb
        .from("whatsapp_notification_preferences")
        .select("*")
        .eq("user_id", rem.user_id)
        .maybeSingle(),
    ]);

    if (!conn || conn.connection_status !== "connected") {
      await sb
        .from("whatsapp_reminders")
        .update({ delivery_status: "failed", retry_count: rem.retry_count + 1, error_message: "Agent not connected." })
        .eq("id", rem.id);
      failedCount++;
      continue;
    }

    if (pref) {
      const nowHHMM = localTimeHHMM(pref.timezone || rem.timezone || "UTC");
      if (isWithinQuietHours(nowHHMM, pref.quiet_hours_start, pref.quiet_hours_end)) {
        skippedQuiet++;
        continue;
      }
    }

    await sb
      .from("whatsapp_reminders")
      .update({ delivery_status: "processing", last_attempt_at: nowIso })
      .eq("id", rem.id);

    let messageBody = `*OrdinaDeck Reminder*\n${rem.title}${rem.description ? `\n${rem.description}` : ""}`;
    if (rem.reminder_type === "weekly_summary") {
      const summary = await executeAgentTool(sb, rem.user_id, "get_business_summary", {});
      if (summary.ok) {
        messageBody = [
          `*Monday Weekly Summary — OrdinaDeck*`,
          `• Active / Pending Orders: ${summary.active_orders}`,
          `• Pending Tasks: ${summary.pending_tasks}`,
          `• Today's Deadlines: ${summary.today_deadlines}`,
          `• Outstanding Payments: ${summary.outstanding_payments} ${summary.base_currency}`,
        ].join("\n");
      }
    } else if (rem.reminder_type === "daily_summary") {
      const summary = await executeAgentTool(sb, rem.user_id, "get_business_summary", {});
      if (summary.ok) {
        messageBody = [
          `*Good morning! OrdinaDeck Daily Summary*`,
          `• Pending Tasks: ${summary.pending_tasks}`,
          `• Today's Deadlines: ${summary.today_deadlines}`,
          `• Active Orders: ${summary.active_orders}`,
          `• Outstanding Payments: ${summary.outstanding_payments} ${summary.base_currency}`,
        ].join("\n");
      }
    }

    const apiKey = await decryptApiKey(conn.encrypted_api_key);
    const sendRes = await sendAgentMessage(apiKey, conn.creator_user_id, messageBody);

    if (sendRes.ok) {
      sentCount++;
      await sb
        .from("whatsapp_reminders")
        .update({ delivery_status: "sent", error_message: "" })
        .eq("id", rem.id);

      const nextIso = rem.recurrence_rule ? nextRecurrenceIso(rem.scheduled_at, rem.recurrence_rule) : null;
      if (nextIso) {
        await sb.from("whatsapp_reminders").insert({
          user_id: rem.user_id,
          title: rem.title,
          description: rem.description,
          reminder_type: rem.reminder_type,
          scheduled_at: nextIso,
          timezone: rem.timezone,
          recurrence_rule: rem.recurrence_rule,
          delivery_channel: rem.delivery_channel,
          delivery_status: "scheduled",
        });
      }
    } else {
      failedCount++;
      await sb
        .from("whatsapp_reminders")
        .update({
          delivery_status: "failed",
          retry_count: rem.retry_count + 1,
          error_message: (sendRes.error ?? "Delivery failed").slice(0, 500),
        })
        .eq("id", rem.id);

      if (sendRes.requiresReconnect) {
        await sb
          .from("whatsapp_agent_connections")
          .update({ connection_status: "reconnection_required", last_error: sendRes.error ?? "" })
          .eq("id", conn.id);
      }
    }

    await sb.from("whatsapp_agent_logs").insert({
      user_id: rem.user_id,
      connection_id: conn.id,
      event_type: "scheduled_reminder",
      action_name: rem.reminder_type,
      execution_status: sendRes.ok ? "success" : "error",
      error_message: sendRes.error ?? "",
    });
  }

  return jsonResponse(200, {
    ok: true,
    processed: dueReminders?.length ?? 0,
    sent: sentCount,
    failed: failedCount,
    skipped_quiet_hours: skippedQuiet,
  });
});
