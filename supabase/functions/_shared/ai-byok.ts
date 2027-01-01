import { decryptApiKey, getAdminSupabase } from "./whatsapp-agent-crypto.ts";

export type AiProviderId = "gemini" | "openai" | "groq" | "nvidia" | "openrouter" | "custom";

export interface AiProviderPreset {
  id: AiProviderId;
  label: string;
  baseUrl: string;
  defaultModel: string;
  keyPlaceholder: string;
}

export const AI_PROVIDER_PRESETS: Record<AiProviderId, AiProviderPreset> = {
  gemini: {
    id: "gemini",
    label: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com",
    defaultModel: "gemini-3.5-flash-lite",
    keyPlaceholder: "AIza...",
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    keyPlaceholder: "sk-...",
  },
  groq: {
    id: "groq",
    label: "Groq (Fast Llama)",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
    keyPlaceholder: "gsk_...",
  },
  nvidia: {
    id: "nvidia",
    label: "NVIDIA NIM",
    baseUrl: "https://integrate.api.nvidia.com/v1",
    defaultModel: "meta/llama-3.3-70b-instruct",
    keyPlaceholder: "nvapi-...",
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter (Meta / Any)",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "meta-llama/llama-3.3-70b-instruct",
    keyPlaceholder: "sk-or-...",
  },
  custom: {
    id: "custom",
    label: "Custom (OpenAI-Compatible)",
    baseUrl: "",
    defaultModel: "",
    keyPlaceholder: "Enter API key...",
  },
};

export interface DecryptedUserAiConfig {
  provider: AiProviderId;
  model: string;
  baseUrl: string;
  apiKey: string;
  apiKeyLast4: string;
}

export function isValidProvider(v: string): v is AiProviderId {
  return v in AI_PROVIDER_PRESETS;
}

export function resolveBaseUrl(provider: AiProviderId, customBaseUrl: string): string {
  const raw = (provider === "custom" ? customBaseUrl : customBaseUrl || AI_PROVIDER_PRESETS[provider].baseUrl).trim();
  return raw.replace(/\/chat\/completions\/?$/i, "").replace(/\/+$/, "");
}

export function resolveModel(provider: AiProviderId, customModel: string): string {
  return (customModel.trim() || AI_PROVIDER_PRESETS[provider].defaultModel).trim();
}

export async function loadUserAiConfig(userId: string): Promise<DecryptedUserAiConfig | null> {
  try {
    const admin = getAdminSupabase();
    const { data, error } = await admin
      .from("user_ai_providers")
      .select("provider, model, base_url, encrypted_api_key, api_key_last4, enabled")
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !data || !data.enabled || !data.encrypted_api_key) return null;
    if (!isValidProvider(data.provider)) return null;
    const apiKey = await decryptApiKey(data.encrypted_api_key);
    return {
      provider: data.provider,
      model: resolveModel(data.provider, data.model || ""),
      baseUrl: resolveBaseUrl(data.provider, data.base_url || ""),
      apiKey,
      apiKeyLast4: data.api_key_last4 || "",
    };
  } catch (err) {
    console.error("Failed to load BYOK AI config:", err instanceof Error ? err.message : String(err));
    return null;
  }
}

export async function testAiProviderConnection(input: {
  provider: AiProviderId;
  apiKey: string;
  model: string;
  baseUrl: string;
}): Promise<{ ok: true; model: string } | { ok: false; error: string }> {
  const model = resolveModel(input.provider, input.model);
  const baseUrl = resolveBaseUrl(input.provider, input.baseUrl);
  if (!input.apiKey.trim()) return { ok: false, error: "API key is required." };
  if (!model) return { ok: false, error: "Model name is required for this provider." };
  if (input.provider === "custom" && !/^https:\/\/.+/i.test(baseUrl)) {
    return { ok: false, error: "Custom Base URL must start with https://." };
  }

  try {
    if (input.provider === "gemini") {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          signal: AbortSignal.timeout(45000),
          headers: { "Content-Type": "application/json", "x-goog-api-key": input.apiKey.trim() },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: "Reply with OK" }] }],
            generationConfig: { maxOutputTokens: 64 },
          }),
        },
      );
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        return { ok: false, error: err?.error?.message || `Gemini returned HTTP ${res.status}.` };
      }
      return { ok: true, model };
    }

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      signal: AbortSignal.timeout(45000),
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${input.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "Reply with OK" }],
        max_tokens: 32,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.error?.message || `Provider returned HTTP ${res.status}.` };
    }
    return { ok: true, model };
  } catch (e) {
    const isTimeout = e instanceof Error && (e.name === "TimeoutError" || /timed out/i.test(e.message));
    return {
      ok: false,
      error: isTimeout
        ? `Request timed out after 45s for model "${model}". Check your API key, model ID, or Supabase Edge Function logs.`
        : (e instanceof Error ? e.message : "Could not reach the provider endpoint."),
    };
  }
}
