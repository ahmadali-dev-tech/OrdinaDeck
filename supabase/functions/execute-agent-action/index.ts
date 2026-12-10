import {
  corsHeaders,
  getAdminSupabase,
  jsonResponse,
  requireAuthUser,
} from "../_shared/whatsapp-agent-crypto.ts";
import { executeAgentTool } from "../_shared/whatsapp-agent-tools.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("origin") ?? "*") });
  if (req.method !== "POST") return jsonResponse(405, { error: "Method Not Allowed" });

  const user = await requireAuthUser(req);
  if (!user) return jsonResponse(401, { error: "Authentication required." });

  const body = await req.json().catch(() => null);
  const action = typeof body?.action === "string" ? body.action.trim() : "";
  const args = body?.args && typeof body.args === "object" ? (body.args as Record<string, unknown>) : {};

  if (!action) return jsonResponse(400, { error: "Action name is required." });

  const sb = getAdminSupabase();
  // Always use authenticated user.userId — never trust a user_id from args
  const result = await executeAgentTool(sb, user.userId, action, args);
  return jsonResponse(result.ok ? 200 : 400, result);
});
