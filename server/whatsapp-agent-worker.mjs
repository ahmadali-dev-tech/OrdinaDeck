#!/usr/bin/env node
/**
 * OrdinaDeck Personal WhatsApp AI Agent Long-Poll Relay Worker
 *
 * Meta's WhatsApp Agent Platform (/agent/v1) delivers inbound user messages via
 * outbound long-polling (GET /updates) rather than push webhooks, with at most
 * 1 active poller per API key and <= 15 polls/min.
 *
 * Run alongside your deployment (Railway, Fly.io, Render, or a VPS):
 *   node --env-file=.env.local server/whatsapp-agent-worker.mjs
 */

import crypto from "node:crypto";

const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const ENCRYPTION_KEY = process.env.WHATSAPP_AGENT_ENCRYPTION_KEY || SERVICE_ROLE_KEY;
const WORKER_SECRET = process.env.WHATSAPP_WORKER_SECRET || "";
const AGENT_API_BASE = (process.env.WHATSAPP_AGENT_API_BASE || "https://api.whatsapp.com/agent/v1").replace(/\/+$/, "");

if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !ENCRYPTION_KEY) {
  console.error("Missing SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, or WHATSAPP_AGENT_ENCRYPTION_KEY.");
  process.exit(1);
}

function decryptApiKey(cipherText) {
  const [version, ivB64, dataB64] = String(cipherText).split(":");
  if (version !== "v1" || !ivB64 || !dataB64) throw new Error("Invalid cipher format");
  const key = crypto.createHash("sha256").update(ENCRYPTION_KEY).digest();
  const iv = Buffer.from(ivB64, "base64");
  const raw = Buffer.from(dataB64, "base64");
  const authTag = raw.subarray(raw.length - 16);
  const encrypted = raw.subarray(0, raw.length - 16);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}

async function sbFetch(path, options = {}) {
  return fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
}

const activeLoops = new Map();

async function pollConnection(conn) {
  const apiKey = decryptApiKey(conn.encrypted_api_key);
  let cursor = conn.poll_cursor || "";
  let conflictStreak = 0;

  while (activeLoops.get(conn.id)?.running) {
    try {
      const qs = new URLSearchParams({ timeout: "25" });
      if (cursor) qs.set("offset", cursor);

      const res = await fetch(`${AGENT_API_BASE}/updates?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
        signal: AbortSignal.timeout(35000),
      });

      if (res.status === 409) {
        conflictStreak++;
        console.warn(`[${conn.id}] HTTP 409 poll_conflict (${conflictStreak}/3), backing off 60s...`);
        if (conflictStreak >= 3) {
          await sbFetch(`whatsapp_agent_connections?id=eq.${conn.id}`, {
            method: "PATCH",
            body: JSON.stringify({
              connection_status: "connection_error",
              last_error: "Another poller is using this Agent API key (HTTP 409).",
            }),
          });
          break;
        }
        await new Promise((r) => setTimeout(r, 60000));
        continue;
      }

      if (res.status === 401 || res.status === 403) {
        await sbFetch(`whatsapp_agent_connections?id=eq.${conn.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            connection_status: "reconnection_required",
            last_error: "Agent API key expired or revoked.",
          }),
        });
        break;
      }

      conflictStreak = 0;
      if (!res.ok) {
        await new Promise((r) => setTimeout(r, 5000));
        continue;
      }

      const data = await res.json().catch(() => ({}));
      const updates = Array.isArray(data.updates) ? data.updates : Array.isArray(data.messages) ? data.messages : [];
      if (data.next_offset || data.cursor) {
        cursor = String(data.next_offset || data.cursor);
        await sbFetch(`whatsapp_agent_connections?id=eq.${conn.id}`, {
          method: "PATCH",
          body: JSON.stringify({ poll_cursor: cursor }),
        });
      }

      for (const item of updates) {
        const msg = item?.message || item;
        const senderId = msg?.from || msg?.sender_id || msg?.user_id || "";
        const text = msg?.text?.body || msg?.body || "";
        if (!text) continue;

        await fetch(`${SUPABASE_URL}/functions/v1/whatsapp-agent-message`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-worker-secret": WORKER_SECRET,
          },
          body: JSON.stringify({
            userId: conn.user_id,
            senderId,
            text,
            sendReply: true,
          }),
        });
      }

      // Pace below Meta's 15 polls/min cap
      await new Promise((r) => setTimeout(r, 4500));
    } catch (err) {
      console.error(`[${conn.id}] Poll error:`, err.message);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

async function syncConnections() {
  const res = await sbFetch("whatsapp_agent_connections?connection_status=eq.connected&select=id,user_id,encrypted_api_key,poll_cursor");
  if (!res.ok) return;
  const rows = await res.json();
  const activeIds = new Set(rows.map((r) => r.id));

  for (const [id, state] of activeLoops.entries()) {
    if (!activeIds.has(id)) {
      state.running = false;
      activeLoops.delete(id);
    }
  }

  for (const conn of rows) {
    if (!activeLoops.has(conn.id)) {
      const state = { running: true };
      activeLoops.set(conn.id, state);
      pollConnection(conn).finally(() => activeLoops.delete(conn.id));
    }
  }
}

console.log("OrdinaDeck WhatsApp Agent long-poll worker started.");
await syncConnections();
setInterval(syncConnections, 30000);
