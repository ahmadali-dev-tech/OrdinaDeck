import {
  corsHeaders,
  getAdminSupabase,
  jsonResponse,
  requireAuthUser,
} from "../_shared/whatsapp-agent-crypto.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("origin") ?? "*") });
  if (req.method !== "POST") return jsonResponse(405, { error: "Method Not Allowed" });

  const user = await requireAuthUser(req);
  if (!user) return jsonResponse(401, { error: "Authentication required." });

  const sb = getAdminSupabase();
  const { data: existing } = await sb
    .from("whatsapp_agent_connections")
    .select("id")
    .eq("user_id", user.userId)
    .maybeSingle();

  if (existing) {
    await sb.from("whatsapp_agent_connections").delete().eq("id", existing.id).eq("user_id", user.userId);
    await sb.from("whatsapp_agent_logs").insert({
      user_id: user.userId,
      event_type: "disconnect",
      action_name: "disconnect_whatsapp_agent",
      execution_status: "success",
    });
  }

  return jsonResponse(200, { ok: true, connection_status: "not_connected" });
});
