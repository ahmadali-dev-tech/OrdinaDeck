// Supabase Edge Function: transcribe uploaded WhatsApp/voice-note audio.
// Supports per-user BYOK keys (Gemini, OpenAI Whisper, Groq Whisper) with optional server GEMINI_API_KEY fallback.
// Deploy: supabase functions deploy transcribe-audio
import { requireAuthUser } from "../_shared/whatsapp-agent-crypto.ts";
import { loadUserAiConfig } from "../_shared/ai-byok.ts";

const env = (k: string) => {
  try {
    return Deno.env.get(k) ?? "";
  } catch {
    return "";
  }
};

const ALLOWED_MIME = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/ogg",
  "audio/opus",
  "audio/webm",
  "audio/aac",
  "audio/flac",
]);

const EXT_TO_MIME: Record<string, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  webm: "audio/webm",
  aac: "audio/aac",
  flac: "audio/flac",
};

const corsHeaders = (origin = "*") => {
  const configured = env("ALLOWED_ORIGIN").trim();
  let allowOrigin = origin;
  if (configured) {
    const list = configured.split(",").map((s) => s.trim()).filter(Boolean);
    if (list.includes("*")) allowOrigin = "*";
    else if (origin !== "*" && list.includes(origin)) allowOrigin = origin;
    else allowOrigin = list[0] || "*";
  }
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info, x-supabase-client-platform",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
};

const json = (status: number, body: unknown, origin?: string) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders(origin) },
  });

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "*";
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(origin) });
  }
  if (req.method !== "POST") {
    return json(405, { error: "Method not allowed." }, origin);
  }

  let body: { audioBase64?: string; mimeType?: string; fileName?: string; language?: string };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "Invalid JSON body." }, origin);
  }

  const audioBase64 = typeof body.audioBase64 === "string" ? body.audioBase64.trim() : "";
  if (!audioBase64) return json(400, { error: "Missing audio data." }, origin);
  if (audioBase64.length > 14_500_000) return json(413, { error: "Audio file is too large (max 10 MB)." }, origin);

  const fileName = typeof body.fileName === "string" && body.fileName.trim() ? body.fileName.trim() : "voice-note.ogg";
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  let mimeType = typeof body.mimeType === "string" ? body.mimeType.split(";")[0].trim().toLowerCase() : "";
  if (!mimeType || !ALLOWED_MIME.has(mimeType)) {
    mimeType = EXT_TO_MIME[ext] ?? "";
  }
  if (!mimeType) {
    return json(400, { error: "Unsupported audio format. Use mp3, wav, m4a, ogg, opus, webm, aac, or flac." }, origin);
  }

  const langHint = typeof body.language === "string" && body.language.trim() ? body.language.trim() : "";
  const user = await requireAuthUser(req);
  const userAi = user ? await loadUserAiConfig(user.userId) : null;
  const serverGeminiKey = env("GEMINI_API_KEY").trim();

  // 1. OpenAI or Groq Whisper (BYOK)
  if (userAi && (userAi.provider === "openai" || userAi.provider === "groq")) {
    const endpoint =
      userAi.provider === "openai"
        ? "https://api.openai.com/v1/audio/transcriptions"
        : "https://api.groq.com/openai/v1/audio/transcriptions";
    const whisperModel = userAi.provider === "openai" ? "whisper-1" : "whisper-large-v3-turbo";
    try {
      const form = new FormData();
      const blob = new Blob([base64ToBytes(audioBase64)], { type: mimeType });
      form.append("file", blob, fileName);
      form.append("model", whisperModel);
      if (langHint && /^[a-z]{2}(-[A-Z]{2})?$/.test(langHint)) {
        form.append("language", langHint.slice(0, 2));
      }
      const res = await fetch(endpoint, {
        method: "POST",
        signal: AbortSignal.timeout(45000),
        headers: { Authorization: `Bearer ${userAi.apiKey}` },
        body: form,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        return json(502, { error: err?.error?.message || `${userAi.provider.toUpperCase()} audio transcription failed (${res.status}).` }, origin);
      }
      const data = await res.json().catch(() => null);
      const transcript = typeof data?.text === "string" ? data.text.trim() : "";
      if (!transcript) return json(422, { error: "Could not detect clear speech in this audio file." }, origin);
      return json(200, { transcript, provider: userAi.provider }, origin);
    } catch {
      return json(504, { error: "Audio transcription timed out. Please try again." }, origin);
    }
  }

  // 2. Gemini (BYOK key if saved, else server GEMINI_API_KEY fallback)
  const geminiKey = (userAi?.provider === "gemini" ? userAi.apiKey : "") || serverGeminiKey;
  if (!geminiKey) {
    return json(
      400,
      {
        error: userAi
          ? `Your selected provider (${userAi.provider}) doesn't support direct audio files. Add a Gemini, OpenAI, or Groq key in Settings → AI Provider.`
          : "Audio transcription needs a Gemini, OpenAI, or Groq API key in Settings → AI Provider.",
      },
      origin,
    );
  }

  const model = (userAi?.provider === "gemini" && userAi.model) ? userAi.model : (env("GEMINI_MODEL").trim() || "gemini-3.5-flash-lite");
  const prompt = [
    "Transcribe this client voice note accurately and verbatim.",
    `Preferred language hint: ${langHint || "auto-detect"} (support English, Urdu/Roman Urdu, and Hindi/Hinglish naturally).`,
    "Keep names, prices, currencies, deadlines, and order details exact.",
    "Return ONLY the clean transcript text with no markdown, labels, or extra commentary.",
  ].join(" ");

  let upstream: Response;
  try {
    upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        signal: AbortSignal.timeout(45000),
        headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: prompt },
                { inlineData: { mimeType, data: audioBase64 } },
              ],
            },
          ],
          generationConfig: { temperature: 0.1 },
        }),
      },
    );
  } catch {
    return json(504, { error: "Audio transcription timed out. Please try again." }, origin);
  }

  if (!upstream.ok) {
    const errText = await upstream.text().catch(() => "");
    return json(502, { error: `Transcription failed (${upstream.status}).`, detail: errText.slice(0, 240) }, origin);
  }

  const payload = await upstream.json().catch(() => null);
  const parts = payload?.candidates?.[0]?.content?.parts;
  const transcript = Array.isArray(parts)
    ? parts
        .map((p: { text?: string }) => (typeof p?.text === "string" ? p.text : ""))
        .join(" ")
        .trim()
    : "";

  if (!transcript) {
    return json(422, { error: "Could not detect clear speech in this audio file." }, origin);
  }

  return json(200, { transcript, provider: userAi?.provider === "gemini" ? "gemini" : "server" }, origin);
});
