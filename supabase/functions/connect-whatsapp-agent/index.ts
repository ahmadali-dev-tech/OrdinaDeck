import {
  corsHeaders,
  encryptApiKey,
  getAdminSupabase,
  jsonResponse,
  maskApiKeyLast4,
  requireAuthUser,
} from "../_shared/whatsapp-agent-crypto.ts";
import { verifyAgentKey } from "../_shared/whatsapp-agent-platform.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("origin") ?? "*") });
  if (req.method !== "POST") return jsonResponse(405, { error: "Method Not Allowed" });

  const user = await requireAuthUser(req);
  if (!user) return jsonResponse(401, { error: "Authentication required." });

  const body = await req.json().catch(() => null);
  const apiKey = typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
  const agentIdentifier = typeof body?.agentIdentifier === "string" ? body.agentIdentifier.trim().slice(0, 120) : "";

  if (!apiKey || apiKey.length < 16) {
    return jsonResponse(400, { error: "Please enter a valid WhatsApp Agent API key." });
  }

  const verification = await verifyAgentKey(apiKey);
  const sb = getAdminSupabase();

  if (!verification.ok) {
    await sb.from("whatsapp_agent_logs").insert({
      user_id: user.userId,
      event_type: "connect",
      action_name: "verify_agent_key",
      execution_status: "error",
      error_message: verification.message.slice(0, 500),
    });
    return jsonResponse(400, {
      ok: false,
      connection_status: verification.status,
      error: verification.message,
    });
  }

  const encrypted = await encryptApiKey(apiKey);
  const now = new Date().toISOString();

  const { data: conn, error } = await sb
    .from("whatsapp_agent_connections")
    .upsert(
      {
        user_id: user.userId,
        encrypted_api_key: encrypted,
        key_last4: maskApiKeyLast4(apiKey),
        agent_identifier: agentIdentifier || "Personal WhatsApp Agent",
        creator_user_id: verification.creatorUserId || "",
        connection_status: "connected",
        last_error: "",
        connected_at: now,
        last_verified_at: now,
      },
      { onConflict: "user_id" },
    )
    .select("id, agent_identifier, key_last4, creator_user_id, connection_status, connected_at, last_verified_at")
    .single();

  if (error) {
    return jsonResponse(500, { error: "Failed to save WhatsApp Agent connection." });
  }

  // Ensure default notification preferences row exists for this user
  await sb.from("whatsapp_notification_preferences").upsert(
    { user_id: user.userId },
    { onConflict: "user_id", ignoreDuplicates: true },
  );

  await sb.from("whatsapp_agent_logs").insert({
    user_id: user.userId,
    connection_id: conn.id,
    event_type: "connect",
    action_name: "connect_whatsapp_agent",
    execution_status: "success",
  });

  return jsonResponse(200, {
    ok: true,
    connection: conn,
    message: verification.message,
  });
});
