import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowUpRight,
  Bot,
  Briefcase,
  CheckCircle2,
  CreditCard,
  Loader2,
  Mic,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  TrendingUp,
  UserRound,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { ProposalCard, QueryCard } from "@/components/ai/Cards";
import { VoiceButton, VoicePanel } from "@/components/ai/Voice";
import { useVoice } from "@/lib/useVoice";
import { askAI, buildContext } from "@/ai/api";
import { commit, normalize, validate } from "@/ai/records";
import { runQuery } from "@/ai/query";
import type { ChatMsg, Fields } from "@/ai/types";
import { cn, uid } from "@/lib/utils";
import { useStore } from "@/store/store";
import { useExtras } from "@/lib/workspaceExtras";
import { buildWeeklyDigest } from "@/lib/digest";
import { cloudEnabled } from "@/lib/supabase";
import { createChatSync } from "@/lib/chatSync";

const KEY = "ordinadeck:ai-chat";
const EXAMPLES: { tag: string; prompt: string; icon: React.ElementType }[] = [
  { tag: "New Order", prompt: "Create a Fiverr logo design order for $250, due Friday.", icon: Briefcase },
  { tag: "Income", prompt: "Add $150 income from Upwork.", icon: TrendingUp },
  { tag: "Subscription", prompt: "Renewed Figma subscription for $15 per month.", icon: CreditCard },
  { tag: "Reminder", prompt: "Remind me to submit the client project tomorrow.", icon: CheckCircle2 },
  { tag: "Analytics", prompt: "How much profit did I make this week?", icon: Wallet },
  {
    tag: "Multi-Action",
    prompt: "Received $500 from Upwork for website development, renewed Figma for $15, and remind me to submit the project tomorrow.",
    icon: Sparkles,
  },
];
const load = (): ChatMsg[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
};

export default function Assistant() {
  const store = useStore();
  const { data, setSettings } = store;
  const { extras, updateClientProfile } = useExtras();
  const lang = data.settings.voiceLang || "en-US";
  const v = useVoice(lang);
  const [msgs, setMsgs] = useState<ChatMsg[]>(cloudEnabled ? [] : load);
  const [loaded, setLoaded] = useState(!cloudEnabled);
  const [sync] = useState(() =>
    cloudEnabled ? createChatSync((m) => toast.error("Couldn't save chat history: " + m)) : null,
  );
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();
  const end = useRef<HTMLDivElement>(null);
  const sent = useRef(false);
  const ref = useRef({ msgs, data });
  ref.current = { msgs, data };

  useEffect(() => {
    if (!sync) return;
    sync
      .load()
      .then((m) => setMsgs((cur) => [...m, ...cur.filter((c) => !m.some((x) => x.id === c.id))]))
      .catch((e: Error) => toast.error("Couldn't load chat history: " + e.message))
      .finally(() => setLoaded(true));
  }, [sync]);

  useEffect(() => {
    if (sync) {
      if (loaded) sync.sync(msgs);
    } else {
      localStorage.setItem(KEY, JSON.stringify(msgs.slice(-40)));
    }
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, loaded]); // eslint-disable-line

  const send = useCallback(
    async (raw: string, source: "text" | "voice" = "text") => {
      const content = raw.trim();
      if (!content || busy) return;
      const { msgs: prev, data: d } = ref.current;
      const history = [...prev, { id: "", role: "user" as const, text: content }].slice(-12).map((m) => ({
        role: m.role,
        content:
          m.role === "assistant"
            ? [
                m.text,
                ...(m.proposals ?? []).map((p) => `[Proposed ${p.type}: ${p.summary} (${p.status})]`),
                m.error ? "[error]" : "",
              ]
                .filter(Boolean)
                .join("\n") || "(no reply)"
            : m.text,
      }));
      setMsgs((m) => [...m, { id: uid(), ts: Date.now(), role: "user", text: content, voice: source === "voice" }]);
      setText("");
      setBusy(true);
      try {
        const r = await askAI(
          history,
          buildContext(
            d.settings.currency,
            d.settings.marketplaces.map((x) => x.name),
            source,
          ),
        );
        const proposals = r.records.map((x) => normalize(x, ref.current.data));
        const queries = r.queries.map((q) => runQuery(ref.current.data, q.metric, q.period));
        const reply =
          r.reply ||
          (proposals.length || queries.length
            ? ""
            : "I couldn't find anything to act on. Try describing an order, payment, expense, subscription, client or task.");
        setMsgs((m) => [...m, { id: uid(), ts: Date.now(), role: "assistant", text: reply, proposals, queries }]);
      } catch (e) {
        setMsgs((m) => [
          ...m,
          { id: uid(), ts: Date.now(), role: "assistant", text: "", error: (e as Error).message, retry: content },
        ]);
      } finally {
        setBusy(false);
      }
    },
    [busy],
  );

  useEffect(() => {
    const st = loc.state as { prompt?: string; source?: "voice" } | null;
    if (st?.prompt && !sent.current) {
      sent.current = true;
      nav(loc.pathname, { replace: true, state: null });
      send(st.prompt, st.source);
    }
  }, []); // eslint-disable-line

  const patch = (mid: string, pid: string, f: Partial<ChatMsg["proposals"] extends (infer P)[] | undefined ? P : never>) =>
    setMsgs((all) =>
      all.map((m) => (m.id === mid ? { ...m, proposals: m.proposals?.map((p) => (p.id === pid ? { ...p, ...f } : p)) } : m)),
    );

  function confirm(mid: string, pid: string) {
    const p = ref.current.msgs.find((m) => m.id === mid)?.proposals?.find((x) => x.id === pid);
    if (!p || p.status !== "pending" || Object.keys(validate(p, ref.current.data)).length) return;
    try {
      toast.success(commit(p, ref.current.data, store as never, updateClientProfile));
      patch(mid, pid, { status: "saved" });
    } catch (e) {
      toast.error("Couldn't save: " + (e as Error).message);
    }
  }

  function confirmAll(m: ChatMsg) {
    const ok = (m.proposals ?? []).filter(
      (p) => p.status === "pending" && !p.ambiguity && !Object.keys(validate(p, ref.current.data)).length,
    );
    ok.forEach((p) => confirm(m.id, p.id));
  }

  const lastId = [...msgs].reverse().find((m) => m.role === "assistant")?.id;

  return (
    <div className="mx-auto flex h-[calc(100vh-7.5rem)] min-h-[520px] max-w-4xl flex-col overflow-hidden rounded-3xl border border-border/80 bg-surface shadow-sm">
      {/* Header Banner */}
      <div className="relative shrink-0 overflow-hidden bg-[#111827] px-5 py-4 text-white sm:px-6">
        <div className="pointer-events-none absolute -right-10 -top-16 h-44 w-44 rounded-full bg-cyan-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-16 left-1/3 h-40 w-40 rounded-full bg-teal-500/15 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-400 to-cyan-500 text-slate-950 shadow-md">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight sm:text-lg">AI Command Center</h1>
                <span className="rounded-full border border-white/15 bg-white/[.08] px-2 py-0.5 text-[10px] font-semibold text-cyan-200">
                  EN · اردو · Roman
                </span>
              </div>
              <p className="text-xs text-slate-300">
                Type or speak naturally—every record is previewed before saving.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => send(buildWeeklyDigest(data, extras).prompt)}
              className="border-white/15 bg-white/[.07] text-xs text-white hover:bg-white/[.14] hover:text-white"
            >
              <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
              Weekly Digest
            </Button>
            {msgs.length > 0 && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  if (confirm_("Clear this conversation?")) {
                    sync?.clear();
                    setMsgs([]);
                  }
                }}
                className="text-xs text-slate-300 hover:bg-white/[.08] hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Chat Stream */}
      <div className="flex-1 space-y-5 overflow-y-auto bg-gradient-to-b from-muted/20 to-surface p-4 sm:p-6" aria-live="polite">
        {msgs.length === 0 && (
          <div className="mx-auto max-w-2xl pt-4">
            <div className="mb-6 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
                <Bot className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-bold tracking-tight">What happened in your business today?</h2>
              <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-subtle">
                Log orders, income, expenses, subscriptions, or ask for live profit &amp; task summaries.
              </p>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {EXAMPLES.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.prompt}
                    type="button"
                    onClick={() => send(item.prompt)}
                    className="group flex items-start justify-between gap-3 rounded-2xl border border-border/80 bg-surface p-3.5 text-left transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm"
                  >
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-primary">{item.tag}</span>
                        <p className="mt-0.5 text-xs leading-relaxed text-fg">{item.prompt}</p>
                      </div>
                    </div>
                    <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-subtle opacity-0 transition-opacity group-hover:opacity-100" />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {msgs.map((m) => {
          const pending = (m.proposals ?? []).filter((p) => p.status === "pending");
          const ready = pending.filter((p) => !p.ambiguity && !Object.keys(validate(p, data)).length);
          const isUser = m.role === "user";

          return (
            <div key={m.id} className={cn("flex gap-3", isUser ? "justify-end" : "justify-start")}>
              {!isUser && (
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                  <Bot className="h-4 w-4" />
                </div>
              )}

              <div
                className={cn(
                  "space-y-2.5",
                  isUser
                    ? "max-w-[82%] rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-primary-fg shadow-sm"
                    : "min-w-0 flex-1 space-y-3",
                )}
              >
                {m.text && (
                  <div
                    className={cn(
                      !isUser && "inline-block max-w-full rounded-2xl rounded-tl-sm border border-border/70 bg-surface px-4 py-2.5 shadow-xs",
                    )}
                  >
                    <p dir="auto" className={cn("whitespace-pre-wrap text-sm leading-relaxed", !isUser && "text-fg")}>
                      {m.voice && <Mic className="mr-1.5 inline h-3.5 w-3.5 opacity-75" aria-label="Voice command" />}
                      {m.text}
                    </p>
                  </div>
                )}

                {m.error && (
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-danger/30 bg-danger/10 px-4 py-2.5 text-sm text-danger"
                    role="alert"
                  >
                    <span>{m.error}</span>
                    {m.retry && m.id === lastId && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          setMsgs((a) => a.filter((x) => x.id !== m.id));
                          send(m.retry!);
                        }}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Retry
                      </Button>
                    )}
                  </div>
                )}

                {m.queries?.length ? (
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {m.queries.map((q, i) => (
                      <QueryCard key={i} q={q} />
                    ))}
                  </div>
                ) : null}

                {m.proposals?.map((p) => (
                  <ProposalCard
                    key={p.id}
                    p={p}
                    data={data}
                    onChange={(f: Fields) => patch(m.id, p.id, { fields: f })}
                    onConfirm={() => confirm(m.id, p.id)}
                    onCancel={() => patch(m.id, p.id, { status: "cancelled" })}
                  />
                ))}

                {pending.length > 1 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border/80 bg-muted/40 px-4 py-2.5 text-xs">
                    <span className="text-subtle">
                      {ready.length} of {pending.length} ready
                      {ready.length < pending.length && " (flagged or incomplete cards need individual review)"}
                    </span>
                    <Button size="sm" variant="primary" disabled={!ready.length} onClick={() => confirmAll(m)}>
                      Confirm all valid ({ready.length})
                    </Button>
                  </div>
                )}
              </div>

              {isUser && (
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-muted text-subtle">
                  <UserRound className="h-4 w-4" />
                </div>
              )}
            </div>
          );
        })}

        {busy && (
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <Loader2 className="h-4 w-4 animate-spin" />
            </div>
            <div className="rounded-2xl rounded-tl-sm border border-border/70 bg-surface px-4 py-2.5 text-xs font-medium text-subtle">
              Analyzing your command…
            </div>
          </div>
        )}
        <div ref={end} />
      </div>

      {/* Composer */}
      {v.state !== "idle" ? (
        <div className="border-t border-border/80 bg-surface p-3">
          <VoicePanel v={v} lang={lang} onSubmit={(t) => send(t, "voice")} />
        </div>
      ) : (
        <div className="shrink-0 border-t border-border/80 bg-surface p-3 sm:p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(text);
            }}
            className="flex items-end gap-2 rounded-2xl border border-border bg-muted/30 p-2 focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/15"
          >
            <textarea
              value={text}
              rows={1}
              maxLength={1000}
              dir="auto"
              aria-label="Command"
              placeholder="Tell me what happened (e.g. Received $400 from Ali for web design)…"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send(text);
                }
              }}
              className="max-h-32 min-h-9 flex-1 resize-none bg-transparent px-2.5 py-2 text-sm placeholder:text-subtle focus:outline-none"
            />
            <VoiceButton v={v} lang={lang} showLang onLang={(l) => setSettings({ voiceLang: l })} disabled={busy} />
            <Button
              type="submit"
              variant="primary"
              size="icon"
              disabled={busy || !text.trim()}
              aria-label="Send"
              className="h-9 w-9 rounded-xl"
            >
              <Send className="h-4 w-4" />
            </Button>
          </form>
          {!v.supported && (
            <p className="mt-2 px-1 text-[11px] text-subtle">
              Voice input isn't available in this browser. Try Chrome, Edge or Safari, or type your command.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

const confirm_ = (m: string) => window.confirm(m);