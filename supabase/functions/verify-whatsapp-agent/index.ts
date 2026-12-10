import {
  corsHeaders,
  decryptApiKey,
  getAdminSupabase,
  jsonResponse,
  requireAuthUser,
} from "../_shared/whatsapp-agent-crypto.ts";
import { verifyAgentKey } from "../_shared/whatsapp-agent-platform.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("origin") ?? "*") });
  if (req.method !== "POST") return jsonResponse(405, { error: "Method Not Allowed" });

  const user = await requireAuthUser(req);
  if (!user) return jsonResponse(401, { error: "Authentication required." });

  const sb = getAdminSupabase();
  const { data: conn, error } = await sb
    .from("whatsapp_agent_connections")
    .select("id, encrypted_api_key, creator_user_id")
    .eq("user_id", user.userId)
    .maybeSingle();

  if (error || !conn) {
    return jsonResponse(404, { error: "No WhatsApp Agent connection found." });
  }

  let plainKey = "";
  try {
    plainKey = await decryptApiKey(conn.encrypted_api_key);
  } catch {
    await sb
      .from("whatsapp_agent_connections")
      .update({ connection_status: "reconnection_required", last_error: "Stored credential could not be decrypted." })
      .eq("id", conn.id);
    return jsonResponse(400, { ok: false, connection_status: "reconnection_required", error: "Please reconnect your Agent API key." });
  }

  const verification = await verifyAgentKey(plainKey);
  const now = new Date().toISOString();

  const patch: Record<string, unknown> = {
    connection_status: verification.status,
    last_error: verification.ok ? "" : verification.message.slice(0, 500),
    last_verified_at: now,
  };
  if (verification.creatorUserId && !conn.creator_user_id) {
    patch.creator_user_id = verification.creatorUserId;
  }

  const { data: updated } = await sb
    .from("whatsapp_agent_connections")
    .update(patch)
    .eq("id", conn.id)
    .select("id, agent_identifier, key_last4, creator_user_id, connection_status, connected_at, last_verified_at, last_error")
    .single();

  await sb.from("whatsapp_agent_logs").insert({
    user_id: user.userId,
    connection_id: conn.id,
    event_type: "verify",
    action_name: "verify_whatsapp_agent",
    execution_status: verification.ok ? "success" : "error",
    error_message: verification.ok ? "" : verification.message.slice(0, 500),
  });

  return jsonResponse(verification.ok ? 200 : 400, {
    ok: verification.ok,
    connection: updated,
    message: verification.message,
  });
});
