import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, KeyRound, Loader2, ShieldCheck, Trash2 } from "lucide-react";
import { Badge, Button, Card, Input } from "@/components/ui/primitives";
import { Field, sel } from "@/components/ui/form";
import { cloudEnabled } from "@/lib/supabase";
import {
  AI_PROVIDER_PRESETS,
  deleteAiProvider,
  fetchAiProvider,
  saveAiProvider,
  testAiProvider,
  type AiProviderId,
} from "@/lib/aiProvider";

export function AiProviderSection() {
  const [loading, setLoading] = useState(cloudEnabled);
  const [configured, setConfigured] = useState(false);
  const [savedLast4, setSavedLast4] = useState("");
  const [provider, setProvider] = useState<AiProviderId>("gemini");
  const [model, setModel] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState<"test" | "save" | "delete" | null>(null);

  const preset = AI_PROVIDER_PRESETS.find((p) => p.id === provider) ?? AI_PROVIDER_PRESETS[0];

  useEffect(() => {
    if (!cloudEnabled) return;
    let alive = true;
    fetchAiProvider()
      .then((res) => {
        if (!alive) return;
        setConfigured(res.configured);
        setProvider(res.provider || "gemini");
        setModel(res.model || "");
        setBaseUrl(res.baseUrl || "");
        setSavedLast4(res.apiKeyLast4 || "");
      })
      .catch(() => {
        // Non-fatal if Edge Function isn't deployed yet
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const handleTest = async () => {
    setBusy("test");
    try {
      const res = await testAiProvider({
        provider,
        apiKey: apiKey.trim() || undefined,
        model: model.trim() || undefined,
        baseUrl: provider === "custom" ? baseUrl.trim() : undefined,
      });
      toast.success(`Connection works (${res.model})`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Test failed");
    } finally {
      setBusy(null);
    }
  };

  const handleSave = async () => {
    setBusy("save");
    try {
      const res = await saveAiProvider({
        provider,
        apiKey: apiKey.trim() || undefined,
        model: model.trim() || undefined,
        baseUrl: provider === "custom" ? baseUrl.trim() : undefined,
        enabled: true,
      });
      setConfigured(true);
      setSavedLast4(res.apiKeyLast4);
      setModel(res.model);
      setBaseUrl(res.baseUrl);
      setApiKey("");
      toast.success("Your AI API key is encrypted and saved.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save AI key");
    } finally {
      setBusy(null);
    }
  };

  const handleDelete = async () => {
    setBusy("delete");
    try {
      await deleteAiProvider();
      setConfigured(false);
      setSavedLast4("");
      setApiKey("");
      toast.success("Saved AI key removed.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not remove AI key");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card id="settings-ai-provider" className="scroll-mt-16 lg:scroll-mt-5 space-y-4 rounded-2xl p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <KeyRound className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-fg">AI Provider (Bring Your Own Key)</h2>
            <p className="mt-0.5 text-xs text-subtle">
              Use your own API key from Gemini, OpenAI, Groq, NVIDIA NIM, OpenRouter (Meta Llama), or any OpenAI-compatible provider.
            </p>
          </div>
        </div>
        {configured && (
          <Badge tone="success">
            <CheckCircle2 className="mr-1 h-3 w-3" />Active · ••••{savedLast4}
          </Badge>
        )}
      </div>

      {!cloudEnabled ? (
        <p className="rounded-xl border border-border bg-muted/40 p-3 text-xs text-subtle">
          Sign in with Supabase cloud mode to securely store your encrypted AI API key.
        </p>
      ) : loading ? (
        <div className="flex items-center gap-2 py-2 text-xs text-subtle">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />Loading AI provider settings…
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Provider">
              <select
                className={sel}
                value={provider}
                onChange={(e) => {
                  const next = e.target.value as AiProviderId;
                  setProvider(next);
                  const nextPreset = AI_PROVIDER_PRESETS.find((p) => p.id === next);
                  setModel(nextPreset?.defaultModel || "");
                }}
              >
                {AI_PROVIDER_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </Field>
            <Field label="Model name (optional)">
              <Input
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={preset.defaultModel || "e.g. meta/llama-3.3-70b-instruct"}
              />
            </Field>
          </div>

          {provider === "custom" && (
            <Field label="Custom Base URL (HTTPS)">
              <Input
                type="url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://api.example.com/v1"
              />
            </Field>
          )}

          <Field label={configured ? "API Key (leave blank to keep saved key)" : "API Key"}>
            <Input
              type="password"
              autoComplete="off"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={configured ? `Saved key ends in ••••${savedLast4}` : preset.keyPlaceholder}
            />
          </Field>

          <p className="flex items-center gap-1.5 text-xs text-subtle">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-primary" />
            {preset.hint} Keys are encrypted server-side (AES-GCM) and never stored in your browser.
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button type="button" variant="outline" size="sm" disabled={busy !== null} onClick={() => void handleTest()}>
              {busy === "test" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Test connection
            </Button>
            <Button type="button" variant="primary" size="sm" disabled={busy !== null} onClick={() => void handleSave()}>
              {busy === "save" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save API key
            </Button>
            {configured && (
              <Button type="button" variant="ghost" size="sm" className="text-danger hover:text-danger" disabled={busy !== null} onClick={() => void handleDelete()}>
                {busy === "delete" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                Remove
              </Button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
