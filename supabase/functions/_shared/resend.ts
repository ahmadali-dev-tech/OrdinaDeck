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

export function wrapEmailHtml(title: string, bodyText: string, replyTo?: string): string {
  const font = "'DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const display = "'Bricolage Grotesque','DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const paragraphs = bodyText
    .split(/\n{2,}/)
    .map((block) => `<p class="text-main" style="margin:0 0 16px;line-height:1.75;color:#0b1e28;">${escapeHtml(block).replace(/\n/g, "<br/>")}</p>`)
    .join("");
  const safeReply = replyTo && /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(replyTo.trim()) ? replyTo.trim() : "";
  const button = safeReply
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;"><tr><td class="btn-cell" bgcolor="#057f94" style="background-color:#057f94;border-radius:12px;"><a class="btn-link" href="mailto:${escapeHtml(safeReply)}?subject=${encodeURIComponent("Re: " + title)}" style="display:inline-block;padding:14px 28px;font-family:${font};font-size:14px;font-weight:700;color:#ffffff;border-radius:12px;text-decoration:none;">Reply to this email &rarr;</a></td></tr></table>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700&family=DM+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
  @media only screen and (max-width:620px){.container{width:100%!important}.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:22px!important}}
  @media (prefers-color-scheme:dark){
    .bg-page{background-color:#061218!important}
    .bg-card{background-color:#0e1d25!important;border-color:#243942!important}
    .bg-foot{background-color:#182b34!important;border-color:#243942!important}
    .text-main{color:#eef5f6!important}.text-muted{color:#95abb2!important}
    .btn-cell{background-color:#21cabe!important}.btn-link{color:#07161d!important}
  }
</style>
</head>
<body class="bg-page" style="margin:0;padding:0;background-color:#eef4f7;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(title)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="bg-page" bgcolor="#eef4f7" style="background-color:#eef4f7;">
<tr><td align="center" style="padding:34px 12px;">
<table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
  <tr><td height="5" style="height:5px;line-height:5px;font-size:0;border-radius:18px 18px 0 0;overflow:hidden;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
      <td width="78%" height="5" bgcolor="#057f94" style="height:5px;line-height:5px;font-size:0;background-color:#057f94;">&nbsp;</td>
      <td width="22%" height="5" bgcolor="#fda117" style="height:5px;line-height:5px;font-size:0;background-color:#fda117;">&nbsp;</td>
    </tr></table>
  </td></tr>
  <tr><td class="px" bgcolor="#091c25" style="background-color:#091c25;padding:28px 38px 30px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td width="36" height="36" align="center" valign="middle" bgcolor="#21cabe" style="width:36px;height:36px;background-color:#21cabe;border-radius:10px;font-family:${display};font-size:19px;font-weight:700;color:#07161d;">O</td>
          <td style="padding-left:12px;font-family:${display};font-size:18px;font-weight:700;letter-spacing:-0.02em;color:#eef5f6;">OrdinaDeck</td>
        </tr></table></td>
        <td align="right" valign="middle"><span style="display:inline-block;padding:5px 11px;border-radius:999px;background-color:#12393a;font-family:${font};font-size:10px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#21cabe;">Workspace</span></td>
      </tr>
      <tr><td colspan="2" class="h1" style="padding-top:26px;font-family:${display};font-size:26px;line-height:1.25;font-weight:700;letter-spacing:-0.02em;color:#eef5f6;">${escapeHtml(title)}</td></tr>
    </table>
  </td></tr>
  <tr><td class="bg-card px" bgcolor="#ffffff" style="background-color:#ffffff;padding:34px 38px 32px;border-left:1px solid #d3dfe4;border-right:1px solid #d3dfe4;font-family:${font};font-size:15px;">
    ${paragraphs}
    ${button}
  </td></tr>
  <tr><td class="bg-foot px" bgcolor="#e4edf1" style="background-color:#e4edf1;padding:22px 38px;border:1px solid #d3dfe4;border-radius:0 0 18px 18px;">
    <p class="text-muted" style="margin:0;text-align:center;font-family:${font};font-size:12px;line-height:1.7;color:#516770;">Sent with <strong style="color:#057f94;">OrdinaDeck</strong> &middot; Freelancer Workspace</p>
  </td></tr>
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

export async function sendResendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const toList = (Array.isArray(input.to) ? input.to : [input.to])
    .map((e) => e.trim())
    .filter(Boolean);

  if (!toList.length) {
    return { ok: false, error: "Recipient email address is required." };
  }

  const subject = input.subject.trim() || "Message from OrdinaDeck";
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
