import {
  corsHeaders,
  decryptApiKey,
  getAdminSupabase,
  jsonResponse,
  requireAuthUser,
} from "../_shared/whatsapp-agent-crypto.ts";
import { sendAgentMessage, verifyAgentKey } from "../_shared/whatsapp-agent-platform.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("origin") ?? "*") });
  if (req.method !== "POST") return jsonResponse(405, { error: "Method Not Allowed" });

  const cronSecret = Deno.env.get("CRON_SECRET") ?? "";
  const authHeader = req.headers.get("authorization") ?? "";
  const isCron = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);

  let userId = "";
  const body = await req.json().catch(() => null);

  if (isCron) {
    userId = typeof body?.userId === "string" ? body.userId.trim() : "";
  } else {
    const authUser = await requireAuthUser(req);
    if (!authUser) return jsonResponse(401, { error: "Unauthorized" });
    userId = authUser.userId;
  }

  const reminderId = typeof body?.reminderId === "string" ? body.reminderId.trim() : "";
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!userId || (!reminderId && !message)) {
    return jsonResponse(400, { error: "userId and either reminderId or message are required." });
  }

  const sb = getAdminSupabase();
  const { data: conn } = await sb
    .from("whatsapp_agent_connections")
    .select("id, encrypted_api_key, creator_user_id, connection_status")
    .eq("user_id", userId)
    .maybeSingle();

  if (!conn || conn.connection_status !== "connected") {
    return jsonResponse(400, { ok: false, error: "WhatsApp Agent is not connected." });
  }

  let textToSend = message;
  if (reminderId) {
    const { data: rem } = await sb
      .from("whatsapp_reminders")
      .select("id, title, description")
      .eq("id", reminderId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!rem) return jsonResponse(404, { error: "Reminder not found." });
    textToSend = `*OrdinaDeck Reminder*\n${rem.title}${rem.description ? `\n${rem.description}` : ""}`;
    await sb
      .from("whatsapp_reminders")
      .update({ delivery_status: "processing", last_attempt_at: new Date().toISOString() })
      .eq("id", rem.id);
  }

  const apiKey = await decryptApiKey(conn.encrypted_api_key);
  let creatorUserId = conn.creator_user_id;

  // Auto-capture creator_user_id from pending /updates if not yet saved
  if (!creatorUserId) {
    const check = await verifyAgentKey(apiKey);
    if (check.creatorUserId) {
      creatorUserId = check.creatorUserId;
      await sb
        .from("whatsapp_agent_connections")
        .update({
          creator_user_id: creatorUserId,
          ...(check.nextOffset ? { poll_cursor: check.nextOffset } : {}),
        })
        .eq("id", conn.id);
    }
  }

  const sendRes = await sendAgentMessage(apiKey, creatorUserId, textToSend);

  if (reminderId) {
    if (sendRes.ok) {
      await sb
        .from("whatsapp_reminders")
        .update({ delivery_status: "sent", error_message: "" })
        .eq("id", reminderId);
    } else {
      const { data: cur } = await sb.from("whatsapp_reminders").select("retry_count").eq("id", reminderId).maybeSingle();
      await sb
        .from("whatsapp_reminders")
        .update({
          delivery_status: "failed",
          retry_count: Number(cur?.retry_count ?? 0) + 1,
          error_message: (sendRes.error ?? "Delivery failed").slice(0, 500),
        })
        .eq("id", reminderId);
    }
  }

  await sb.from("whatsapp_agent_logs").insert({
    user_id: userId,
    connection_id: conn.id,
    event_type: "reminder_delivery",
    action_name: reminderId ? "send_scheduled_reminder" : "send_test_reminder",
    execution_status: sendRes.ok ? "success" : "error",
    error_message: sendRes.error ?? "",
  });

  if (sendRes.requiresReconnect) {
    await sb
      .from("whatsapp_agent_connections")
      .update({ connection_status: "reconnection_required", last_error: sendRes.error ?? "" })
      .eq("id", conn.id);
  }

  return jsonResponse(sendRes.ok ? 200 : 400, {
    ok: sendRes.ok,
    error: sendRes.error,
  });
});
