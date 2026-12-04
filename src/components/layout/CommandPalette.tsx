import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import * as D from "@radix-ui/react-dialog";
import { ArrowRight, Moon, Plus, Search, Sun } from "lucide-react";
import { ALL } from "./nav";
import { useStore } from "@/store/store";
import { cn } from "@/lib/utils";

interface CmdItem {
  id: string;
  label: string;
  group: string;
  hint?: string;
  run: () => void;
}

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const nav = useNavigate();
  const { data, setSettings } = useStore();
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (open) { setQ(""); setIdx(0); }
  }, [open]);

  const items = useMemo<CmdItem[]>(() => {
    const s = q.trim().toLowerCase();
    const go = (to: string) => () => { onOpenChange(false); nav(to); };

    const actions: CmdItem[] = [
      { id: "act-order", label: "New order", group: "Quick actions", hint: "Orders", run: go("/orders?new=1") },
      { id: "act-quote", label: "Quotes & proposals", group: "Quick actions", hint: "Quotes", run: go("/quotes") },
      { id: "act-income", label: "Add income", group: "Quick actions", hint: "Income", run: go("/income?new=1") },
      { id: "act-expense", label: "Add expense", group: "Quick actions", hint: "Expenses", run: go("/expenses?new=1") },
      { id: "act-task", label: "New task", group: "Quick actions", hint: "Tasks", run: go("/tasks?new=1") },
      { id: "act-note", label: "New note", group: "Quick actions", hint: "Notes", run: go("/notes?new=1") },
      { id: "act-theme", label: data.settings.dark ? "Switch to light mode" : "Switch to dark mode", group: "Quick actions", run: () => { setSettings({ dark: !data.settings.dark }); onOpenChange(false); } },
    ];

    const pages: CmdItem[] = ALL.map((p) => ({
      id: `page-${p.to}`, label: p.label, group: "Pages", hint: "Go to page", run: go(p.to),
    }));

    const records: CmdItem[] = s.length < 1 ? [] : [
      ...data.orders.map((o) => ({ id: `ord-${o.id}`, label: o.title, group: "Orders", hint: o.client || o.marketplace, run: go("/orders") })),
      ...data.tasks.map((t) => ({ id: `tsk-${t.id}`, label: t.title, group: "Tasks", hint: t.category, run: go("/tasks") })),
      ...data.notes.map((n) => ({ id: `not-${n.id}`, label: n.title || "Untitled", group: "Notes", hint: n.category, run: go("/notes") })),
      ...data.subscriptions.map((x) => ({ id: `sub-${x.id}`, label: x.name, group: "Subscriptions", hint: x.cycle, run: go("/subscriptions") })),
    ];

    const all = [...records, ...actions, ...pages];
    if (!s) return [...actions.slice(0, 5), ...pages.slice(0, 6)];
    return all.filter((i) => i.label.toLowerCase().includes(s) || (i.hint ?? "").toLowerCase().includes(s)).slice(0, 12);
  }, [q, data, nav, onOpenChange, setSettings]);

  useEffect(() => {
    if (idx >= items.length) setIdx(0);
  }, [items.length, idx]);

  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <D.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-[15%] z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 overflow-hidden rounded-xl border bg-surface shadow-2xl focus:outline-none"
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => (items.length ? (i + 1) % items.length : 0)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => (items.length ? (i - 1 + items.length) % items.length : 0)); }
            else if (e.key === "Enter" && items[idx]) { e.preventDefault(); items[idx].run(); }
          }}
        >
          <D.Title className="sr-only">Command Palette</D.Title>
          <div className="flex items-center gap-2.5 border-b px-3.5 py-2.5">
            <Search className="h-4 w-4 shrink-0 text-subtle" />
            <input
              autoFocus
              value={q}
              onChange={(e) => { setQ(e.target.value); setIdx(0); }}
              placeholder="Search orders, tasks, pages, or actions…"
              className="h-7 w-full bg-transparent text-sm text-fg outline-none placeholder:text-subtle"
            />
            <kbd className="rounded border px-1.5 py-0.5 text-[10px] font-medium text-subtle">ESC</kbd>
          </div>
          <div className="max-h-80 overflow-y-auto p-1.5">
            {items.length === 0 ? (
              <p className="py-6 text-center text-xs text-subtle">No matching commands or records</p>
            ) : (
              items.map((item, i) => (
                <button
                  key={item.id}
                  onMouseEnter={() => setIdx(i)}
                  onClick={item.run}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors",
                    i === idx ? "bg-primary-soft text-primary" : "text-fg hover:bg-muted"
                  )}
                >
                  <span className="flex items-center gap-2 truncate font-medium">
                    {item.id.startsWith("act-theme") ? (data.settings.dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />) :
                      item.group === "Quick actions" ? <Plus className="h-3.5 w-3.5" /> : <ArrowRight className="h-3.5 w-3.5 opacity-60" />}
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="shrink-0 text-xs text-subtle">{item.hint || item.group}</span>
                </button>
              ))
            )}
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
