import {
  corsHeaders,
  getAdminSupabase,
  jsonResponse,
  requireAuthUser,
} from "../_shared/whatsapp-agent-crypto.ts";

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "*";
  if (req.method === "OPTIONS") return new Response("ok", { status: 204, headers: corsHeaders(origin) });
  try {
  if (req.method !== "GET" && req.method !== "POST") return jsonResponse(405, { error: "Method Not Allowed" });

  const user = await requireAuthUser(req);
  if (!user) return jsonResponse(401, { error: "Authentication required." });

  const sb = getAdminSupabase();
  const [{ data: connection }, { data: preferences }, { data: reminders }, { data: logs }, { data: audit }] =
    await Promise.all([
      sb
        .from("whatsapp_agent_connections")
        .select("id, agent_identifier, key_last4, creator_user_id, connection_status, last_error, connected_at, last_verified_at")
        .eq("user_id", user.userId)
        .maybeSingle(),
      sb
        .from("whatsapp_notification_preferences")
        .select("*")
        .eq("user_id", user.userId)
        .maybeSingle(),
      sb
        .from("whatsapp_reminders")
        .select("id, title, description, reminder_type, scheduled_at, timezone, recurrence_rule, delivery_channel, delivery_status, retry_count, last_attempt_at, error_message")
        .eq("user_id", user.userId)
        .order("scheduled_at", { ascending: true })
        .limit(25),
      sb
        .from("whatsapp_agent_logs")
        .select("id, event_type, action_name, execution_status, error_message, created_at")
        .eq("user_id", user.userId)
        .order("created_at", { ascending: false })
        .limit(20),
      sb
        .from("whatsapp_agent_action_audit")
        .select("id, action_type, entity_type, summary, confirmation_status, execution_status, created_at")
        .eq("user_id", user.userId)
        .order("created_at", { ascending: false })
        .limit(15),
    ]);

  return jsonResponse(200, {
    ok: true,
    connection: connection
      ? {
          ...connection,
          creator_linked: Boolean(connection.creator_user_id),
        }
      : {
          connection_status: "not_connected",
          creator_linked: false,
        },
    preferences: preferences ?? null,
    reminders: reminders ?? [],
    logs: logs ?? [],
    audit: audit ?? [],
  });
  } catch (err) {
    return jsonResponse(500, { error: err instanceof Error ? err.message : "Internal server error" });
  }
});
