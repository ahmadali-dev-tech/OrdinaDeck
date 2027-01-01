import { supabase, SUPABASE_ANON } from "@/lib/supabase";

export type AiProviderId = "gemini" | "openai" | "groq" | "nvidia" | "openrouter" | "custom";

export interface AiProviderPreset {
  id: AiProviderId;
  label: string;
  defaultModel: string;
  keyPlaceholder: string;
  hint: string;
  supportsAudio: boolean;
}

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: "gemini",
    label: "Google Gemini",
    defaultModel: "gemini-3.5-flash-lite",
    keyPlaceholder: "AIza...",
    hint: "Supports AI commands, receipt scan, and audio transcription.",
    supportsAudio: true,
  },
  {
    id: "openai",
    label: "OpenAI",
    defaultModel: "gpt-4o-mini",
    keyPlaceholder: "sk-...",
    hint: "Supports AI commands, receipt vision scan (gpt-4o-mini), and Whisper audio transcription.",
    supportsAudio: true,
  },
  {
    id: "groq",
    label: "Groq (Fast Llama)",
    defaultModel: "llama-3.3-70b-versatile",
    keyPlaceholder: "gsk_...",
    hint: "Fast Llama commands & Whisper audio transcription (whisper-large-v3-turbo).",
    supportsAudio: true,
  },
  {
    id: "nvidia",
    label: "NVIDIA NIM",
    defaultModel: "meta/llama-3.3-70b-instruct",
    keyPlaceholder: "nvapi-...",
    hint: "AI commands & vision models (if supported by chosen model). Audio needs Gemini, OpenAI, or Groq.",
    supportsAudio: false,
  },
  {
    id: "openrouter",
    label: "OpenRouter (Meta / Any)",
    defaultModel: "meta-llama/llama-3.3-70b-instruct",
    keyPlaceholder: "sk-or-...",
    hint: "AI commands & vision models (if supported by chosen model). Audio needs Gemini, OpenAI, or Groq.",
    supportsAudio: false,
  },
  {
    id: "custom",
    label: "Custom (OpenAI-Compatible)",
    defaultModel: "",
    keyPlaceholder: "Enter API key...",
    hint: "Any HTTPS endpoint that implements /chat/completions.",
    supportsAudio: false,
  },
];

export interface AiProviderStatus {
  configured: boolean;
  provider: AiProviderId;
  model: string;
  baseUrl: string;
  apiKeyLast4: string;
  enabled: boolean;
  updatedAt: string | null;
}

function getEndpoint(): string {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, "");
  if (!url || !supabase) throw new Error("Cloud account (Supabase) is required for saved AI keys.");
  return `${url}/functions/v1/manage-ai-provider`;
}

async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (SUPABASE_ANON) headers.apikey = SUPABASE_ANON;
  const { data } = await supabase!.auth.getSession();
  if (data.session?.access_token) headers.Authorization = `Bearer ${data.session.access_token}`;
  return headers;
}

export async function fetchAiProvider(): Promise<AiProviderStatus> {
  const res = await fetch(getEndpoint(), { method: "GET", headers: await authHeaders() });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error || `Failed to load AI provider (${res.status}).`);
  return json as AiProviderStatus;
}

export async function testAiProvider(payload: {
  provider: AiProviderId;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
}): Promise<{ ok: true; model: string }> {
  const res = await fetch(getEndpoint(), {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ action: "test", ...payload }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) throw new Error(json?.error || "Connection test failed.");
  return { ok: true, model: String(json.model || "") };
}

export async function saveAiProvider(payload: {
  provider: AiProviderId;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  enabled?: boolean;
}): Promise<AiProviderStatus> {
  const res = await fetch(getEndpoint(), {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ action: "save", ...payload }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error || "Failed to save AI provider.");
  return {
    configured: true,
    provider: json.provider,
    model: json.model || "",
    baseUrl: json.baseUrl || "",
    apiKeyLast4: json.apiKeyLast4 || "",
    enabled: Boolean(json.enabled),
    updatedAt: new Date().toISOString(),
  };
}

export async function deleteAiProvider(): Promise<void> {
  const res = await fetch(getEndpoint(), {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ action: "delete" }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error || "Failed to remove AI provider.");
}
