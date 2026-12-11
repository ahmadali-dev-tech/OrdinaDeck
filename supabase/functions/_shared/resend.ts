// Shared transactional email helper for Supabase Edge Functions.
// Supports Brevo (no custom domain required, 300/day free) and Resend (custom domain).
//
// Secrets for Brevo:
//   BREVO_API_KEY=xkeysib-...
//   BREVO_FROM_EMAIL="OrdinaDeck <your-verified@gmail.com>"
//
// Secrets for Resend (when using a verified custom domain):
//   RESEND_API_KEY=re_...
//   RESEND_FROM_EMAIL="OrdinaDeck <noreply@yourdomain.com>"
//
// Optional override: EMAIL_PROVIDER=brevo|resend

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
  provider?: "brevo" | "resend";
  error?: string;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function parseFromAddress(raw: string, fallbackName = "OrdinaDeck"): { name: string; email: string } {
  const clean = raw.trim().replace(/^["']+|["']+$/g, "");
  const match = clean.match(/^(.*?)<([^>]+)>$/);
  if (match) {
    return {
      name: match[1].trim().replace(/^["']|["']$/g, "") || fallbackName,
      email: match[2].trim(),
    };
  }
  return { name: fallbackName, email: clean };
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

async function sendViaBrevo(
  apiKey: string,
  fromRaw: string,
  toList: string[],
  subject: string,
  text: string,
  html: string,
  replyTo?: string,
): Promise<SendEmailResult> {
  const sender = parseFromAddress(fromRaw);
  if (!sender.email) {
    return { ok: false, provider: "brevo", error: "BREVO_FROM_EMAIL is not configured in Supabase Secrets." };
  }

  const payload: Record<string, unknown> = {
    sender,
    to: toList.map((email) => ({ email })),
    subject,
    htmlContent: html,
    textContent: text,
  };
  if (replyTo?.trim()) {
    payload.replyTo = { email: replyTo.trim() };
  }

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  }).catch((err: Error) => ({ ok: false, status: 0, text: async () => err.message }) as Response);

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    return { ok: false, provider: "brevo", error: `Brevo error (${res.status}): ${errBody.slice(0, 220)}` };
  }

  const json = await res.json().catch(() => ({}));
  return { ok: true, provider: "brevo", id: typeof json?.messageId === "string" ? json.messageId : undefined };
}

async function sendViaResend(
  apiKey: string,
  fromRaw: string,
  toList: string[],
  subject: string,
  text: string,
  html: string,
  replyTo?: string,
): Promise<SendEmailResult> {
  const from = fromRaw.trim() || "OrdinaDeck <onboarding@resend.dev>";
  const payload: Record<string, unknown> = {
    from,
    to: toList,
    subject,
    text,
    html,
  };
  if (replyTo?.trim()) {
    payload.reply_to = replyTo.trim();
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
    return { ok: false, provider: "resend", error: `Resend error (${res.status}): ${errBody.slice(0, 220)}` };
  }

  const json = await res.json().catch(() => ({}));
  return { ok: true, provider: "resend", id: typeof json?.id === "string" ? json.id : undefined };
}

export async function sendResendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const toList = (Array.isArray(input.to) ? input.to : [input.to])
    .map((e) => e.trim())
    .filter(Boolean);

  if (!toList.length) {
    return { ok: false, error: "Recipient email address is required." };
  }

  const subject = input.subject.trim() || "Message from OrdinaDeck";
  const html = input.html || wrapEmailHtml(subject, input.text);

  const preferred = (Deno.env.get("EMAIL_PROVIDER") ?? "").trim().toLowerCase();
  const brevoKey = (Deno.env.get("BREVO_API_KEY") ?? "").trim();
  const brevoFrom = (Deno.env.get("BREVO_FROM_EMAIL") ?? Deno.env.get("EMAIL_FROM") ?? "").trim();
  const resendKey = (Deno.env.get("RESEND_API_KEY") ?? "").trim();
  const resendFrom = (Deno.env.get("RESEND_FROM_EMAIL") ?? Deno.env.get("EMAIL_FROM") ?? "").trim();

  if (preferred === "brevo" || (brevoKey && preferred !== "resend")) {
    if (!brevoKey) return { ok: false, error: "BREVO_API_KEY is not configured in Supabase Secrets." };
    return sendViaBrevo(brevoKey, brevoFrom, toList, subject, input.text, html, input.replyTo);
  }

  if (resendKey) {
    return sendViaResend(resendKey, resendFrom, toList, subject, input.text, html, input.replyTo);
  }

  return {
    ok: false,
    error: "No email provider configured. Set BREVO_API_KEY + BREVO_FROM_EMAIL (or RESEND_API_KEY) in Supabase Secrets.",
  };
}
