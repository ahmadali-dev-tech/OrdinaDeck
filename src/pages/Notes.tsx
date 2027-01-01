import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { toast } from "sonner";
import { toastUndoDelete } from "@/lib/undo";
import { ArrowLeft, Bold, Heading2, Italic, Link2, List, ListOrdered, Pin, PinOff, Plus, Quote, RemoveFormatting, Search, StickyNote, Trash2, Underline } from "lucide-react";
import { Button, EmptyState, Input, ctl } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/dialog";
import { AttachmentSection } from "@/components/ui/attachments";
import { sanitize, plainText } from "@/lib/sanitize";
import { cn } from "@/lib/utils";
import { useStore } from "@/store/store";
import type { Note } from "@/store/types";
import { sel } from "@/components/ui/form";

const TOOLS: { icon: React.ElementType; label: string; run: () => void }[] = [
  { icon: Bold, label: "Bold", run: () => document.execCommand("bold") }, { icon: Italic, label: "Italic", run: () => document.execCommand("italic") },
  { icon: Underline, label: "Underline", run: () => document.execCommand("underline") }, { icon: Heading2, label: "Heading", run: () => document.execCommand("formatBlock", false, "h2") },
  { icon: List, label: "Bulleted list", run: () => document.execCommand("insertUnorderedList") }, { icon: ListOrdered, label: "Numbered list", run: () => document.execCommand("insertOrderedList") },
  { icon: Quote, label: "Quote", run: () => document.execCommand("formatBlock", false, "blockquote") },
  { icon: Link2, label: "Link", run: () => { const u = prompt("Link URL (https://…)"); if (!u) return; if (!/^https?:\/\//i.test(u)) { toast.error("Links must start with http:// or https://"); return; } document.execCommand("createLink", false, u); } },
  { icon: RemoveFormatting, label: "Clear formatting", run: () => { document.execCommand("removeFormat"); document.execCommand("formatBlock", false, "p"); } },
];

function Editor({ note, onSave, onPin, onDelete, onBack, categories }: { note: Note; onSave: (id: string, p: Partial<Note>) => void; onPin: () => void; onDelete: () => void; onBack: () => void; categories: string[] }) {
  const ref = useRef<HTMLDivElement>(null); const timer = useRef<number>(); const pending = useRef<Partial<Note> | null>(null);
  const [title, setTitle] = useState(note.title); const [cat, setCat] = useState(note.category); const [saving, setSaving] = useState(false);
  useEffect(() => { if (ref.current) ref.current.innerHTML = sanitize(note.body); }, []); // eslint-disable-line
  const flush = () => { clearTimeout(timer.current); if (pending.current) { onSave(note.id, pending.current); pending.current = null; } setSaving(false); };
  const queue = (p: Partial<Note>) => { pending.current = { ...pending.current, ...p }; setSaving(true); clearTimeout(timer.current); timer.current = window.setTimeout(flush, 700); };
  useEffect(() => () => { clearTimeout(timer.current); if (pending.current) onSave(note.id, pending.current); }, []); // eslint-disable-line
  const body = () => queue({ body: sanitize(ref.current?.innerHTML ?? "") });
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b p-3">
        <Button variant="ghost" size="icon" className="md:hidden" onClick={() => { flush(); onBack(); }} aria-label="Back to notes"><ArrowLeft className="h-4 w-4" /></Button>
        <Input className="border-0 text-base font-semibold shadow-none focus-visible:ring-0" placeholder="Untitled" value={title} onChange={(e) => { setTitle(e.target.value); queue({ title: e.target.value }); }} />
        <span className="whitespace-nowrap text-xs text-subtle" aria-live="polite">{saving ? "Saving…" : "Saved"}</span>
        <Button variant="ghost" size="icon" aria-label={note.pinned ? "Unpin" : "Pin"} onClick={() => { flush(); onPin(); }}>{note.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}</Button>
        <Button variant="ghost" size="icon" className="text-danger" aria-label="Delete note" onClick={onDelete}><Trash2 className="h-4 w-4" /></Button>
      </div>
      <div className="flex flex-wrap items-center gap-0.5 border-b px-3 py-1.5">
        {TOOLS.map(({ icon: I, label, run }) => <button key={label} type="button" title={label} aria-label={label} onMouseDown={(e) => { e.preventDefault(); ref.current?.focus(); run(); body(); }} className="rounded p-1.5 text-subtle hover:bg-muted hover:text-fg"><I className="h-4 w-4" /></button>)}
        <div className="ml-auto"><input list="note-cats" aria-label="Category" placeholder="Category" className={cn(ctl, "h-9 w-36 text-xs")} value={cat} onChange={(e) => { setCat(e.target.value); queue({ category: e.target.value }); }} />
          <datalist id="note-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist></div>
      </div>
      <div ref={ref} contentEditable suppressContentEditableWarning role="textbox" aria-multiline aria-label="Note body" data-placeholder="Start writing…" className="rich flex-1 overflow-y-auto p-4 focus:outline-none"
        onInput={body} onBlur={flush} onPaste={(e) => { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain")); }} />
      <div className="border-t p-3"><AttachmentSection entityType="note" entityId={note.id} label="Note attachments" /></div>
    </div>
  );
}

export default function Notes() {
  const { data, add, update, remove } = useStore();
  const [params, setParams] = useSearchParams();
  const [sel, setSel] = useState<string | null>(null); const [q, setQ] = useState(""); const [cat, setCat] = useState(""); const [del, setDel] = useState<Note | null>(null);
  const createNote = () => { const now = new Date().toISOString(); setSel(add("notes", { title: "", body: "", pinned: false, category: "General", createdAt: now, updatedAt: now })); };
  useEffect(() => { if (params.get("new")) { createNote(); setParams({}, { replace: true }); } }, [params]); // eslint-disable-line

  const categories = useMemo(() => [...new Set(["General", "Ideas", "Clients", "Admin", ...data.notes.map((n) => n.category).filter(Boolean)])], [data.notes]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.notes.filter((n) => (!cat || n.category === cat) && (!s || n.title.toLowerCase().includes(s) || plainText(n.body).toLowerCase().includes(s)))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
  }, [data.notes, q, cat]);
  const note = data.notes.find((n) => n.id === sel) ?? null;
  const save = (id: string, p: Partial<Note>) => update("notes", id, { ...p, updatedAt: new Date().toISOString() });

  return (
    <div className="flex h-[calc(100vh-8.5rem)] min-h-[420px] overflow-hidden rounded-lg border bg-surface">
      <aside className={cn("w-full shrink-0 flex-col md:flex", data.notes.length === 0 ? "flex-1" : "border-r md:w-72", note ? "hidden" : "flex")}>
        <div className="space-y-2 border-b p-3">
          <div className="flex gap-2"><div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-subtle" /><Input className="pl-9" placeholder="Search notes…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <Button variant="primary" size="icon" aria-label="New note" onClick={createNote}><Plus className="h-4 w-4" /></Button></div>
          <select aria-label="Category filter" className={cn(sel, "h-9 text-xs")} value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All categories</option>{categories.map((c) => <option key={c}>{c}</option>)}</select>
        </div>
        <div className="flex-1 overflow-y-auto">{rows.length === 0 ? <EmptyState action={{ label: "New note", onClick: createNote }} icon={StickyNote} title={data.notes.length ? "No matching notes" : "No notes yet"} hint={data.notes.length ? "Try a different search." : "Press + to write your first note."} /> : (
          <ul>{rows.map((n) => (
            <li key={n.id}><button onClick={() => setSel(n.id)} className={cn("w-full border-b px-4 py-3 text-left hover:bg-muted/60", n.id === sel && "bg-primary-soft")}>
              <div className="flex items-center justify-between gap-2"><p className="truncate text-sm font-medium">{n.title || "Untitled"}</p>{n.pinned && <Pin className="h-3 w-3 shrink-0 text-primary" />}</div>
              <p className="mt-0.5 line-clamp-2 text-xs text-subtle">{plainText(n.body) || "No content"}</p>
              <p className="mt-1 text-[12px] text-subtle">{n.category} · {format(parseISO(n.updatedAt), "MMM d")}</p></button></li>))}</ul>)}</div>
      </aside>
      <section className={cn("min-w-0 flex-1", note ? "block" : data.notes.length === 0 ? "hidden" : "hidden md:block")}>
        {note ? <Editor key={note.id} note={note} categories={categories} onSave={save} onBack={() => setSel(null)} onPin={() => update("notes", note.id, { pinned: !note.pinned })} onDelete={() => setDel(note)} />
          : <div className="flex h-full items-center justify-center"><EmptyState icon={StickyNote} title="Select or create a note" hint="Changes save automatically." /></div>}
      </section>
      <Modal open={!!del} onOpenChange={(o) => !o && setDel(null)} title="Delete this note?">
        <p className="text-sm text-subtle">"{del?.title || "Untitled"}" will be permanently removed.</p>
        <div className="mt-5 flex justify-end gap-2"><Button onClick={() => setDel(null)}>Cancel</Button>
          <Button variant="primary" className="bg-danger" onClick={() => { if (del) { const removed = del; setSel(null); remove("notes", removed.id); toastUndoDelete(`Deleted "${removed.title || "Untitled"}"`, () => { const { id: _id, ...rest } = removed; add("notes", rest); }); } setDel(null); }}>Delete</Button></div></Modal>
    </div>
  );
}
