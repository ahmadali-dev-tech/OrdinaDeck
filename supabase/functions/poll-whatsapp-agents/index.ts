import {
  corsHeaders,
  decryptApiKey,
  getAdminSupabase,
  jsonResponse,
} from "../_shared/whatsapp-agent-crypto.ts";
import { extractUpdatesMessages, getAgentApiBase } from "../_shared/whatsapp-agent-platform.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders() });

  const cronSecret = Deno.env.get("CRON_SECRET") ?? "";
  if (cronSecret && req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return jsonResponse(401, { error: "Unauthorized" });
  }

  const supabaseUrl = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");
  const workerSecret = Deno.env.get("WHATSAPP_WORKER_SECRET") ?? "";
  const sb = getAdminSupabase();

  const { data: connections, error } = await sb
    .from("whatsapp_agent_connections")
    .select("id, user_id, encrypted_api_key, poll_cursor, creator_user_id")
    .eq("connection_status", "connected");

  if (error) return jsonResponse(500, { error: error.message });

  const base = getAgentApiBase();
  let polled = 0;
  let messagesProcessed = 0;

  for (const conn of connections ?? []) {
    let apiKey = "";
    try {
      apiKey = await decryptApiKey(conn.encrypted_api_key);
    } catch {
      continue;
    }

    const qs = new URLSearchParams({ timeout: "0" });
    if (conn.poll_cursor) qs.set("offset", conn.poll_cursor);

    try {
      const res = await fetch(`${base}/updates?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
        signal: AbortSignal.timeout(10000),
      });
      polled++;

      if (res.status === 401 || res.status === 403) {
        await sb
          .from("whatsapp_agent_connections")
          .update({
            connection_status: "reconnection_required",
            last_error: "Agent API key expired or revoked.",
          })
          .eq("id", conn.id);
        continue;
      }

      if (res.status === 204 || res.status === 409 || !res.ok) continue;

      const data = await res.json().catch(() => null);
      if (!data) continue;

      const nextOffset =
        typeof data === "object" && (data as Record<string, unknown>).next_offset != null
          ? String((data as Record<string, unknown>).next_offset)
          : null;

      const messages = extractUpdatesMessages(data);
      const firstFrom = messages.find((m) => m.from)?.from;

      if (nextOffset || (firstFrom && !conn.creator_user_id)) {
        await sb
          .from("whatsapp_agent_connections")
          .update({
            ...(nextOffset ? { poll_cursor: nextOffset } : {}),
            ...(firstFrom && !conn.creator_user_id ? { creator_user_id: firstFrom } : {}),
          })
          .eq("id", conn.id);
      }

      for (const { from, text } of messages) {
        if (!text) continue;
        messagesProcessed++;
        await fetch(`${supabaseUrl}/functions/v1/whatsapp-agent-message`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-worker-secret": workerSecret,
          },
          body: JSON.stringify({
            userId: conn.user_id,
            senderId: from,
            text,
            sendReply: true,
          }),
          signal: AbortSignal.timeout(25000),
        });
      }
    } catch (err) {
      console.error(`[${conn.id}] short-poll error:`, (err as Error).message);
    }
  }

  return jsonResponse(200, { ok: true, polled, messagesProcessed });
});
