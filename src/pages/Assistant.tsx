import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  Bot,
  Briefcase,
  CheckCircle2,
  Lightbulb,
  Search,
  CreditCard,
  Loader2,
  Mic,
  MoreHorizontal,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  TrendingUp,
  UserPlus,
  UserRound,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { ProposalCard, QueryCard } from "@/components/ai/Cards";
import { VoiceButton, VoicePanel } from "@/components/ai/Voice";
import { AssistantPanel } from "@/components/ai/AssistantPanel";
import { useVoice } from "@/lib/useVoice";
import { askAI, buildContext } from "@/ai/api";
import { commit, normalize, validate } from "@/ai/records";
import { sendEmail } from "@/lib/email";
import { useAuth } from "@/auth/AuthProvider";
import { runQuery } from "@/ai/query";
import type { ChatMsg, Fields } from "@/ai/types";
import { cn, uid } from "@/lib/utils";
import { useStore } from "@/store/store";
import { useExtras } from "@/lib/workspaceExtras";
import { buildWeeklyDigest } from "@/lib/digest";
import { cloudEnabled } from "@/lib/supabase";
import { createChatSync } from "@/lib/chatSync";

const KEY = "ordinadeck:ai-chat";

const LEFT_PROMPTS = [
  "Create a Fiverr logo order for $250, due Friday",
  "Add client Ali Khan, email ali@acme.com",
];

const RIGHT_PROMPTS = [
  "How much profit did I make this week?",
  "Remind me to submit the client project tomorrow",
];

const MORE_STARTERS: { label: string; prefix: string; icon: React.ElementType }[] = [
  { label: "Log Income", prefix: "Add $150 income from ", icon: TrendingUp },
  { label: "Add Expense", prefix: "Spent $25 on ", icon: Wallet },
  { label: "Renewal", prefix: "Renewed Figma subscription for $15/month", icon: CreditCard },
  { label: "Add Task", prefix: "Remind me to ", icon: CheckCircle2 },
];

const load = (): ChatMsg[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
};

export default function Assistant() {
  const auth = useAuth();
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
  const [moreOpen, setMoreOpen] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();
  const end = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const sent = useRef(false);
  const ref = useRef({ msgs, data });
  ref.current = { msgs, data };

  const firstName = (data.settings.name || "").trim().split(/\s+/)[0] || "there";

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
    if (msgs.length) end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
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
      setMoreOpen(false);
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
        const proposals = r.records.map((x) => {
          const p = normalize(x, ref.current.data);
          if (p.type === "email" && !p.fields.to && p.fields.client) {
            const key = String(p.fields.client).trim().toLowerCase();
            const matchEmail = extras.clientProfiles[key]?.email;
            if (matchEmail) p.fields.to = matchEmail;
          }
          return p;
        });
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

  async function confirm(mid: string, pid: string) {
    const p = ref.current.msgs.find((m) => m.id === mid)?.proposals?.find((x) => x.id === pid);
    if (!p || p.status !== "pending" || Object.keys(validate(p, ref.current.data)).length) return;
    try {
      if (p.type === "email") {
        const to = String(p.fields.to ?? "").trim();
        const subject = String(p.fields.subject ?? "").trim();
        const body = String(p.fields.body ?? "").trim();
        await sendEmail({ to, subject, body, replyTo: auth.email || undefined });
        toast.success(`Email sent to ${to}`);
      } else {
        toast.success(commit(p, ref.current.data, store as never, updateClientProfile));
      }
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

  const prefill = (prefix: string) => {
    setText(prefix);
    setMoreOpen(false);
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const lastId = [...msgs].reverse().find((m) => m.role === "assistant")?.id;

  return (
    <div className="mx-auto flex h-[calc(100vh-12.25rem)] min-h-0 max-w-7xl gap-4 md:h-[calc(100vh-8rem)]">
    <div className="relative mx-auto flex h-full min-w-0 max-w-4xl flex-1 flex-col overflow-hidden rounded-3xl border border-slate-800/80 bg-[#060b16] text-white shadow-xl xl:mx-0 xl:max-w-none">
      {/* Ambient radial glows */}
      <div className="pointer-events-none absolute left-1/2 top-1/3 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan-500/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 left-1/4 h-64 w-64 rounded-full bg-blue-600/15 blur-3xl" />

      {/* Top Bar when chat is active */}
      {msgs.length > 0 && (
        <div className="relative z-10 flex shrink-0 items-center justify-between border-b border-white/10 bg-[#080f1e]/80 px-5 py-3 backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            <img
              src="/brand/ordinadeck-ai-bot.jpg"
              alt="OrdinaDeck AI"
              className="h-8 w-8 rounded-full border border-cyan-400/40 object-cover"
            />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold tracking-tight text-white">OrdinaDeck AI</span>
                <span className="rounded-full border border-white/15 bg-white/[.06] px-2 py-0.5 text-[12px] font-semibold text-cyan-300">
                  EN · اردو · Roman
                </span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => send(buildWeeklyDigest(data, extras).prompt)}
              className="border-white/15 bg-white/[.06] text-xs text-white hover:bg-white/[.12] hover:text-white"
            >
              <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
              Weekly Digest
            </Button>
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
          </div>
        </div>
      )}

      {/* Main Content / Chat Stream */}
      <div
        className={cn(
          "relative z-10 min-h-0 flex-1 space-y-5 p-5 sm:p-7",
          msgs.length ? "overflow-y-auto no-scrollbar" : "overflow-hidden",
        )}
        aria-live="polite"
      >
        {msgs.length === 0 && (
          <div className="flex h-full flex-col justify-between gap-4">
            {/* Greeting */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Hello,{" "}
                  <span className="bg-gradient-to-r from-cyan-400 to-blue-400 bg-clip-text text-transparent">
                    {firstName}!
                  </span>{" "}
                  <span aria-hidden="true">👋</span>
                </h1>
                <p className="mt-1 text-base font-medium text-slate-200 sm:text-xl">
                  How can I help you today?
                </p>
              </div>
              <span className="rounded-full border border-white/15 bg-white/[.06] px-2.5 py-1 text-[12px] font-semibold text-cyan-300">
                EN · اردو · Roman
              </span>
            </div>

            {/* Robot + 4 Floating Prompt Bubbles */}
            <div className="my-auto grid items-center gap-4 md:grid-cols-[1fr_auto_1fr]">
              <div className="order-2 flex flex-col gap-3 md:order-1 md:items-end">
                {LEFT_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => send(prompt)}
                    className="w-full max-w-[230px] rounded-2xl border border-white/10 bg-white/[.04] px-4 py-3 text-left text-xs leading-relaxed text-slate-200 backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-cyan-400/40 hover:bg-white/[.09] hover:text-white sm:text-[13px]"
                  >
                    {prompt}
                  </button>
                ))}
              </div>

              <div className="order-1 flex justify-center md:order-2">
                <div className="relative rounded-full border border-cyan-400/35 bg-[#060b16] p-1.5 shadow-[0_0_60px_rgba(34,211,238,0.22)]">
                  <div className="pointer-events-none absolute -inset-3 rounded-full border border-cyan-400/15" />
                  <img
                    src="/brand/ordinadeck-ai-bot.jpg"
                    alt="OrdinaDeck AI Assistant"
                    className="h-44 w-44 rounded-full object-cover sm:h-52 sm:w-52"
                  />
                </div>
              </div>

              <div className="order-3 flex flex-col gap-3 md:items-start">
                {RIGHT_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => send(prompt)}
                    className="w-full max-w-[230px] rounded-2xl border border-white/10 bg-white/[.04] px-4 py-3 text-left text-xs leading-relaxed text-slate-200 backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-cyan-400/40 hover:bg-white/[.09] hover:text-white sm:text-[13px]"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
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
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-500/15 text-cyan-300">
                  <Bot className="h-4 w-4" />
                </div>
              )}

              <div
                className={cn(
                  "space-y-2.5",
                  isUser
                    ? "max-w-[82%] rounded-2xl rounded-br-sm bg-gradient-to-br from-cyan-500 to-blue-600 px-4 py-2.5 text-sm text-white shadow-sm"
                    : "min-w-0 flex-1 space-y-3",
                )}
              >
                {m.text && (
                  <div
                    className={cn(
                      !isUser && "inline-block max-w-full rounded-2xl rounded-tl-sm border border-white/10 bg-white/[.06] px-4 py-2.5 backdrop-blur-md",
                    )}
                  >
                    <p dir="auto" className={cn("whitespace-pre-wrap text-sm leading-relaxed", !isUser && "text-slate-100")}>
                      {m.voice && <Mic className="mr-1.5 inline h-3.5 w-3.5 opacity-75" aria-label="Voice command" />}
                      {m.text}
                    </p>
                  </div>
                )}

                {m.error && (
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-danger/40 bg-danger/15 px-4 py-2.5 text-sm text-red-200"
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
                        className="border-white/20 bg-white/10 text-white hover:bg-white/20"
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
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[.05] px-4 py-2.5 text-xs">
                    <span className="text-slate-300">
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
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[.08] text-slate-300">
                  <UserRound className="h-4 w-4" />
                </div>
              )}
            </div>
          );
        })}

        {busy && (
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-500/15 text-cyan-300">
              <Loader2 className="h-4 w-4 animate-spin" />
            </div>
            <div className="rounded-2xl rounded-tl-sm border border-white/10 bg-white/[.06] px-4 py-2.5 text-xs font-medium text-slate-300">
              Analyzing your command…
            </div>
          </div>
        )}
        <div ref={end} />
      </div>

      {/* Bottom Composer */}
      {v.state !== "idle" ? (
        <div className="relative z-10 border-t border-white/10 bg-[#080f1e]/90 p-3">
          <VoicePanel v={v} lang={lang} onSubmit={(t) => send(t, "voice")} />
        </div>
      ) : (
        <div className="relative z-10 shrink-0 px-4 pb-4 pt-2 sm:px-6 sm:pb-5">
          {moreOpen && (
            <div className="mb-2.5 flex flex-wrap justify-center gap-2">
              {MORE_STARTERS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => prefill(item.prefix)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[.06] px-3 py-1.5 text-xs text-slate-200 transition hover:border-cyan-400/40 hover:bg-white/[.12] hover:text-white"
                  >
                    <Icon className="h-3.5 w-3.5 text-cyan-300" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(text);
            }}
            className="flex items-center gap-2 rounded-full border border-white/15 bg-[#0d1526]/95 p-1.5 shadow-[0_0_30px_rgba(34,211,238,0.12)] focus-within:border-cyan-400/50 focus-within:ring-2 focus-within:ring-cyan-400/20"
          >
            <div className="pl-1 [&_button]:text-slate-300 [&_button:hover]:bg-white/10 [&_button:hover]:text-white [&_select]:max-w-[5.5rem] sm:[&_select]:max-w-none [&_select]:bg-[#0d1526] [&_select]:text-slate-200">
              <VoiceButton v={v} lang={lang} showLang onLang={(l) => setSettings({ voiceLang: l })} disabled={busy} />
            </div>
            <input
              ref={inputRef}
              type="text"
              value={text}
              maxLength={1000}
              dir="auto"
              aria-label="Command"
              placeholder="Type your message here..."
              onChange={(e) => setText(e.target.value)}
              className="min-w-0 flex-1 bg-transparent px-2 py-2 text-sm text-white placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !text.trim()}
              aria-label="Send"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 to-blue-500 text-slate-950 shadow-[0_0_20px_rgba(34,211,238,0.45)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }))}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[.04] px-3.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-400/40 hover:bg-white/[.09] hover:text-white"
            >
              <Search className="h-3.5 w-3.5 text-cyan-300" />
              Smart Search
            </button>
            <button
              type="button"
              onClick={() => prefill("Brainstorm ideas for ")}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[.04] px-3.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-400/40 hover:bg-white/[.09] hover:text-white"
            >
              <Lightbulb className="h-3.5 w-3.5 text-cyan-300" />
              Brainstorm
            </button>
            <button
              type="button"
              onClick={() => prefill("Create a new order for ")}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[.04] px-3.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-400/40 hover:bg-white/[.09] hover:text-white"
            >
              <Briefcase className="h-3.5 w-3.5 text-cyan-300" />
              New Order
            </button>
            <button
              type="button"
              onClick={() => prefill("Add client ")}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[.04] px-3.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-400/40 hover:bg-white/[.09] hover:text-white"
            >
              <UserPlus className="h-3.5 w-3.5 text-cyan-300" />
              Add Client
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => send(buildWeeklyDigest(data, extras).prompt)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[.04] px-3.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-400/40 hover:bg-white/[.09] hover:text-white disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
              Weekly Digest
            </button>
            <button
              type="button"
              onClick={() => setMoreOpen((o) => !o)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition",
                moreOpen
                  ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-200"
                  : "border-white/10 bg-white/[.04] text-slate-200 hover:border-cyan-400/40 hover:bg-white/[.09] hover:text-white",
              )}
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
              More
            </button>
          </div>
          {!v.supported && (
            <p className="mt-2 text-center text-[12px] text-slate-400">
              Voice input isn't available in this browser. Try Chrome, Edge or Safari, or type your command.
            </p>
          )}
        </div>
      )}
    </div>
    <AssistantPanel />
    </div>
  );
}

const confirm_ = (m: string) => window.confirm(m);