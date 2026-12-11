// Authenticated Edge Function to send emails via Resend.
// Deploy: supabase functions deploy send-email
// Secrets: supabase secrets set RESEND_API_KEY=re_... RESEND_FROM_EMAIL="OrdinaDeck <noreply@yourdomain.com>"

import { corsHeaders, jsonResponse, requireAuthUser } from "../_shared/whatsapp-agent-crypto.ts";
import { sendResendEmail } from "../_shared/resend.ts";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "*";
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (req.method !== "POST") return jsonResponse(405, { error: "Method Not Allowed" });

  const user = await requireAuthUser(req);
  if (!user) return jsonResponse(401, { error: "Authentication required." });

  const payload = await req.json().catch(() => null);
  const to = typeof payload?.to === "string" ? payload.to.trim() : "";
  const subject = typeof payload?.subject === "string" ? payload.subject.trim().slice(0, 200) : "";
  const body = typeof payload?.body === "string" ? payload.body.trim().slice(0, 10000) : "";
  const replyTo = typeof payload?.replyTo === "string" ? payload.replyTo.trim() : undefined;

  if (!to || !EMAIL_RE.test(to)) {
    return jsonResponse(400, { error: "Valid recipient email address is required." });
  }
  if (!subject || !body) {
    return jsonResponse(400, { error: "Subject and message body are required." });
  }

  const result = await sendResendEmail({
    to,
    subject,
    text: body,
    replyTo,
  });

  return jsonResponse(result.ok ? 200 : 502, result);
});
