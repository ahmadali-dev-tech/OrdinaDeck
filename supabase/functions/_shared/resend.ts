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
// Secrets for Gmail SMTP (sends from your own Gmail, uses an App Password):
//   GMAIL_USER=you@gmail.com
//   GMAIL_APP_PASSWORD=abcdefghijklmnop   (16 chars, no spaces)
//   GMAIL_FROM_NAME=OrdinaDeck            (optional display name)
//
// Provider selection: EMAIL_PROVIDER=gmail|brevo|resend (recommended to set explicitly)

import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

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
  provider?: "brevo" | "resend" | "gmail";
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
  const clean = raw.trim();
  const match = clean.match(/^(.*?)<([^>]+)>$/);
  if (match) {
    return {
      name: match[1].trim().replace(/^["']|["']$/g, "") || fallbackName,
      email: match[2].trim(),
    };
  }
  return { name: fallbackName, email: clean };
}

export function wrapEmailHtml(title: string, bodyText: string, _replyTo?: string): string {
  const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const paragraphs = bodyText
    .split(/\n{2,}/)
    .map((block) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.7;color:#1f2937;">${escapeHtml(block).replace(/\n/g, "<br/>")}</p>`)
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#ffffff;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" style="padding:24px 16px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;font-family:${font};">
  <tr><td style="padding:0 0 18px;border-bottom:2px solid #057f94;font-size:16px;font-weight:700;color:#057f94;">OrdinaDeck</td></tr>
  <tr><td style="padding:24px 0 8px;font-size:20px;font-weight:700;line-height:1.3;color:#0b1e28;">${escapeHtml(title)}</td></tr>
  <tr><td style="padding:8px 0 8px;">${paragraphs}</td></tr>
  <tr><td style="padding:20px 0 0;border-top:1px solid #e5e7eb;font-size:12px;line-height:1.6;color:#6b7280;">Sent via OrdinaDeck</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

async function sendViaGmail(
  user: string,
  appPassword: string,
  fromName: string,
  toList: string[],
  subject: string,
  text: string,
  html: string,
  replyTo?: string,
): Promise<SendEmailResult> {
  const client = new SMTPClient({
    connection: {
      hostname: "smtp.gmail.com",
      port: 465, // Supabase Edge blocks 25 and 587; 465 (implicit TLS) works
      tls: true,
      auth: { username: user, password: appPassword.replace(/\s+/g, "") },
    },
  });

  try {
    await client.send({
      from: `${fromName} <${user}>`,
      to: toList,
      subject,
      content: text,
      html,
      ...(replyTo?.trim() ? { replyTo: replyTo.trim() } : {}),
    });
    return { ok: true, provider: "gmail" };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, provider: "gmail", error: `Gmail SMTP error: ${msg.slice(0, 220)}` };
  } finally {
    try {
      await client.close();
    } catch {
      // ignore close errors; the send result is what matters
    }
  }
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

function cleanBodyText(raw: string): string {
  return String(raw ?? "")
    .replace(/\\r\\n/g, "\n")
    .replace(/\\n/g, "\n")
    .replace(/\\t/g, "  ")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n") // no trailing spaces on lines (avoids stray "=20")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function sendResendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const toList = (Array.isArray(input.to) ? input.to : [input.to])
    .map((e) => e.trim())
    .filter(Boolean);

  if (!toList.length) {
    return { ok: false, error: "Recipient email address is required." };
  }

  const subject = input.subject.trim() || "Message from OrdinaDeck";
  // AI tools sometimes send literal "\\n" sequences instead of real line breaks; clean them up.
  input = { ...input, text: cleanBodyText(input.text) };
  const html = input.html || wrapEmailHtml(subject, input.text, input.replyTo);

  const preferred = (Deno.env.get("EMAIL_PROVIDER") ?? "").trim().toLowerCase();
  const gmailUser = (Deno.env.get("GMAIL_USER") ?? "").trim();
  const gmailPass = (Deno.env.get("GMAIL_APP_PASSWORD") ?? "").trim();
  const gmailName = (Deno.env.get("GMAIL_FROM_NAME") ?? "OrdinaDeck").trim() || "OrdinaDeck";
  const brevoKey = (Deno.env.get("BREVO_API_KEY") ?? "").trim();
  const brevoFrom = (Deno.env.get("BREVO_FROM_EMAIL") ?? Deno.env.get("EMAIL_FROM") ?? "").trim();
  const resendKey = (Deno.env.get("RESEND_API_KEY") ?? "").trim();
  const resendFrom = (Deno.env.get("RESEND_FROM_EMAIL") ?? Deno.env.get("EMAIL_FROM") ?? "").trim();

  if (preferred === "gmail" || (!preferred && gmailUser && gmailPass)) {
    if (!gmailUser || !gmailPass) {
      return { ok: false, error: "GMAIL_USER and GMAIL_APP_PASSWORD are not configured in Supabase Secrets." };
    }
    return sendViaGmail(gmailUser, gmailPass, gmailName, toList, subject, input.text, html, input.replyTo);
  }

  if (preferred === "brevo" || (brevoKey && preferred !== "resend")) {
    if (!brevoKey) return { ok: false, error: "BREVO_API_KEY is not configured in Supabase Secrets." };
    return sendViaBrevo(brevoKey, brevoFrom, toList, subject, input.text, html, input.replyTo);
  }

  if (resendKey) {
    return sendViaResend(resendKey, resendFrom, toList, subject, input.text, html, input.replyTo);
  }

  return {
    ok: false,
    error: "No email provider configured. Set GMAIL_USER + GMAIL_APP_PASSWORD (or BREVO_API_KEY / RESEND_API_KEY) in Supabase Secrets.",
  };
}