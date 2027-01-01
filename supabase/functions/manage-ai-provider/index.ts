// Supabase Edge Function: manage per-user encrypted BYOK AI provider keys.
// Deploy: supabase functions deploy manage-ai-provider
// Uses existing WHATSAPP_AGENT_ENCRYPTION_KEY (or SUPABASE_SERVICE_ROLE_KEY) for AES-GCM encryption.
import {
  corsHeaders,
  encryptApiKey,
  getAdminSupabase,
  jsonResponse,
  maskApiKeyLast4,
  requireAuthUser,
} from "../_shared/whatsapp-agent-crypto.ts";
import {
  AI_PROVIDER_PRESETS,
  isValidProvider,
  loadUserAiConfig,
  resolveBaseUrl,
  resolveModel,
  testAiProviderConnection,
} from "../_shared/ai-byok.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(req.headers.get("origin") ?? "*") });
  }

  const user = await requireAuthUser(req);
  if (!user) return jsonResponse(401, { error: "Please sign in first." });

  const admin = getAdminSupabase();

  if (req.method === "GET") {
    const { data, error } = await admin
      .from("user_ai_providers")
      .select("provider, model, base_url, api_key_last4, enabled, updated_at")
      .eq("user_id", user.userId)
      .maybeSingle();

    if (error) return jsonResponse(500, { error: "Failed to load AI provider settings." });
    return jsonResponse(200, {
      configured: Boolean(data),
      provider: data?.provider ?? "gemini",
      model: data?.model ?? "",
      baseUrl: data?.base_url ?? "",
      apiKeyLast4: data?.api_key_last4 ?? "",
      enabled: data?.enabled ?? false,
      updatedAt: data?.updated_at ?? null,
    });
  }

  if (req.method !== "POST") return jsonResponse(405, { error: "Method not allowed." });

  let body: {
    action?: "save" | "test" | "delete";
    provider?: string;
    apiKey?: string;
    model?: string;
    baseUrl?: string;
    enabled?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    return jsonResponse(400, { error: "Invalid JSON body." });
  }

  const action = body.action;
  if (action === "delete") {
    const { error } = await admin.from("user_ai_providers").delete().eq("user_id", user.userId);
    if (error) return jsonResponse(500, { error: "Failed to remove AI provider." });
    return jsonResponse(200, { ok: true, configured: false });
  }

  const provider = typeof body.provider === "string" ? body.provider.trim().toLowerCase() : "";
  if (!isValidProvider(provider)) {
    return jsonResponse(400, { error: "Unsupported provider." });
  }

  const rawModel = typeof body.model === "string" ? body.model.trim().slice(0, 120) : "";
  const rawBaseUrl = typeof body.baseUrl === "string" ? body.baseUrl.trim().slice(0, 240) : "";
  const rawKey = typeof body.apiKey === "string" ? body.apiKey.trim().slice(0, 400) : "";

  if (provider === "custom" && rawBaseUrl && !/^https:\/\/.+/i.test(rawBaseUrl)) {
    return jsonResponse(400, { error: "Custom Base URL must start with https://." });
  }

  if (action === "test") {
    let keyToTest = rawKey;
    if (!keyToTest) {
      const saved = await loadUserAiConfig(user.userId);
      if (saved && saved.provider === provider) keyToTest = saved.apiKey;
    }
    if (!keyToTest) return jsonResponse(400, { error: "Enter an API key to test." });
    const result = await testAiProviderConnection({
      provider,
      apiKey: keyToTest,
      model: rawModel,
      baseUrl: rawBaseUrl,
    });
    if (!result.ok) return jsonResponse(400, { ok: false, error: result.error });
    return jsonResponse(200, { ok: true, model: result.model, provider });
  }

  if (action === "save") {
    let keyToSave = rawKey;
    if (!keyToSave) {
      const saved = await loadUserAiConfig(user.userId);
      if (saved && saved.provider === provider) {
        keyToSave = saved.apiKey;
      } else {
        return jsonResponse(400, { error: "Enter your API key before saving." });
      }
    }
    const model = resolveModel(provider, rawModel);
    const baseUrl = resolveBaseUrl(provider, rawBaseUrl);
    if (provider === "custom" && !/^https:\/\/.+/i.test(baseUrl)) {
      return jsonResponse(400, { error: "Custom Base URL must start with https://." });
    }
    if (provider === "custom" && !model) {
      return jsonResponse(400, { error: "Model name is required for a custom provider." });
    }

    const encrypted = await encryptApiKey(keyToSave);
    const last4 = maskApiKeyLast4(keyToSave);
    const enabled = body.enabled !== false;

    const { error } = await admin.from("user_ai_providers").upsert(
      {
        user_id: user.userId,
        provider,
        model: rawModel || AI_PROVIDER_PRESETS[provider].defaultModel,
        base_url: provider === "custom" ? baseUrl : "",
        encrypted_api_key: encrypted,
        api_key_last4: last4,
        enabled,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );

    if (error) return jsonResponse(500, { error: "Failed to save encrypted API key." });
    return jsonResponse(200, {
      ok: true,
      configured: true,
      provider,
      model: rawModel || AI_PROVIDER_PRESETS[provider].defaultModel,
      baseUrl: provider === "custom" ? baseUrl : "",
      apiKeyLast4: last4,
      enabled,
    });
  }

  return jsonResponse(400, { error: "Invalid action. Use save, test, or delete." });
});
