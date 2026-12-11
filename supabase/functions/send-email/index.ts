// Authenticated Edge Function to send emails (Gmail SMTP / Brevo / Resend).
import { corsHeaders, requireAuthUser } from "../_shared/whatsapp-agent-crypto.ts";
import { sendResendEmail } from "../_shared/resend.ts";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "*";
  const cors = corsHeaders(origin);
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json", ...cors },
    });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json(405, { ok: false, error: "Method Not Allowed" });

  try {
    const user = await requireAuthUser(req);
    if (!user) return json(401, { ok: false, error: "Authentication required." });

    const payload = await req.json().catch(() => null);
    const to = typeof payload?.to === "string" ? payload.to.trim() : "";
    const subject = typeof payload?.subject === "string" ? payload.subject.trim().slice(0, 200) : "";
    const body = typeof payload?.body === "string" ? payload.body.trim().slice(0, 10000) : "";
    const replyTo = typeof payload?.replyTo === "string" ? payload.replyTo.trim() : undefined;

    if (!to || !EMAIL_RE.test(to)) {
      return json(400, { ok: false, error: "Valid recipient email address is required." });
    }
    if (!subject || !body) {
      return json(400, { ok: false, error: "Subject and message body are required." });
    }

    const result = await sendResendEmail({ to, subject, text: body, replyTo });
    return json(result.ok ? 200 : 502, result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return json(500, { ok: false, error: `send-email crashed: ${msg.slice(0, 300)}` });
  }
});