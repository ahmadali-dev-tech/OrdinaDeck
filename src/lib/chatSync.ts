import { supabase } from "@/lib/supabase";
import type { ChatMsg } from "@/ai/types";

const check = (r: { error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); };

/** Mirrors the assistant conversation into ai_conversations / ai_messages (diff-based, serialized writes). */
export function createChatSync(onError: (m: string) => void) {
  const sb = supabase!; let convId: string | null = null; const cache = new Map<string, string>(); let chain: Promise<void> = Promise.resolve();
  const queue = (fn: () => Promise<void>) => { chain = chain.then(fn).catch((e) => onError((e as Error).message)); };
  const ser = (m: ChatMsg) => JSON.stringify(m);
  const row = (conv: string | null, m: ChatMsg) => { const { id, role, text, ts, ...payload } = m; return { id, conversation_id: conv, role, content: text.slice(0, 8000), payload: { ...payload, ts }, created_at: new Date(ts ?? Date.now()).toISOString() }; };
  return {
    async load(): Promise<ChatMsg[]> {
      const c = await sb.from("ai_conversations").select("id").order("created_at", { ascending: false }).limit(1); check(c);
      const id = c.data?.[0]?.id as string | undefined; if (!id) return [];
      const m = await sb.from("ai_messages").select("id, role, content, payload, created_at").eq("conversation_id", id).order("created_at", { ascending: false }).limit(200); check(m);
      convId = id;
      const out = (m.data ?? []).reverse().map((r) => ({ ...(r.payload as object), id: r.id, role: r.role, text: r.content, ts: new Date(r.created_at).getTime() }) as ChatMsg);
      out.forEach((x) => cache.set(x.id, ser(x))); return out;
    },
    sync(msgs: ChatMsg[]) {
      const live = new Set(msgs.map((m) => m.id));
      const removed = [...cache.keys()].filter((id) => !live.has(id)); const changed = msgs.filter((m) => cache.get(m.id) !== ser(m));
      if (!removed.length && !changed.length) return;
      let create = false; if (!convId && changed.length) { convId = crypto.randomUUID(); create = true; }
      const conv = convId; changed.forEach((m) => cache.set(m.id, ser(m))); removed.forEach((id) => cache.delete(id));
      queue(async () => {
        if (create) check(await sb.from("ai_conversations").upsert({ id: conv }));
        if (changed.length) check(await sb.from("ai_messages").upsert(changed.map((m) => row(conv, m))));
        if (removed.length) check(await sb.from("ai_messages").delete().in("id", removed));
      });
    },
    clear() { const c = convId; convId = null; cache.clear(); if (c) queue(async () => check(await sb.from("ai_conversations").delete().eq("id", c))); },
  };
}
