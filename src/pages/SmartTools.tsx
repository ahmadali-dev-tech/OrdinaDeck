import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CalendarClock,
  CheckCircle2,
  FileCheck2,
  FileText,
  Lightbulb,
  Loader2,
  Mail,
  Mic,
  RotateCcw,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { Badge, Button, Card, Checkbox, Input } from "@/components/ui/primitives";
import { Field, sel, ta } from "@/components/ui/form";
import { useStore } from "@/store/store";
import { useExtras } from "@/lib/workspaceExtras";
import { calcFee, CURRENCIES } from "@/lib/fees";
import { money, cn } from "@/lib/utils";
import { buildQuoteShareUrl } from "@/lib/shareLink";
import { VOICE_LANGS, useVoice } from "@/lib/useVoice";
import { VoicePanel } from "@/components/ai/Voice";
import { supabase, SUPABASE_ANON } from "@/lib/supabase";
import {
  computeWeeklyCapacity,
  generateCoachTips,
  suggestProjectPrice,
  type Complexity,
  type ParsedMessageDraft,
} from "@/lib/smartAI";
import { extractDraft } from "@/lib/extractDraft";

type TabId = "email" | "coach" | "pricing" | "capacity";

const TABS: { id: TabId; label: string; icon: React.ElementType }[] = [
  { id: "email", label: "Email / Audio-to-Order", icon: Mail },
  { id: "coach", label: "Business Coach", icon: Lightbulb },
  { id: "pricing", label: "Pricing Assistant", icon: Calculator },
  { id: "capacity", label: "Capacity Planner", icon: CalendarClock },
];

const SAMPLE_EMAIL = `From: Sara Khan <sara@acme.co>
Subject: Redesign checkout page
Hi Ali, we need a clean redesign of our Shopify checkout flow. Budget is $450 USD via Direct transfer. Can you deliver by 2026-12-30? Urgent!`;

export default function SmartTools() {
  const { data, add } = useStore();
  const { extras, addQuote, addLead, setWeeklyCapacityHours, setOrderEstimatedHours } = useExtras();
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();

  const initialTab = params.get("tab") as TabId | null;
  const [tab, setTabState] = useState<TabId>(
    initialTab && TABS.some((t) => t.id === initialTab) ? initialTab : "email",
  );
  const setTab = (next: TabId) => {
    setTabState(next);
    setParams({ tab: next }, { replace: true });
  };

  const base = data.settings.currency;

  /* -------------------- 6. Email-to-Order state -------------------- */
  const [rawMsg, setRawMsg] = useState("");
  const [draft, setDraft] = useState<ParsedMessageDraft | null>(null);
  const [voiceLang, setVoiceLang] = useState("en-US");
  const voice = useVoice(voiceLang);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const [audioFile, setAudioFile] = useState<{ name: string; url: string; sizeMb: string; file: File } | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [transcribeError, setTranscribeError] = useState("");
  const [textFile, setTextFile] = useState("");
  const [dragging, setDragging] = useState(false);
  const [mode, setMode] = useState<"upload" | "record" | "paste">("upload");
  const [reading, setReading] = useState(false);
  const [aiNote, setAiNote] = useState("");
  const [usedAI, setUsedAI] = useState(false);
  const [confirmGaps, setConfirmGaps] = useState(false);
  const [created, setCreated] = useState<{ label: string; to: string } | null>(null);
  // Bumped by new requests and Clear, so late replies are ignored.
  const requestId = useRef(0);

  useEffect(() => {
    return () => {
      if (audioFile?.url) URL.revokeObjectURL(audioFile.url);
    };
  }, [audioFile]);

  const parseText = async (text: string, source: "text" | "voice" = "text") => {
    const clean = text.trim();
    if (!clean) return void toast.error("Add a message first");
    const id = ++requestId.current;
    setReading(true);
    setDraft(null);
    setCreated(null);
    setConfirmGaps(false);
    const result = await extractDraft(clean, data.settings, source);
    if (id !== requestId.current) return;
    setDraft(result.draft);
    setUsedAI(result.usedAI);
    setAiNote(result.note ?? "");
    setReading(false);
  };

  const handleParse = () => void parseText(rawMsg);

  const resetMessage = () => {
    requestId.current++;
    setReading(false);
    setDraft(null);
    setRawMsg("");
    clearAudioFile();
    voice.cancel();
  };

  const handleVoiceSubmit = (transcript: string) => {
    const next = rawMsg.trim() ? `${rawMsg.trim()}\n${transcript}` : transcript;
    setRawMsg(next);
    void parseText(next, "voice");
  };

  const clearAudioFile = () => {
    if (audioFile?.url) URL.revokeObjectURL(audioFile.url);
    setAudioFile(null);
    setTranscribeError("");
    setTextFile("");
    if (audioInputRef.current) audioInputRef.current.value = "";
  };

  const fileToBase64 = (file: File) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = typeof reader.result === "string" ? reader.result : "";
        const comma = res.indexOf(",");
        resolve(comma >= 0 ? res.slice(comma + 1) : res);
      };
      reader.onerror = () => reject(new Error("Could not read audio file."));
      reader.readAsDataURL(file);
    });

  const transcribeUploadedAudio = async (file: File) => {
    const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, "");
    if (!supabase || !supabaseUrl) {
      const msg = "Cloud transcription requires Supabase (VITE_SUPABASE_URL) and the transcribe-audio Edge Function.";
      setTranscribeError(msg);
      toast.error(msg);
      return;
    }
    const id = ++requestId.current;
    setTranscribing(true);
    setTranscribeError("");
    try {
      const audioBase64 = await fileToBase64(file);
      const { data: sess } = await supabase.auth.getSession();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (SUPABASE_ANON) headers.apikey = SUPABASE_ANON;
      if (sess.session?.access_token) headers.Authorization = `Bearer ${sess.session.access_token}`;

      const res = await fetch(`${supabaseUrl}/functions/v1/transcribe-audio`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          audioBase64,
          mimeType: file.type,
          fileName: file.name,
          language: voiceLang,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const detail =
          res.status === 404
            ? "transcribe-audio Edge Function is not deployed yet. Run: supabase functions deploy transcribe-audio"
            : json?.error || `Transcription failed (HTTP ${res.status}).`;
        throw new Error(detail);
      }
      const transcript = typeof json?.transcript === "string" ? json.transcript.trim() : "";
      if (!transcript) {
        throw new Error("No clear speech was detected in this audio file.");
      }
      const next = rawMsg.trim() ? `${rawMsg.trim()}\n${transcript}` : transcript;
      if (id !== requestId.current) return;
      setRawMsg(next);
      void parseText(next, "voice");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not transcribe this audio file.";
      setTranscribeError(msg);
      toast.error(msg);
    } finally {
      setTranscribing(false);
    }
  };

  const handleAudioUpload = (file: File | undefined) => {
    if (!file) return;
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const allowed = new Set(["mp3", "wav", "m4a", "ogg", "opus", "webm", "aac", "flac"]);
    if (!allowed.has(ext) && !file.type.startsWith("audio/")) {
      toast.error("Please choose a valid audio file (mp3, wav, m4a, ogg, opus, webm, aac, flac).");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("Audio file must be 10 MB or smaller.");
      return;
    }
    if (audioFile?.url) URL.revokeObjectURL(audioFile.url);
    const url = URL.createObjectURL(file);
    setAudioFile({ name: file.name, url, sizeMb: (file.size / (1024 * 1024)).toFixed(2), file });
    void transcribeUploadedAudio(file);
  };

  const handleTextUpload = async (file: File) => {
    if (file.size > 1024 * 1024) return toast.error("Text file must be 1 MB or smaller.");
    try {
      const text = (await file.text()).trim();
      if (!text) return toast.error("That text file is empty.");
      if (text.includes("\0")) return toast.error("That doesn't look like a plain text file.");
      clearAudioFile();
      setTextFile(file.name);
      setRawMsg(text);
      void parseText(text);
    } catch {
      toast.error("Could not read that file.");
    }
  };

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    if (transcribing) return toast.error("Wait for the current transcription to finish.");
    if (/\.(txt|md)$/i.test(file.name)) return void handleTextUpload(file);
    if (file.type.startsWith("audio/") || /\.(mp3|wav|m4a|ogg|opus|webm|aac|flac)$/i.test(file.name)) {
      setTextFile("");
      return handleAudioUpload(file);
    }
    toast.error("Use an audio file or a .txt / .md text file.");
  };

  const finish = (label: string, to: string) => {
    toast.success(label);
    resetMessage();
    setCreated({ label, to });
  };

  const commitDraft = () => {
    if (!draft) return;
    if (!draft.title.trim()) return toast.error("Title is required");
    if (draft.intent === "order" && (!draft.client.trim() || !(draft.amount > 0)) && !confirmGaps) return setConfirmGaps(true);
    if (draft.intent === "order") {
      const mp = data.settings.marketplaces.find((m) => m.name === draft.marketplace);
      const feePct = mp?.feePct ?? 0;
      const gross = Math.max(0, Number(draft.amount) || 0);
      const { fee, net } = calcFee(gross, feePct);
      add("orders", {
        title: draft.title.trim(),
        client: draft.client.trim(),
        marketplace: draft.marketplace,
        description: draft.notes,
        gross,
        currency: draft.currency,
        feePct,
        fee,
        net,
        orderDate: format(new Date(), "yyyy-MM-dd"),
        dueDate: draft.dueDate || undefined,
        delivery: "pending",
        payment: "unpaid",
        notes: "Created via Smart Tools",
      });
      finish(`Order "${draft.title}" created`, "/orders");
    } else if (draft.intent === "task") {
      add("tasks", {
        title: draft.title.trim(),
        kind: "work",
        due: draft.dueDate || undefined,
        priority: draft.priority,
        category: "Client",
        done: false,
        createdAt: new Date().toISOString(),
      });
      finish(`Task "${draft.title}" created`, "/tasks");
    } else {
      addLead({
        title: draft.title.trim(),
        client: draft.client.trim(),
        source: "Email",
        estimatedValue: Math.max(0, Number(draft.amount) || 0),
        currency: draft.currency,
        stage: "inquiry",
        notes: draft.notes,
      });
      finish(`Lead "${draft.title}" created`, "/leads");
    }
  };

  const knownClients = useMemo(
    () =>
      [...new Set(
        [
          ...data.orders.map((o) => o.client),
          ...Object.entries(extras.clientProfiles).map(([key, p]) => (p as { name?: string }).name || key),
        ]
          .map((n) => n?.trim())
          .filter((n): n is string => !!n),
      )],
    [data.orders, extras.clientProfiles],
  );
  // "ABC" and "ABC Ltd." are treated as the same client.
  const plain = (n: string) => n.toLowerCase().replace(/\b(ltd|limited|llc|inc|pvt|co)\b/g, "").replace(/[^\p{L}\p{N}]/gu, "");
  const similarClient =
    draft?.client && !knownClients.includes(draft.client.trim())
      ? knownClients.find((n) => plain(n) === plain(draft.client))
      : undefined;
  const missing = draft
    ? [
        !draft.title.trim() && "title",
        draft.intent !== "task" && !draft.client.trim() && "client",
        draft.intent !== "task" && !(draft.amount > 0) && "amount",
        !draft.dueDate && draft.intent !== "lead" && "due date",
      ].filter((m): m is string => !!m)
    : [];
  const gap = (name: string) => (missing.includes(name) ? "border-warn bg-warn/5" : "");
  const editDraft = (patch: Partial<ParsedMessageDraft>) => {
    setConfirmGaps(false);
    setDraft((d) => (d ? { ...d, ...patch } : d));
  };

  /* -------------------- 7. Weekly Business Coach -------------------- */
  const coachTips = useMemo(() => generateCoachTips(data, extras), [data, extras]);

  /* -------------------- 8. Pricing Assistant state -------------------- */
  const [priceTitle, setPriceTitle] = useState("");
  const [priceHours, setPriceHours] = useState("10");
  const [priceRate, setPriceRate] = useState(() => localStorage.getItem("ordinadeck:hourly-rate") || "50");
  const [priceComplexity, setPriceComplexity] = useState<Complexity>("standard");
  const [priceMp, setPriceMp] = useState(data.settings.marketplaces[0]?.name ?? "Direct");
  const [priceRush, setPriceRush] = useState(false);

  const selectedFeePct = data.settings.marketplaces.find((m) => m.name === priceMp)?.feePct ?? 0;
  const priceResult = useMemo(
    () =>
      suggestProjectPrice(
        {
          title: priceTitle,
          estimatedHours: Number(priceHours) || 1,
          hourlyRate: Number(priceRate) || 1,
          complexity: priceComplexity,
          marketplaceFeePct: selectedFeePct,
          rush: priceRush,
        },
        data,
        extras,
      ),
    [priceTitle, priceHours, priceRate, priceComplexity, selectedFeePct, priceRush, data, extras],
  );

  const createQuoteFromPrice = (amount: number, tier: string) => {
    localStorage.setItem("ordinadeck:hourly-rate", priceRate);
    const title = priceTitle.trim() || "Custom Project Proposal";
    const created = addQuote({
      title,
      client: "",
      marketplace: priceMp,
      scope: `${tier} estimate (${priceHours} hrs, ${priceComplexity}${priceRush ? ", rush delivery" : ""}).`,
      gross: amount,
      currency: base,
      feePct: selectedFeePct,
      status: "draft",
      notes: priceResult.reasoning,
    });
    const url = buildQuoteShareUrl(created, data.settings.name);
    void navigator.clipboard?.writeText(url);
    toast.success(`Quote (${money(amount, base)}) created & portal link copied!`);
    nav("/quotes");
  };

  /* -------------------- 9. Capacity Planner -------------------- */
  const capacity = useMemo(() => computeWeeklyCapacity(data, extras), [data, extras]);

  const actions = (
    <>
              {(rawMsg || audioFile || textFile) && (
                <Button size="sm" variant="ghost" aria-label="Clear message" title="Clear message" onClick={resetMessage}>
                  <X className="h-3.5 w-3.5" />
                </Button>
              )}
              <Button size="sm" variant="primary" onClick={handleParse} disabled={reading || transcribing || !rawMsg.trim()}>
                <Sparkles className="h-4 w-4" />Create draft
              </Button>
    </>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-subtle">Smart helpers to turn messages into work, coach your margins, price accurately, and prevent overbooking.</p>
        <div className="flex max-w-full gap-1.5 overflow-x-auto whitespace-nowrap rounded-xl border border-border bg-surface p-1">
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                  tab === t.id ? "bg-primary-soft text-primary" : "text-subtle hover:bg-muted hover:text-fg",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 6. EMAIL-TO-ORDER */}
      {tab === "email" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">1. Add a message</h2>
              <button
                type="button"
                className="text-xs font-medium text-primary hover:underline"
                onClick={() => { setRawMsg(SAMPLE_EMAIL); setMode("paste"); }}
              >
                Load sample
              </button>
            </div>

            <div role="tablist" aria-label="How to add a message" className="grid grid-cols-3 gap-1 rounded-xl border border-border p-1">
              {([["upload", "Upload file"], ["record", "Record voice"], ["paste", "Paste text"]] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={mode === id}
                  onClick={() => { voice.cancel(); setMode(id); }}
                  className={cn("rounded-lg px-2 py-1.5 text-xs font-medium", mode === id ? "bg-primary-soft text-primary" : "text-subtle hover:bg-muted")}
                >
                  {label}
                </button>
              ))}
            </div>

            {mode === "record" && (
            <div className="flex items-center gap-2">
              <select
                aria-label="Voice language"
                value={voiceLang}
                onChange={(e) => setVoiceLang(e.target.value)}
                disabled={voice.state === "recording"}
                className={cn(sel, "h-8 w-28 min-w-0 shrink px-2 text-xs")}
              >
                {VOICE_LANGS.map((l) => (
                  <option key={l.code} value={l.code}>{l.label}</option>
                ))}
              </select>
              <Button
                type="button"
                size="sm"
                className="shrink-0 whitespace-nowrap"
                variant="outline"
                disabled={!voice.supported || voice.state === "recording" || voice.state === "requesting"}
                onClick={() => voice.start()}
                title={voice.supported ? "Record a voice note to transcribe into an order" : "Voice input isn't supported in this browser. Use Chrome, Edge, or Safari."}
              >
                <Mic className="h-3.5 w-3.5" />Record
              </Button>
              <div className="ml-auto flex shrink-0 items-center gap-1">{actions}</div>
            </div>
            )}

            <input
              ref={audioInputRef}
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.ogg,.opus,.webm,.aac,.flac,.txt,.md"
              className="hidden"
              onChange={(e) => {
                handleFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {mode === "upload" && (
            <button
              type="button"
              onClick={() => audioInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                if (e.dataTransfer.files.length > 1) toast.info("One file at a time. Using the first one.");
                handleFile(e.dataTransfer.files[0]);
              }}
              className={cn(
                "flex w-full flex-col items-center gap-1 rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors",
                dragging ? "border-primary bg-primary-soft" : "border-border hover:border-primary hover:bg-muted/40",
              )}
            >
              <Upload className="mb-1 h-8 w-8 text-primary" />
              <span className="text-sm font-semibold">Drag and drop your file here</span>
              <span className="text-xs font-medium text-primary">or click to browse</span>
              <span className="text-[12px] text-subtle">Audio (mp3, wav, m4a, ogg, opus, webm, aac, flac) up to 10 MB</span>
              <span className="text-[12px] text-subtle">Text (txt, md) up to 1 MB</span>
            </button>
            )}

            {textFile && (
              <p className="flex items-center gap-1.5 rounded-xl border border-border bg-muted/30 p-3 text-xs font-medium">
                <FileText className="h-3.5 w-3.5 shrink-0 text-primary" />
                <span className="truncate">{textFile}</span>
              </p>
            )}

            {voice.state !== "idle" && (
              <div className="overflow-hidden rounded-xl border border-border bg-surface">
                <VoicePanel v={voice} lang={voiceLang} onSubmit={handleVoiceSubmit} />
              </div>
            )}

            {audioFile && (
              <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium">{audioFile.name} ({audioFile.sizeMb} MB)</span>
                  <button
                    type="button"
                    aria-label="Remove audio file"
                    onClick={clearAudioFile}
                    className="rounded p-1 text-subtle hover:bg-muted hover:text-fg"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <audio controls src={audioFile.url} className="h-9 w-full" aria-label="Uploaded voice note playback" />
                {transcribing && (
                  <p className="flex items-center gap-1.5 text-xs text-primary">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Transcribing audio automatically…
                  </p>
                )}
                {!transcribing && transcribeError && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger/30 bg-danger/5 px-2.5 py-2 text-[12px] text-danger">
                    <span className="flex-1">{transcribeError}</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void transcribeUploadedAudio(audioFile.file)}
                    >
                      <RotateCcw className="h-3 w-3" />Retry
                    </Button>
                  </div>
                )}
                {!transcribing && !transcribeError && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-subtle">
                    <span>Transcript auto-filled below. Edit if needed before saving.</span>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                      onClick={() => void transcribeUploadedAudio(audioFile.file)}
                    >
                      <RotateCcw className="h-3 w-3" />Re-transcribe
                    </button>
                  </div>
                )}
              </div>
            )}

            {(mode === "paste" || rawMsg) && (
            <textarea
              rows={8}
              aria-label="Message or transcript"
              className={ta}
              placeholder="Paste any client email, WhatsApp message, or voice note transcript here…"
              value={rawMsg}
              onChange={(e) => setRawMsg(e.target.value)}
            />
            )}
            {mode !== "record" && <div className="flex justify-end gap-2">{actions}</div>}
          </Card>

          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">2. Check the details</h2>
              {draft && (
                <Badge tone={missing.length ? "warn" : "success"}>
                  {missing.length ? `${missing.length} missing` : "All filled"}
                </Badge>
              )}
            </div>

            {!draft ? (
              <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border p-6 text-center text-xs text-subtle" aria-live="polite">
                {reading ? (
                  <><Loader2 className="h-6 w-6 animate-spin text-primary" />Reading your message…</>
                ) : created ? (
                  <>
                    <CheckCircle2 className="h-8 w-8 text-success" />
                    <strong className="text-sm text-fg">{created.label}</strong>
                    <Link to={created.to} className="font-medium text-primary hover:underline">View {created.to.slice(1, -1)}</Link>
                    <span>Add another message to keep going.</span>
                  </>
                ) : (
                  <><Mail className="h-8 w-8 opacity-50" />Add a message and your draft will appear here.</>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {(!usedAI || aiNote) && (
                  <p className="rounded-lg border border-warn/40 bg-warn/5 px-3 py-2 text-xs">
                    {aiNote || "AI reading wasn't available, so basic rules filled this in. Check each field."}
                  </p>
                )}
                {missing.length > 0 && <p className="text-xs text-subtle">Missing: {missing.join(", ")}</p>}
                <div className="grid grid-cols-3 gap-2">
                  {(["order", "task", "lead"] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => editDraft({ intent: k })}
                      className={cn(
                        "rounded-lg border px-2 py-1.5 text-xs font-semibold capitalize",
                        draft.intent === k ? "border-primary bg-primary-soft text-primary" : "border-border text-subtle hover:bg-muted",
                      )}
                    >
                      {k}
                    </button>
                  ))}
                </div>
                <Field label="Title">
                  <Input className={gap("title")} value={draft.title} onChange={(e) => editDraft({ title: e.target.value })} />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Client">
                    <Input className={gap("client")} value={draft.client} list="known-clients" onChange={(e) => editDraft({ client: e.target.value })} />
                    <datalist id="known-clients">{knownClients.map((n) => <option key={n} value={n} />)}</datalist>
                    {similarClient && (
                      <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => editDraft({ client: similarClient })}>
                        Use existing client “{similarClient}”
                      </button>
                    )}
                  </Field>
                  <Field label="Due date">
                    <Input className={gap("due date")} type="date" value={draft.dueDate || ""} onChange={(e) => editDraft({ dueDate: e.target.value || undefined })} />
                  </Field>
                </div>
                {draft.intent !== "task" ? (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field label="Amount">
                      <Input className={gap("amount")} type="number" min="0" step="0.01" value={draft.amount || ""} onChange={(e) => editDraft({ amount: Number(e.target.value) || 0 })} />
                    </Field>
                    <Field label="Currency">
                      <select className={sel} value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value })}>
                        {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
                      </select>
                    </Field>
                    <Field label="Marketplace">
                      <Input value={draft.marketplace} onChange={(e) => setDraft({ ...draft, marketplace: e.target.value })} />
                    </Field>
                  </div>
                ) : (
                  <Field label="Priority">
                    <select className={sel} value={draft.priority} onChange={(e) => setDraft({ ...draft, priority: e.target.value as ParsedMessageDraft["priority"] })}>
                      <option value="low">low</option>
                      <option value="medium">medium</option>
                      <option value="high">high</option>
                    </select>
                  </Field>
                )}
                {draft.intent !== "task" && (
                  <Field label="Description">
                    <textarea rows={3} className={ta} value={draft.notes} onChange={(e) => editDraft({ notes: e.target.value })} />
                  </Field>
                )}
                {confirmGaps && (
                  <p role="alert" className="rounded-lg border border-warn/40 bg-warn/5 px-3 py-2 text-xs">
                    This order has no {missing.filter((m) => m === "client" || m === "amount").join(" or ")}. Fill it in, or create it anyway.
                  </p>
                )}
                <p className="text-sm font-semibold">3. Create</p>
                <Button variant="primary" size="sm" className="w-full" onClick={commitDraft}>
                  <CheckCircle2 className="h-4 w-4" />
                  Create {draft.intent}{confirmGaps ? " anyway" : ""}
                </Button>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* 7. WEEKLY BUSINESS COACH */}
      {tab === "coach" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-subtle">Actionable weekly advice computed live from your orders, fees, revisions, subcontractors, and capacity.</p>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                const prompt = `Here are my weekly business coach insights:\n${coachTips.map((t, i) => `${i + 1}. ${t.title} (${t.badge}): ${t.detail}`).join("\n")}\nGive me a focused 3-step action plan for this week.`;
                nav("/assistant", { state: { prompt } });
              }}
            >
              <Sparkles className="h-4 w-4" />Ask AI for 3-step plan
            </Button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {coachTips.map((tip) => (
              <Card
                key={tip.id}
                className={cn(
                  "flex flex-col justify-between p-5 space-y-3",
                  tip.severity === "risk" && "border-danger/40 bg-danger/5",
                  tip.severity === "warn" && "border-warn/40 bg-warn/5",
                )}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold">{tip.title}</h3>
                    <Badge tone={tip.severity === "risk" ? "danger" : tip.severity === "warn" ? "warn" : tip.severity === "win" ? "success" : "primary"}>
                      {tip.badge}
                    </Badge>
                  </div>
                  <p className="text-xs leading-relaxed text-subtle">{tip.detail}</p>
                </div>
                <div className="pt-1">
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-primary" onClick={() => nav(tip.actionTo)}>
                    {tip.actionLabel} <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* 8. PRICING ASSISTANT */}
      {tab === "pricing" && (
        <div className="grid gap-4 lg:grid-cols-5">
          <Card className="p-5 space-y-3 lg:col-span-2">
            <h2 className="text-sm font-semibold">Project inputs</h2>
            <Field label="Project title / keywords">
              <Input placeholder="e.g. Shopify Landing Page" value={priceTitle} onChange={(e) => setPriceTitle(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Estimated hours">
                <Input type="number" min="1" step="0.5" value={priceHours} onChange={(e) => setPriceHours(e.target.value)} />
              </Field>
              <Field label={`Target rate (${base}/hr)`}>
                <Input type="number" min="1" step="1" value={priceRate} onChange={(e) => setPriceRate(e.target.value)} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Complexity">
                <select className={sel} value={priceComplexity} onChange={(e) => setPriceComplexity(e.target.value as Complexity)}>
                  <option value="simple">Simple (0.9×)</option>
                  <option value="standard">Standard (1.0×)</option>
                  <option value="complex">Complex (1.35×)</option>
                </select>
              </Field>
              <Field label="Marketplace">
                <select className={sel} value={priceMp} onChange={(e) => setPriceMp(e.target.value)}>
                  {data.settings.marketplaces.map((m) => (
                    <option key={m.name} value={m.name}>{m.name} ({m.feePct}% fee)</option>
                  ))}
                </select>
              </Field>
            </div>
            <Checkbox label="Rush delivery (+25% urgency fee)" checked={priceRush} onChange={(e) => setPriceRush(e.target.checked)} />
          </Card>

          <Card className="p-5 space-y-4 lg:col-span-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Suggested pricing ({base})</h2>
              <Badge tone="primary">{selectedFeePct}% fee grossed up</Badge>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { label: "Budget", amt: priceResult.budget, cls: "border-border" },
                { label: "Recommended", amt: priceResult.recommended, cls: "border-primary bg-primary-soft/30" },
                { label: "Premium", amt: priceResult.premium, cls: "border-success/40 bg-success/5" },
              ].map((tier) => (
                <div key={tier.label} className={cn("rounded-xl border p-4 space-y-2", tier.cls)}>
                  <p className="text-xs font-medium text-subtle">{tier.label}</p>
                  <p className="text-2xl font-bold">{money(tier.amt, base)}</p>
                  <p className="text-[12px] text-subtle">
                    Keep ~{money(Math.round(tier.amt * (1 - selectedFeePct / 100)), base)} after fee
                  </p>
                  <Button
                    size="sm"
                    variant={tier.label === "Recommended" ? "primary" : "outline"}
                    className="w-full"
                    onClick={() => createQuoteFromPrice(tier.amt, tier.label)}
                  >
                    <FileCheck2 className="h-3.5 w-3.5" />Create Quote
                  </Button>
                </div>
              ))}
            </div>
            <p className="rounded-lg bg-muted/40 p-3 text-xs leading-relaxed text-subtle">{priceResult.reasoning}</p>
            {priceResult.similarOrders.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-subtle">Similar past orders matched</p>
                <ul className="divide-y rounded-lg border text-xs">
                  {priceResult.similarOrders.map((o) => (
                    <li key={o.id} className="flex items-center justify-between px-3 py-2">
                      <span className="font-medium">{o.title} <span className="text-subtle">· {o.client || "Client"}</span></span>
                      <span className="font-semibold text-success">{money(o.gross, o.currency)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* 9. CAPACITY PLANNER */}
      {tab === "capacity" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-4">
              <p className="text-xs text-subtle">Weekly capacity</p>
              <div className="mt-1 flex items-center gap-2">
                <Input
                  type="number"
                  min={1}
                  max={120}
                  className="h-8 w-20 font-semibold"
                  value={extras.weeklyCapacityHours}
                  onChange={(e) => setWeeklyCapacityHours(Number(e.target.value) || 40)}
                />
                <span className="text-xs text-subtle">hrs / week</span>
              </div>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-subtle">Booked (remaining)</p>
              <p className="mt-1 text-xl font-semibold text-primary">{capacity.remainingBookedHours.toFixed(1)} hrs</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-subtle">Logged this week</p>
              <p className="mt-1 text-xl font-semibold">{capacity.loggedThisWeek.toFixed(1)} hrs</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-subtle">{capacity.freeHours >= 0 ? "Available left" : "Overbooked by"}</p>
              <p className={cn("mt-1 text-xl font-semibold", capacity.freeHours < 0 ? "text-danger" : "text-success")}>
                {Math.abs(capacity.freeHours).toFixed(1)} hrs
              </p>
            </Card>
          </div>

          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold">Weekly utilization</span>
              <span className={cn("font-bold", capacity.utilizationPct > 100 ? "text-danger" : capacity.utilizationPct >= 80 ? "text-warn" : "text-success")}>
                {capacity.utilizationPct}%
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-border">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  capacity.utilizationPct > 100 ? "bg-danger" : capacity.utilizationPct >= 80 ? "bg-warn" : "bg-success",
                )}
                style={{ width: `${Math.min(100, capacity.utilizationPct)}%` }}
              />
            </div>
            {capacity.utilizationPct > 100 && (
              <div className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Overbooking warning: you are booked {Math.abs(capacity.freeHours).toFixed(1)} hours over your weekly capacity. Consider delegating to a subcontractor or extending deadlines.
              </div>
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-semibold">Active &amp; pending orders workload</h2>
            {capacity.activeItems.length === 0 ? (
              <p className="py-6 text-center text-xs text-subtle">No active or pending orders right now — your schedule is wide open!</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-subtle">
                    <tr>
                      <th className="pb-2 pr-4 font-medium">Order</th>
                      <th className="pb-2 pr-4 font-medium">Due</th>
                      <th className="pb-2 pr-4 font-medium">Est. hours</th>
                      <th className="pb-2 pr-4 font-medium">Logged</th>
                      <th className="pb-2 text-right font-medium">Remaining</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {capacity.activeItems.map(({ order, estimatedHours, loggedHours, remainingHours, dueSoon }) => (
                      <tr key={order.id}>
                        <td className="py-2.5 pr-4">
                          <p className="font-medium">{order.title}</p>
                          <p className="text-xs text-subtle">{order.client || "Client"}</p>
                        </td>
                        <td className="pr-4 text-xs">
                          {order.dueDate ? (
                            <Badge tone={dueSoon ? "warn" : "muted"}>{order.dueDate}</Badge>
                          ) : "—"}
                        </td>
                        <td className="pr-4">
                          <Input
                            type="number"
                            min={0}
                            step={0.5}
                            className="h-8 w-20 text-xs"
                            value={estimatedHours}
                            onChange={(e) => setOrderEstimatedHours(order.id, Number(e.target.value) || 0)}
                          />
                        </td>
                        <td className="pr-4 text-xs text-subtle">{loggedHours.toFixed(1)} hrs</td>
                        <td className="text-right font-semibold text-primary">{remainingHours.toFixed(1)} hrs</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
