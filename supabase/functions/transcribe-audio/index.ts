// Supabase Edge Function: transcribe uploaded WhatsApp/voice-note audio using Gemini.
// Deploy: supabase functions deploy transcribe-audio
// Reuses existing project secrets: GEMINI_API_KEY, optional GEMINI_MODEL, ALLOWED_ORIGIN.
// JWT verification stays ON by default.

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

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "*";
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(origin) });
  }
  if (req.method !== "POST") {
    return json(405, { error: "Method not allowed." }, origin);
  }

  const key = env("GEMINI_API_KEY").trim();
  if (!key) {
    return json(503, { error: "Audio transcription is not configured on the server (missing GEMINI_API_KEY)." }, origin);
  }

  let body: { audioBase64?: string; mimeType?: string; fileName?: string; language?: string };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "Invalid JSON body." }, origin);
  }

  const audioBase64 = typeof body.audioBase64 === "string" ? body.audioBase64.trim() : "";
  if (!audioBase64) {
    return json(400, { error: "Missing audio data." }, origin);
  }

  // Cap at ~10 MB raw audio (~13.5 MB base64)
  if (audioBase64.length > 14_500_000) {
    return json(413, { error: "Audio file is too large (max 10 MB)." }, origin);
  }

  const fileName = typeof body.fileName === "string" ? body.fileName : "";
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  let mimeType = (typeof body.mimeType === "string" ? body.mimeType.split(";")[0].trim().toLowerCase() : "");
  if (!mimeType || !ALLOWED_MIME.has(mimeType)) {
    mimeType = EXT_TO_MIME[ext] ?? "";
  }
  if (!mimeType) {
    return json(400, { error: "Unsupported audio format. Use mp3, wav, m4a, ogg, opus, webm, aac, or flac." }, origin);
  }

  const langHint = typeof body.language === "string" && body.language.trim() ? body.language.trim() : "auto-detect";
  const model = env("GEMINI_MODEL").trim() || "gemini-3.5-flash-lite";

  const prompt = [
    "Transcribe this client voice note accurately and verbatim.",
    `Preferred language hint: ${langHint} (support English, Urdu/Roman Urdu, and Hindi/Hinglish naturally).`,
    "Keep names, prices, currencies, deadlines, and order details exact.",
    "Return ONLY the clean transcript text with no markdown, labels, or extra commentary.",
  ].join(" ");

  let upstream: Response;
  try {
    upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": key,
        },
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
          generationConfig: {
            temperature: 0.1,
          },
        }),
      },
    );
  } catch {
    return json(502, { error: "Failed to reach the transcription service." }, origin);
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

  return json(200, { transcript }, origin);
});
