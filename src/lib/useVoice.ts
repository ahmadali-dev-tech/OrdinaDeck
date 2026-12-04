import { useCallback, useEffect, useRef, useState } from "react";

export type VoiceState = "idle" | "requesting" | "recording" | "review" | "error";
export const VOICE_LANGS = [
  { code: "en-US", label: "English (US)" }, { code: "en-GB", label: "English (UK)" }, { code: "en-IN", label: "English (India)" },
  { code: "ur-PK", label: "Urdu / Roman Urdu (اردو)" }, { code: "hi-IN", label: "Hindi / Hinglish (हिन्दी)" },
];
export const MAX_SECONDS = 120;
export const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

type SRResult = { isFinal: boolean; 0: { transcript: string } };
/** Accumulates Web Speech results. Interim text is replaced on every event; final chunks are appended once (consecutive duplicates dropped). */
export function collect(results: ArrayLike<SRResult>, from: number, finalSoFar: string) {
  let fin = finalSoFar, interim = "";
  for (let i = from; i < results.length; i++) {
    const t = results[i][0].transcript.trim();
    if (results[i].isFinal) { if (t && !fin.endsWith(t)) fin += (fin ? " " : "") + t; } else interim += (interim ? " " : "") + t;
  }
  return { final: fin, interim };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function useVoice(lang: string) {
  const w = window as any;
  const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
  const canRecord = typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
  const [state, setState] = useState<VoiceState>("idle");
  const [error, setError] = useState(""); const [warning, setWarning] = useState("");
  const [seconds, setSeconds] = useState(0); const [live, setLive] = useState(""); const [finalText, setFinalText] = useState(""); const [audioUrl, setAudioUrl] = useState("");
  const r = useRef<{ rec: any; mr: MediaRecorder | null; stream: MediaStream | null; chunks: Blob[]; timer: number; final: string; interim: string; active: boolean; session: number; restarts: number; srDead: boolean; pending: number; done: boolean; t0: number }>(
    { rec: null, mr: null, stream: null, chunks: [], timer: 0, final: "", interim: "", active: false, session: 0, restarts: 0, srDead: false, pending: 0, done: false, t0: 0 });

  const release = useCallback(() => {
    const c = r.current; c.active = false; clearInterval(c.timer);
    try { c.rec?.abort(); } catch { /* already stopped */ }
    c.stream?.getTracks().forEach((t) => t.stop()); c.rec = null; c.stream = null;
    if (c.mr && c.mr.state !== "inactive") { c.mr.onstop = null; try { c.mr.stop(); } catch { /* ignore */ } } c.mr = null;
  }, []);
  const clearAudio = useCallback(() => setAudioUrl((u) => { if (u) URL.revokeObjectURL(u); return ""; }), []);
  const fail = useCallback((msg: string) => { r.current.session++; release(); setError(msg); setState("error"); }, [release]);
  const cancel = useCallback(() => { r.current.session++; release(); clearAudio(); setLive(""); setFinalText(""); setWarning(""); setError(""); setState("idle"); }, [release, clearAudio]);
  useEffect(() => () => { r.current.session++; release(); }, [release]); // eslint-disable-line

  const finalize = useCallback(() => {
    const c = r.current; if (c.done) return; c.done = true; clearInterval(c.timer);
    c.stream?.getTracks().forEach((t) => t.stop()); c.stream = null;
    if (c.chunks.length) setAudioUrl(URL.createObjectURL(new Blob(c.chunks, { type: c.mr?.mimeType || "audio/webm" })));
    const text = (c.final + " " + c.interim).trim();
    setFinalText(text); if (!text) setWarning("No speech was detected. Type your command below, or record again.");
    setState("review");
  }, []);
  const oneEnded = () => { const c = r.current; c.pending--; if (c.pending <= 0) finalize(); };

  const stop = useCallback(() => {
    const c = r.current; if (!c.active) return; c.active = false; clearInterval(c.timer);
    c.pending = (c.rec && !c.srDead ? 1 : 0) + (c.mr && c.mr.state !== "inactive" ? 1 : 0);
    if (c.pending === 0) { finalize(); return; }
    try { c.rec?.stop(); } catch { /* ignore */ } if (c.mr && c.mr.state !== "inactive") c.mr.stop();
    setTimeout(finalize, 2000); // safety net if an engine never reports its end
  }, [finalize]);

  const start = useCallback(async () => {
    if (!SR) { setError("Voice input isn't supported in this browser. Use Chrome, Edge or Safari, or type your command."); setState("error"); return; }
    if (!window.isSecureContext) { setError("Microphone access needs a secure (HTTPS) connection."); setState("error"); return; }
    release(); clearAudio();
    const c = r.current, session = ++c.session;
    Object.assign(c, { chunks: [], final: "", interim: "", restarts: 0, srDead: false, pending: 0, done: false, mr: null });
    setLive(""); setFinalText(""); setWarning(""); setError(""); setSeconds(0); setState("requesting");

    if (canRecord) {
      try { c.stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
      catch (e) {
        if (session !== c.session) return;
        const n = (e as DOMException).name;
        return fail(n === "NotAllowedError" || n === "SecurityError" ? "Microphone access was blocked. Allow it in your browser's site settings, then try again." : n === "NotFoundError" ? "No microphone was found on this device." : "The microphone couldn't be started. Is another app using it?");
      }
      if (session !== c.session) { c.stream?.getTracks().forEach((t) => t.stop()); return; }
      try { c.mr = new MediaRecorder(c.stream); c.mr.ondataavailable = (e) => e.data.size && c.chunks.push(e.data); c.mr.onstop = oneEnded; c.mr.start(); } catch { c.mr = null; }
    }
    const rec = new SR(); c.rec = rec; rec.lang = lang; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 1;
    rec.onresult = (e: any) => { const o = collect(e.results, e.resultIndex, c.final); c.final = o.final; c.interim = o.interim; setLive((c.final + " " + c.interim).trim()); };
    rec.onerror = (e: any) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      if (e.error === "not-allowed" || e.error === "service-not-allowed") return fail("Speech recognition was blocked. Allow microphone access for this site and try again.");
      if (e.error === "language-not-supported") return fail("This browser doesn't support speech recognition for the selected language. Choose another language.");
      c.srDead = true;
      setWarning(e.error === "network" ? "The speech service couldn't be reached, so there's no live transcript. Type your command after you stop." : "Live transcription couldn't start while audio was being recorded on this device. Type your command after you stop.");
    };
    rec.onend = () => {
      if (c.active && !c.srDead && c.rec === rec && c.restarts++ < 30) { setTimeout(() => { try { if (c.active) rec.start(); } catch { /* ignore */ } }, 150); return; }
      if (!c.active) oneEnded();
    };
    try { rec.start(); } catch { c.srDead = true; }
    c.active = true; c.t0 = Date.now(); setState("recording");
    c.timer = window.setInterval(() => { const s = Math.floor((Date.now() - c.t0) / 1000); setSeconds(s); if (s >= MAX_SECONDS) stop(); }, 250);
  }, [SR, canRecord, lang, release, clearAudio, fail, stop]); // eslint-disable-line

  return { state, error, warning, seconds, live, finalText, audioUrl, supported: !!SR, start, stop, cancel };
}
export type Voice = ReturnType<typeof useVoice>;
