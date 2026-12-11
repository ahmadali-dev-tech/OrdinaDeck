// Shared Resend email helper for Supabase Edge Functions.
// Secrets:
//   RESEND_API_KEY=re_...
//   RESEND_FROM_EMAIL="OrdinaDeck <noreply@yourdomain.com>" (optional; defaults to onboarding@resend.dev)

export interface SendEmailInput {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
}

export interface SendEmailResult {
  ok: boolean;
  id?: string;
  error?: string;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function wrapEmailHtml(title: string, bodyText: string): string {
  const paragraphs = bodyText
    .split(/\n{2,}/)
    .map((block) => `<p style="margin:0 0 14px;line-height:1.6;color:#1f2937;">${escapeHtml(block).replace(/\n/g, "<br/>")}</p>`)
    .join("");

  return `<!doctype html>
<html>
<body style="margin:0;padding:24px;background:#f3f6f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;border:1px solid #e5e7eb;overflow:hidden;">
    <div style="background:#0f172a;padding:20px 24px;color:#ffffff;">
      <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#22d3ee;font-weight:700;">OrdinaDeck</div>
      <h1 style="margin:6px 0 0;font-size:18px;font-weight:700;color:#ffffff;">${escapeHtml(title)}</h1>
    </div>
    <div style="padding:24px;font-size:14px;">
      ${paragraphs}
    </div>
    <div style="padding:14px 24px;background:#f9fafb;border-top:1px solid #e5e7eb;font-size:12px;color:#6b7280;">
      Sent via OrdinaDeck
    </div>
  </div>
</body>
</html>`;
}

export async function sendResendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const apiKey = (Deno.env.get("RESEND_API_KEY") ?? "").trim();
  if (!apiKey) {
    return { ok: false, error: "RESEND_API_KEY is not configured in Supabase Secrets." };
  }

  const from = (Deno.env.get("RESEND_FROM_EMAIL") ?? "").trim() || "OrdinaDeck <onboarding@resend.dev>";
  const toList = (Array.isArray(input.to) ? input.to : [input.to])
    .map((e) => e.trim())
    .filter(Boolean);

  if (!toList.length) {
    return { ok: false, error: "Recipient email address is required." };
  }

  const payload: Record<string, unknown> = {
    from,
    to: toList,
    subject: input.subject.trim() || "Message from OrdinaDeck",
    text: input.text,
    html: input.html || wrapEmailHtml(input.subject, input.text),
  };
  if (input.replyTo?.trim()) {
    payload.reply_to = input.replyTo.trim();
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  }).catch((err: Error) => ({ ok: false, status: 0, text: async () => err.message }) as Response);

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    return { ok: false, error: `Resend error (${res.status}): ${errBody.slice(0, 220)}` };
  }

  const json = await res.json().catch(() => ({}));
  return { ok: true, id: typeof json?.id === "string" ? json.id : undefined };
}
