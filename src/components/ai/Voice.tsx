import { useState } from "react";
import { AlertTriangle, Loader2, Mic, RotateCcw, Send, Square, X } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { MAX_SECONDS, VOICE_LANGS, fmtTime, type Voice } from "@/lib/useVoice";
import { cn } from "@/lib/utils";

export function VoiceButton({ v, lang, onLang, showLang, disabled }: { v: Voice; lang: string; onLang?: (l: string) => void; showLang?: boolean; disabled?: boolean }) {
  return (
    <div className="flex items-center gap-1">
      {showLang && onLang && <select aria-label="Voice language" value={lang} onChange={(e) => onLang(e.target.value)} className="h-9 max-w-[7.5rem] rounded-md border bg-surface px-1.5 text-xs">{VOICE_LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</select>}
      <Button type="button" size="icon" variant="outline" className="border-white/15 bg-white/[.06] text-slate-300 hover:border-cyan-400/40 hover:bg-white/[.12] hover:text-white" disabled={disabled || !v.supported} onClick={() => v.start()} aria-label="Start voice input"
        title={v.supported ? "Speak your command" : "Voice input isn't supported in this browser. Use Chrome, Edge or Safari, or type your command."}><Mic className="h-4 w-4" /></Button>
    </div>
  );
}

function Review({ v, onSubmit }: { v: Voice; onSubmit: (t: string) => void }) {
  const [text, setText] = useState(v.finalText);
  return (
    <div className="space-y-3">
      {v.audioUrl && <audio controls src={v.audioUrl} className="h-9 w-full" aria-label="Recording playback" />}
      <label className="block text-xs font-medium text-subtle" htmlFor="voice-text">Transcript (edit before sending)</label>
      <textarea id="voice-text" dir="auto" rows={3} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} placeholder="Type or fix your command here"
        className="w-full resize-none rounded-md border bg-surface px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40" />
      {v.warning && <p className="flex gap-1.5 text-xs text-warn"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{v.warning}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" onClick={v.cancel}><X className="h-3.5 w-3.5" />Discard</Button>
        <Button size="sm" onClick={() => v.start()}><RotateCcw className="h-3.5 w-3.5" />Record again</Button>
        <Button size="sm" variant="primary" disabled={!text.trim()} onClick={() => { onSubmit(text.trim()); v.cancel(); }}><Send className="h-3.5 w-3.5" />Send</Button>
      </div>
    </div>
  );
}

export function VoicePanel({ v, lang, onSubmit }: { v: Voice; lang: string; onSubmit: (t: string) => void }) {
  const label = VOICE_LANGS.find((l) => l.code === lang)?.label ?? lang;
  return (
    <div className="space-y-3 border-t p-3" role="region" aria-label="Voice input">
      {v.state === "requesting" && <div className="flex items-center justify-between text-sm"><span className="flex items-center gap-2 text-subtle"><Loader2 className="h-4 w-4 animate-spin" />Waiting for microphone permission…</span><Button size="sm" onClick={v.cancel}>Cancel</Button></div>}
      {v.state === "recording" && <>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-medium" aria-live="off"><span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-danger opacity-60" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-danger" /></span>
            Recording · {fmtTime(v.seconds)} <span className="text-xs font-normal text-subtle">/ {fmtTime(MAX_SECONDS)} · {label}</span></div>
          <div className="flex gap-2"><Button size="sm" onClick={v.cancel}><X className="h-3.5 w-3.5" />Cancel</Button><Button size="sm" variant="primary" onClick={v.stop}><Square className="h-3.5 w-3.5" />Stop</Button></div></div>
        <p dir="auto" aria-live="polite" className={cn("min-h-[3.5rem] rounded-md bg-muted px-3 py-2 text-sm", !v.live && "text-subtle")}>{v.live || (v.warning ? "No live transcript on this device." : "Listening… start speaking.")}</p>
        {v.warning && <p className="flex gap-1.5 text-xs text-warn"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{v.warning}</p>}
      </>}
      {v.state === "review" && <Review v={v} onSubmit={onSubmit} />}
      {v.state === "error" && <div className="flex items-start justify-between gap-3"><p className="flex gap-1.5 text-sm text-danger" role="alert"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{v.error}</p>
        <div className="flex shrink-0 gap-2"><Button size="sm" onClick={v.cancel}>Close</Button><Button size="sm" variant="primary" onClick={() => v.start()}>Try again</Button></div></div>}
    </div>
  );
}
