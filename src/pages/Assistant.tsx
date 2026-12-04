import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Loader2, Mic, RotateCcw, Send, Sparkles, Trash2 } from "lucide-react";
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
const EXAMPLES = ["Create a Fiverr logo design order for $250, due Friday.", "Add $150 income from Upwork.", "Renewed Figma subscription for $15 per month.", "Remind me to submit the client project tomorrow.", "How much profit did I make this week?",
  "Received $500 from Upwork for website development, renewed Figma for $15, and remind me to submit the project tomorrow."];
const load = (): ChatMsg[] => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } };

export default function Assistant() {
  const store = useStore(); const { data, setSettings } = store;
  const { extras } = useExtras();
  const lang = data.settings.voiceLang || "en-US"; const v = useVoice(lang);
  const [msgs, setMsgs] = useState<ChatMsg[]>(cloudEnabled ? [] : load);
  const [loaded, setLoaded] = useState(!cloudEnabled);
  const [sync] = useState(() => (cloudEnabled ? createChatSync((m) => toast.error("Couldn't save chat history: " + m)) : null)); const [text, setText] = useState(""); const [busy, setBusy] = useState(false);
  const loc = useLocation(); const nav = useNavigate(); const end = useRef<HTMLDivElement>(null); const sent = useRef(false);
  const ref = useRef({ msgs, data }); ref.current = { msgs, data };

  useEffect(() => {
    if (!sync) return;
    sync.load().then((m) => setMsgs((cur) => [...m, ...cur.filter((c) => !m.some((x) => x.id === c.id))])).catch((e: Error) => toast.error("Couldn't load chat history: " + e.message)).finally(() => setLoaded(true));
  }, [sync]);
  useEffect(() => { if (sync) { if (loaded) sync.sync(msgs); } else localStorage.setItem(KEY, JSON.stringify(msgs.slice(-40))); end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs, loaded]); // eslint-disable-line

  const send = useCallback(async (raw: string, source: "text" | "voice" = "text") => {
    const content = raw.trim(); if (!content || busy) return;
    const { msgs: prev, data: d } = ref.current;
    const history = [...prev, { id: "", role: "user" as const, text: content }].slice(-12).map((m) => ({
      role: m.role, content: m.role === "assistant" ? [m.text, ...(m.proposals ?? []).map((p) => `[Proposed ${p.type}: ${p.summary} (${p.status})]`), m.error ? "[error]" : ""].filter(Boolean).join("\n") || "(no reply)" : m.text }));
    setMsgs((m) => [...m, { id: uid(), ts: Date.now(), role: "user", text: content, voice: source === "voice" }]); setText(""); setBusy(true);
    try {
      const r = await askAI(history, buildContext(d.settings.currency, d.settings.marketplaces.map((x) => x.name), source));
      const proposals = r.records.map((x) => normalize(x, ref.current.data));
      const queries = r.queries.map((q) => runQuery(ref.current.data, q.metric, q.period));
      const reply = r.reply || (proposals.length || queries.length ? "" : "I couldn't find anything to act on. Try describing an order, payment, expense, subscription or task.");
      setMsgs((m) => [...m, { id: uid(), ts: Date.now(), role: "assistant", text: reply, proposals, queries }]);
    } catch (e) { setMsgs((m) => [...m, { id: uid(), ts: Date.now(), role: "assistant", text: "", error: (e as Error).message, retry: content }]); }
    finally { setBusy(false); }
  }, [busy]);

  useEffect(() => { const st = loc.state as { prompt?: string; source?: "voice" } | null; if (st?.prompt && !sent.current) { sent.current = true; nav(loc.pathname, { replace: true, state: null }); send(st.prompt, st.source); } }, []); // eslint-disable-line

  const patch = (mid: string, pid: string, f: Partial<ChatMsg["proposals"] extends (infer P)[] | undefined ? P : never>) =>
    setMsgs((all) => all.map((m) => (m.id === mid ? { ...m, proposals: m.proposals?.map((p) => (p.id === pid ? { ...p, ...f } : p)) } : m)));
  function confirm(mid: string, pid: string) {
    const p = ref.current.msgs.find((m) => m.id === mid)?.proposals?.find((x) => x.id === pid);
    if (!p || p.status !== "pending" || Object.keys(validate(p, ref.current.data)).length) return;
    try { toast.success(commit(p, ref.current.data, store as never)); patch(mid, pid, { status: "saved" }); } catch (e) { toast.error("Couldn't save: " + (e as Error).message); }
  }
  function confirmAll(m: ChatMsg) {
    const ok = (m.proposals ?? []).filter((p) => p.status === "pending" && !p.ambiguity && !Object.keys(validate(p, ref.current.data)).length);
    // Each commit reads the data snapshot from before the batch; order_update/subscription targets are independent records, so this is safe.
    ok.forEach((p) => confirm(m.id, p.id));
  }
  const lastId = [...msgs].reverse().find((m) => m.role === "assistant")?.id;

  return (
    <div className="mx-auto flex h-[calc(100vh-8.5rem)] min-h-[420px] max-w-3xl flex-col rounded-lg border bg-surface">
      <div className="flex items-center justify-between border-b px-4 py-2.5">
        <div className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4 text-primary" />AI command center</div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => send(buildWeeklyDigest(data, extras).prompt)}><Sparkles className="h-3.5 w-3.5 text-primary" />Weekly Digest</Button>
        {msgs.length > 0 && <Button size="sm" variant="ghost" onClick={() => { if (confirm_("Clear this conversation?")) { sync?.clear(); setMsgs([]); } }}><Trash2 className="h-3.5 w-3.5" />Clear</Button>}
        </div>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
        {msgs.length === 0 && (
          <div className="mx-auto max-w-xl pt-6 text-center">
            <Sparkles className="mx-auto h-6 w-6 text-primary" /><h2 className="mt-2 text-base font-semibold">Manage your business by typing</h2>
            <p className="mt-1 text-sm text-subtle">Describe what happened. You review every record before anything is saved. English, Urdu, Roman Urdu and Hinglish work.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">{EXAMPLES.map((e) => <button key={e} onClick={() => send(e)} className="rounded-full border px-3 py-1.5 text-left text-xs hover:bg-muted">{e}</button>)}</div>
          </div>)}
        {msgs.map((m) => {
          const pending = (m.proposals ?? []).filter((p) => p.status === "pending");
          const ready = pending.filter((p) => !p.ambiguity && !Object.keys(validate(p, data)).length);
          return (
            <div key={m.id} className={cn("flex", m.role === "user" && "justify-end")}>
              <div className={cn("space-y-2", m.role === "user" ? "max-w-[85%] rounded-lg bg-primary px-3 py-2 text-sm text-primary-fg" : "w-full")}>
                {m.text && <p dir="auto" className={cn("whitespace-pre-wrap text-sm", m.role === "assistant" && "text-fg")}>{m.voice && <Mic className="mr-1 inline h-3 w-3 opacity-70" aria-label="Voice command" />}{m.text}</p>}
                {m.error && <div className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">{m.error}
                  {m.retry && m.id === lastId && <Button size="sm" className="ml-3" disabled={busy} onClick={() => { setMsgs((a) => a.filter((x) => x.id !== m.id)); send(m.retry!); }}><RotateCcw className="h-3.5 w-3.5" />Retry</Button>}</div>}
                {m.queries?.length ? <div className="grid gap-2 sm:grid-cols-2">{m.queries.map((q, i) => <QueryCard key={i} q={q} />)}</div> : null}
                {m.proposals?.map((p) => <ProposalCard key={p.id} p={p} data={data} onChange={(f: Fields) => patch(m.id, p.id, { fields: f })} onConfirm={() => confirm(m.id, p.id)} onCancel={() => patch(m.id, p.id, { status: "cancelled" })} />)}
                {pending.length > 1 && <div className="flex items-center justify-between rounded-md bg-muted px-3 py-2 text-xs"><span className="text-subtle">{ready.length} of {pending.length} ready{ready.length < pending.length && " (flagged or incomplete cards need individual review)"}</span>
                  <Button size="sm" variant="primary" disabled={!ready.length} onClick={() => confirmAll(m)}>Confirm all valid ({ready.length})</Button></div>}
              </div>
            </div>);
        })}
        {busy && <div className="flex items-center gap-2 text-sm text-subtle"><Loader2 className="h-4 w-4 animate-spin" />Reading your command…</div>}
        <div ref={end} />
      </div>
      {v.state !== "idle" ? <VoicePanel v={v} lang={lang} onSubmit={(t) => send(t, "voice")} /> : (
        <>
          <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="flex items-end gap-2 border-t p-3">
            <textarea value={text} rows={1} maxLength={1000} dir="auto" aria-label="Command" placeholder="Tell me what happened…" onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); } }}
              className="max-h-32 min-h-9 flex-1 resize-none rounded-md border bg-surface px-3 py-2 text-sm placeholder:text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40" />
            <VoiceButton v={v} lang={lang} showLang onLang={(l) => setSettings({ voiceLang: l })} disabled={busy} />
            <Button type="submit" variant="primary" size="icon" disabled={busy || !text.trim()} aria-label="Send"><Send className="h-4 w-4" /></Button>
          </form>
          {!v.supported && <p className="px-3 pb-2 text-xs text-subtle">Voice input isn't available in this browser. Try Chrome, Edge or Safari, or type your command.</p>}
        </>)}
    </div>
  );
}
const confirm_ = (m: string) => window.confirm(m);
