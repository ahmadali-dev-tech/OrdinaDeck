// Official Meta WhatsApp Agent Platform (/agent/v1) client.
// Transport notes:
// - Base URL: https://api.whatsapp.com/agent/v1
// - Auth: Authorization: Bearer <API_KEY>
// - Inbound: GET /updates (long polling; 1 poller per key, HTTP 409 on conflict)
// - Outbound: POST /messages (to agent's creator only; max ~4000 chars per message, 12 sends/min)

export function getAgentApiBase(): string {
  return (Deno.env.get("WHATSAPP_AGENT_API_BASE") || "https://api.whatsapp.com/agent/v1").replace(/\/+$/, "");
}

export interface VerifyResult {
  ok: boolean;
  status: "connected" | "connection_error" | "reconnection_required" | "unsupported";
  message: string;
  creatorUserId?: string;
}

export async function verifyAgentKey(apiKey: string): Promise<VerifyResult> {
  const clean = apiKey.trim();
  if (!clean || clean.length < 16) {
    return { ok: false, status: "connection_error", message: "API key format is invalid or too short." };
  }

  const base = getAgentApiBase();
  try {
    const res = await fetch(`${base}/updates?timeout=0`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${clean}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(12000),
    });

    if (res.ok) {
      const data = await res.json().catch(() => null);
      const firstSender = extractCreatorFromUpdates(data);
      return {
        ok: true,
        status: "connected",
        message: "Verified with WhatsApp Agent Platform.",
        creatorUserId: firstSender || undefined,
      };
    }

    if (res.status === 409) {
      // HTTP 409 means another active poller (e.g. our worker) is already polling this valid key.
      return {
        ok: true,
        status: "connected",
        message: "Verified (active long-poll worker detected).",
      };
    }

    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        status: "reconnection_required",
        message: "WhatsApp rejected this Agent API key. Generate a new key in WhatsApp → Settings → Agents.",
      };
    }

    if (res.status === 404 || res.status === 501) {
      return {
        ok: false,
        status: "unsupported",
        message: "WhatsApp Agent Platform endpoint is unavailable for this account or region.",
      };
    }

    if (res.status === 429) {
      return {
        ok: false,
        status: "connection_error",
        message: "WhatsApp rate limit reached (15 polls/min). Please retry in a moment.",
      };
    }

    const errText = await res.text().catch(() => "");
    return {
      ok: false,
      status: "connection_error",
      message: `WhatsApp Agent Platform returned HTTP ${res.status}${errText ? `: ${errText.slice(0, 120)}` : ""}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: "connection_error",
      message: (err as Error).name === "TimeoutError"
        ? "Timed out reaching WhatsApp Agent Platform."
        : `Network error reaching WhatsApp Agent Platform: ${(err as Error).message}`,
    };
  }
}

export function extractCreatorFromUpdates(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  const list = Array.isArray(p.updates) ? p.updates : Array.isArray(p.messages) ? p.messages : Array.isArray(p.data) ? p.data : [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const msg = (rec.message as Record<string, unknown> | undefined) ?? rec;
    const from = msg.from ?? msg.sender_id ?? msg.user_id ?? (msg.sender as Record<string, unknown> | undefined)?.id;
    if (typeof from === "string" && from.trim()) return from.trim();
  }
  return null;
}

export interface SendMessageResult {
  ok: boolean;
  statusCode: number;
  error?: string;
  requiresReconnect?: boolean;
}

function splitChunks(text: string, maxLen = 3900): string[] {
  if (text.length <= maxLen) return [text];
  const chunks: string[] = [];
  let remaining = text;
  while (remaining.length > 0) {
    if (remaining.length <= maxLen) {
      chunks.push(remaining);
      break;
    }
    let cut = remaining.lastIndexOf("\n", maxLen);
    if (cut < maxLen * 0.5) cut = remaining.lastIndexOf(" ", maxLen);
    if (cut < maxLen * 0.5) cut = maxLen;
    chunks.push(remaining.slice(0, cut).trimEnd());
    remaining = remaining.slice(cut).trimStart();
  }
  return chunks.filter(Boolean);
}

export async function sendAgentMessage(
  apiKey: string,
  recipientUserId: string,
  text: string,
): Promise<SendMessageResult> {
  if (!recipientUserId) {
    return {
      ok: false,
      statusCode: 400,
      error: "Creator WhatsApp ID not captured yet. Send one message to your Agent in WhatsApp first so OrdinaDeck can link your chat.",
    };
  }

  const base = getAgentApiBase();
  const chunks = splitChunks(text.trim());
  for (const chunk of chunks) {
    try {
      const res = await fetch(`${base}/messages`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey.trim()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          to: recipientUserId,
          type: "text",
          text: { body: chunk },
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (!res.ok) {
        const body = await res.text().catch(() => "");
        if (res.status === 401 || res.status === 403) {
          const is131005 = body.includes("131005");
          return {
            ok: false,
            statusCode: res.status,
            requiresReconnect: !is131005,
            error: is131005
              ? "Meta Agent Platform only allows sending messages to the agent's creator (error 131005)."
              : "Agent API key expired or revoked. Please reconnect in Settings.",
          };
        }
        return {
          ok: false,
          statusCode: res.status,
          error: `WhatsApp delivery failed (HTTP ${res.status})${body ? `: ${body.slice(0, 140)}` : ""}`,
        };
      }
    } catch (err) {
      return {
        ok: false,
        statusCode: 0,
        error: `Network error sending WhatsApp message: ${(err as Error).message}`,
      };
    }
  }

  return { ok: true, statusCode: 200 };
}
