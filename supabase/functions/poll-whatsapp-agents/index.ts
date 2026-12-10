import {
  corsHeaders,
  decryptApiKey,
  getAdminSupabase,
  jsonResponse,
} from "../_shared/whatsapp-agent-crypto.ts";
import { extractUpdatesMessages, getAgentApiBase } from "../_shared/whatsapp-agent-platform.ts";

// Runs up to ~45s per 1-minute pg_cron tick so replies arrive in 1-2s most of the minute
// while finishing cleanly before the next minute's cron starts (preventing HTTP 409 overlaps).
const WINDOW_BUDGET_MS = 26000;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("origin") ?? "*") });

  const cronSecret = Deno.env.get("CRON_SECRET") ?? "";
  if (cronSecret && req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return jsonResponse(401, { error: "Unauthorized" });
  }

  const supabaseUrl = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");
  const workerSecret = Deno.env.get("WHATSAPP_WORKER_SECRET") ?? "";
  const sb = getAdminSupabase();
  const startedAt = Date.now();

  const { data: connections, error } = await sb
    .from("whatsapp_agent_connections")
    .select("id, user_id, encrypted_api_key, poll_cursor, creator_user_id")
    .eq("connection_status", "connected");

  if (error) return jsonResponse(500, { error: error.message });

  const base = getAgentApiBase();
  let messagesProcessed = 0;

  await Promise.allSettled(
    (connections ?? []).map(async (conn) => {
      let apiKey = "";
      try {
        apiKey = await decryptApiKey(conn.encrypted_api_key);
      } catch {
        return;
      }

      let cursor = conn.poll_cursor || "";
      let creatorId = conn.creator_user_id || "";

      while (Date.now() - startedAt < WINDOW_BUDGET_MS) {
        const remainingSec = Math.max(5, Math.min(20, Math.floor((46000 - (Date.now() - startedAt)) / 1000)));
        const qs = new URLSearchParams({ timeout: String(remainingSec) });
        if (cursor) qs.set("offset", cursor);

        try {
          const res = await fetch(`${base}/updates?${qs.toString()}`, {
            headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
            signal: AbortSignal.timeout((remainingSec + 8) * 1000),
          });

          if (res.status === 401 || res.status === 403) {
            await sb
              .from("whatsapp_agent_connections")
              .update({
                connection_status: "reconnection_required",
                last_error: "Agent API key expired or revoked.",
              })
              .eq("id", conn.id);
            break;
          }

          if (res.status === 409) {
            // Another poll still closing; stop this tick cleanly
            break;
          }

          if (res.status === 204 || !res.ok) {
            continue;
          }

          const data = await res.json().catch(() => null);
          if (!data) continue;

          const nextOffset =
            typeof data === "object" && (data as Record<string, unknown>).next_offset != null
              ? String((data as Record<string, unknown>).next_offset)
              : null;

          const messages = extractUpdatesMessages(data);
          const firstFrom = messages.find((m) => m.from)?.from;

          if (nextOffset || (firstFrom && !creatorId)) {
            if (nextOffset) cursor = nextOffset;
            if (firstFrom && !creatorId) creatorId = firstFrom;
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
          console.error(`[${conn.id}] poll-whatsapp-agents error:`, (err as Error).message);
          break;
        }
      }
    }),
  );

  return jsonResponse(200, {
    ok: true,
    connections: connections?.length ?? 0,
    messagesProcessed,
    elapsedMs: Date.now() - startedAt,
  });
});