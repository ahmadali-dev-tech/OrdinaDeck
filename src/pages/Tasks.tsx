import { SharedWithMe } from "@/components/team";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { toast } from "sonner";
import { Bell, BellOff, CheckSquare, ChevronLeft, ChevronRight, Clock, DollarSign, KanbanSquare, List, Pencil, Play, Plus, Search, Square, Trash2 } from "lucide-react";
import { Badge, Button, Card, EmptyState, Input, Checkbox, Segmented } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/dialog";
import { TaskForm, type TaskValues } from "@/components/finance/taskform";
import { cn } from "@/lib/utils";
import { useStore } from "@/store/store";
import { formatDuration, useExtras } from "@/lib/workspaceExtras";
import type { Task } from "@/store/types";
import { Field, sel } from "@/components/ui/form";
import { calcFee } from "@/lib/fees";
import { money } from "@/lib/utils";
import { toastUndoDelete } from "@/lib/undo";
import { InvoiceModal } from "@/components/orders/InvoiceModal";
import type { Order } from "@/store/types";
import { eventTypeKey, getEventTypeOptions } from "@/lib/eventTypes";

type Tab = "all" | "today" | "upcoming" | "overdue" | "completed";
type Col = "todo" | "doing" | "done";
const TABS: { id: Tab; label: string }[] = [{ id: "all", label: "All" }, { id: "today", label: "Today" }, { id: "upcoming", label: "Upcoming" }, { id: "overdue", label: "Overdue" }, { id: "completed", label: "Completed" }];
const COLS: { id: Col; label: string }[] = [{ id: "todo", label: "To do" }, { id: "doing", label: "In progress" }, { id: "done", label: "Done" }];
const prioTone = { high: "danger", medium: "warn", low: "muted" } as const;
const prioRank = { high: 0, medium: 1, low: 2 };
const colOf = (t: Task): Col => (t.done ? "done" : t.doing ? "doing" : "todo");
const todayStr = () => format(new Date(), "yyyy-MM-dd");

export default function Tasks() {
  const { data, add, update, remove } = useStore();
  const { extras, startTimer, stopTimer } = useExtras();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<"list" | "board">(() => (localStorage.getItem("ordinadeck:tasks-view") as "list" | "board") || "list");
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState(""); const [kind, setKind] = useState(""); const [prio, setPrio] = useState(""); const [cat, setCat] = useState("");
  const [form, setForm] = useState<Task | "new" | null>(null);
  const [del, setDel] = useState<Task | null>(null);
  const [switchTarget, setSwitchTarget] = useState<Task | null>(null);
  const [billTask, setBillTask] = useState<Task | null>(null);
  const [billRate, setBillRate] = useState(() => localStorage.getItem("ordinadeck:hourly-rate") || "50");
  const [billClient, setBillClient] = useState("");
  const [billMarketplace, setBillMarketplace] = useState("Direct");
  const [billInvoice, setBillInvoice] = useState<Order | null>(null);
  const [quick, setQuick] = useState(""); const [quickKind, setQuickKind] = useState<"work" | "personal">("work");
  const [perm, setPerm] = useState(() => ("Notification" in window ? Notification.permission : "unsupported"));
  useEffect(() => { if (params.get("new")) { setForm("new"); setParams({}, { replace: true }); } }, [params, setParams]);
  useEffect(() => localStorage.setItem("ordinadeck:tasks-view", view), [view]);

  const today = todayStr();
  const base = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.tasks.filter((t) => (!s || t.title.toLowerCase().includes(s) || t.category.toLowerCase().includes(s)) && (!kind || t.kind === kind) && (!prio || t.priority === prio) && (!cat || t.category === cat));
  }, [data.tasks, q, kind, prio, cat]);
  const inTab = (t: Task, id: Tab) => id === "all" || (id === "completed" ? t.done : !t.done && (id === "today" ? t.due === today : id === "upcoming" ? !!t.due && t.due > today : !!t.due && t.due < today));
  const counts = Object.fromEntries(TABS.map((t) => [t.id, base.filter((x) => inTab(x, t.id)).length]));
  const list = base.filter((t) => inTab(t, tab)).sort((a, b) => Number(a.done) - Number(b.done) || (a.due ?? "9999").localeCompare(b.due ?? "9999") || prioRank[a.priority] - prioRank[b.priority]);
  const filtered = !!(q || kind || prio || cat);

  const taskSeconds = (id: string) => extras.timeLogs.filter((l) => l.entityType === "task" && l.entityId === id).reduce((s, l) => s + l.seconds, 0);
  const isTimerOn = (id: string) => extras.activeTimer?.entityType === "task" && extras.activeTimer.entityId === id;
  const handleTimerClick = (t: Task) => {
    if (isTimerOn(t.id)) {
      const l = stopTimer();
      if (l) toast.success(`Logged ${formatDuration(l.seconds)}`);
      return;
    }
    if (extras.activeTimer) {
      setSwitchTarget(t);
      return;
    }
    startTimer("task", t.id, t.title);
    toast.success("Timer started");
  };
  const confirmSwitchTimer = () => {
    if (!switchTarget) return;
    const prev = extras.activeTimer;
    const prevElapsed = prev ? Math.max(1, Math.round((Date.now() - prev.startedAt) / 1000)) : 0;
    startTimer("task", switchTarget.id, switchTarget.title);
    toast.success(
      prev
        ? `Logged ${formatDuration(prevElapsed)} on "${prev.label}" & started "${switchTarget.title}"`
        : "Timer started",
    );
    setSwitchTarget(null);
  };

  const toggle = (t: Task) => update("tasks", t.id, { done: !t.done, doing: false });
  const move = (t: Task, c: Col) => update("tasks", t.id, { done: c === "done", doing: c === "doing" });
  function save(v: TaskValues) {
    const eventType = getEventTypeOptions(data.tasks).find((option) => option.key === eventTypeKey(v.eventType))?.label ?? v.eventType.trim();
    const patch = { ...v, eventType, due: v.due || undefined, reminder: v.reminder || undefined };
    if (form && form !== "new") { update("tasks", form.id, { ...patch, reminded: patch.reminder === form.reminder ? form.reminded : false }); toast.success("Task updated"); }
    else { add("tasks", { ...patch, done: false, createdAt: new Date().toISOString() }); toast.success("Task added"); }
    setForm(null);
  }
  function quickAdd(e: React.FormEvent) {
    e.preventDefault(); const title = quick.trim(); if (!title) return;
    add("tasks", { title, kind: quickKind, priority: "medium", category: "General", eventType: "General", done: false, createdAt: new Date().toISOString() }); setQuick(""); toast.success("Task added");
  }
  const dueLabel = (t: Task) => t.due && <span className={cn("text-xs", !t.done && t.due < today ? "font-medium text-danger" : "text-subtle")}>{t.due === today ? "Today" : format(parseISO(t.due), "MMM d")}</span>;
  const meta = (t: Task) => {
    const secs = taskSeconds(t.id);
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={prioTone[t.priority]}>{t.priority}</Badge><Badge tone={t.kind === "work" ? "primary" : "muted"}>{t.kind}</Badge>
        <span className="text-xs text-subtle">{t.category}</span>{dueLabel(t)}{t.reminder && !t.done && (
          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-subtle">
            <Bell className="h-2.5 w-2.5" aria-label="Has reminder" />
            <button
              type="button"
              title="Cancel reminder"
              aria-label="Cancel reminder"
              onClick={(e) => {
                e.stopPropagation();
                update("tasks", t.id, { reminder: undefined, reminded: false });
                toast.success("Reminder cancelled");
              }}
              className="hover:text-danger"
            >
              <BellOff className="h-2.5 w-2.5" />
            </button>
          </span>
        )}
        {secs > 0 && <span className="inline-flex items-center gap-0.5 text-xs text-subtle"><Clock className="h-3 w-3" />{formatDuration(secs)}</span>}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <SharedWithMe only="task" />
      <div className="flex flex-wrap items-center gap-2">
        <form onSubmit={quickAdd} className="flex min-w-[260px] flex-1 gap-2">
          <Input className="h-9" placeholder="Quick add a task and press Enter…" value={quick} onChange={(e) => setQuick(e.target.value)} />
          <Segmented id="quick-kind" size="sm" value={quickKind} onChange={(v) => setQuickKind(v)} options={[["work", "Work"], ["personal", "Personal"]]} />
        </form>
        <div className="inline-flex h-9 items-center rounded-xl border bg-surface p-0.5">
          {([["list", List, "List view"], ["board", KanbanSquare, "Board view"]] as const).map(([id, I, l]) => (
            <button key={id} aria-label={l} aria-pressed={view === id} onClick={() => setView(id)} className={cn("flex h-8 w-8 items-center justify-center rounded-lg", view === id ? "bg-primary text-primary-fg" : "text-subtle hover:text-fg")}><I className="h-4 w-4" /></button>))}</div>
        <Button variant="primary" size="sm" onClick={() => setForm("new")}><Plus className="h-4 w-4" />New task</Button>
      </div>
      {perm === "default" && <p className="text-xs text-subtle">Reminders appear in the app while it's open. <button className="text-primary underline" onClick={async () => setPerm(await Notification.requestPermission())}>Enable browser notifications</button> to get them as system alerts too.</p>}

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          {view === "list" && <div className="flex gap-1 overflow-x-auto" role="tablist">{TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={cn("whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium", tab === t.id ? "bg-primary-soft text-primary" : "text-subtle hover:bg-muted")}>{t.label} <span className="opacity-70">{counts[t.id]}</span></button>))}</div>}
          <div className="relative ml-auto min-w-[160px]"><Search className="pointer-events-none absolute left-3 top-[9px] h-[18px] w-[18px] text-subtle" /><Input className="h-9 pl-9" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <Segmented id="tf-kind" size="sm" value={kind} onChange={setKind} options={[["", "All"], ["work", "Work"], ["personal", "Personal"]]} />
          <Segmented id="tf-prio" size="sm" value={prio} onChange={setPrio} options={[["", "Any"], ["high", "High"], ["medium", "Medium"], ["low", "Low"]]} />
          <select aria-label="Category filter" className={cn(sel, "h-9 w-auto")} value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All categories</option>{[...new Set(data.tasks.map((t) => t.category))].sort().map((c) => <option key={c}>{c}</option>)}</select>
          {filtered && <Button size="sm" variant="ghost" onClick={() => { setQ(""); setKind(""); setPrio(""); setCat(""); }}>Clear</Button>}
        </div>

        {view === "list" ? (list.length === 0 ? (
          <EmptyState icon={CheckSquare} title={data.tasks.length === 0 ? "No tasks yet" : "No tasks here"} hint={data.tasks.length === 0 ? "Use quick add above to capture your first task." : "Try another tab or clear the filters."} />
        ) : (
          <ul className="divide-y">{list.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-4 py-3">
              <Checkbox checked={t.done} onChange={() => toggle(t)} aria-label={`Mark "${t.title}" ${t.done ? "not done" : "done"}`} />
              <div className="min-w-0 flex-1"><p className={cn("truncate font-medium", t.done && "text-subtle line-through")}>{t.title}</p>{meta(t)}</div>
              {!t.done && (
                <Button variant="ghost" size="iconSm" className={cn(isTimerOn(t.id) && "text-primary bg-primary-soft")} aria-label={isTimerOn(t.id) ? "Stop timer" : "Start timer"} title={isTimerOn(t.id) ? "Stop timer" : "Start timer"}
                  onClick={() => handleTimerClick(t)}>
                  {isTimerOn(t.id) ? <Square className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5" />}
                </Button>
              )}
              {taskSeconds(t.id) > 0 && (
                <Button variant="ghost" size="iconSm" className="text-success" title="Bill tracked time to order/invoice" aria-label="Bill tracked time" onClick={() => { setBillTask(t); setBillClient(""); setBillMarketplace(data.settings.marketplaces[0]?.name || "Direct"); }}>
                  <DollarSign className="h-3.5 w-3.5" />
                </Button>
              )}
              <Button variant="ghost" size="iconSm" aria-label="Edit" onClick={() => setForm(t)}><Pencil className="h-3.5 w-3.5" /></Button>
              <Button variant="ghost" size="iconSm" className="text-danger" aria-label="Delete" onClick={() => setDel(t)}><Trash2 className="h-3.5 w-3.5" /></Button>
            </li>))}</ul>
        )) : (
          <div className="grid gap-3 p-3 md:grid-cols-3">{COLS.map((col, ci) => {
            const items = base.filter((t) => colOf(t) === col.id).sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || prioRank[a.priority] - prioRank[b.priority]);
            return (
              <div key={col.id} className="min-h-[200px] rounded-lg bg-muted/50 p-2" onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { const t = data.tasks.find((x) => x.id === e.dataTransfer.getData("text/plain")); if (t && colOf(t) !== col.id) move(t, col.id); }}>
                <p className="mb-2 px-1 text-xs font-semibold text-subtle">{col.label} <span className="font-normal">{items.length}</span></p>
                <div className="space-y-2">{items.map((t) => (
                  <div key={t.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", t.id)} className="cursor-grab rounded-md border bg-surface p-2.5 shadow-sm active:cursor-grabbing">
                    <p className={cn("text-sm font-medium", t.done && "text-subtle line-through")}>{t.title}</p><div className="mt-1">{meta(t)}</div>
                    <div className="mt-2 flex items-center justify-between">
                      <div className="flex">
                        <Button variant="ghost" size="iconSm" disabled={ci === 0} aria-label="Move left" onClick={() => move(t, COLS[ci - 1].id)}><ChevronLeft className="h-3.5 w-3.5" /></Button>
                        <Button variant="ghost" size="iconSm" disabled={ci === 2} aria-label="Move right" onClick={() => move(t, COLS[ci + 1].id)}><ChevronRight className="h-3.5 w-3.5" /></Button></div>
                      <div className="flex">
                        {!t.done && (
                          <Button variant="ghost" size="iconSm" className={cn(isTimerOn(t.id) && "text-primary bg-primary-soft")} aria-label={isTimerOn(t.id) ? "Stop timer" : "Start timer"}
                            onClick={() => handleTimerClick(t)}>
                            {isTimerOn(t.id) ? <Square className="h-3 w-3 fill-current" /> : <Play className="h-3 w-3" />}
                          </Button>
                        )}
                        {taskSeconds(t.id) > 0 && (
                          <Button variant="ghost" size="iconSm" className="text-success" title="Bill tracked time" aria-label="Bill tracked time" onClick={() => { setBillTask(t); setBillClient(""); setBillMarketplace(data.settings.marketplaces[0]?.name || "Direct"); }}>
                            <DollarSign className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button variant="ghost" size="iconSm" aria-label="Edit" onClick={() => setForm(t)}><Pencil className="h-3.5 w-3.5" /></Button>
                        <Button variant="ghost" size="iconSm" className="text-danger" aria-label="Delete" onClick={() => setDel(t)}><Trash2 className="h-3.5 w-3.5" /></Button></div>
                    </div></div>))}
                  {items.length === 0 && <p className="py-6 text-center text-xs text-subtle">Drop tasks here</p>}</div>
              </div>);
          })}</div>
        )}
      </Card>

      <Modal open={!!form} onOpenChange={(o) => !o && setForm(null)} title={form === "new" ? "New task" : "Edit task"}>
        {form && <TaskForm initial={form === "new" ? undefined : form} onSubmit={save} onCancel={() => setForm(null)} />}</Modal>
      <Modal open={!!del} onOpenChange={(o) => !o && setDel(null)} title="Delete this task?">
        <p className="text-sm text-subtle">"{del?.title}" will be removed. You can undo right after deleting.</p>
        <div className="mt-5 flex justify-end gap-2"><Button onClick={() => setDel(null)}>Cancel</Button>
          <Button variant="primary" className="bg-danger" onClick={() => {
            if (del) {
              const removed = del;
              remove("tasks", removed.id);
              toastUndoDelete(`Deleted "${removed.title}"`, () => {
                const { id: _id, ...rest } = removed;
                add("tasks", rest);
              });
            }
            setDel(null);
          }}>Delete</Button></div></Modal>
      <Modal open={!!switchTarget} onOpenChange={(o) => !o && setSwitchTarget(null)} title="Switch active timer?">
        <p className="text-sm text-subtle">
          Timer for <span className="font-medium text-fg">"{extras.activeTimer?.label}"</span> is currently running
          {extras.activeTimer ? ` (${formatDuration(Math.max(1, Math.round((Date.now() - extras.activeTimer.startedAt) / 1000)))})` : ""}.
          Stopping it will save its time to your logs before starting <span className="font-medium text-fg">"{switchTarget?.title}"</span>.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={() => setSwitchTarget(null)}>Cancel</Button>
          <Button variant="primary" onClick={confirmSwitchTimer}>Stop &amp; Start</Button>
        </div>
      </Modal>

      <Modal open={!!billTask} onOpenChange={(o) => !o && setBillTask(null)} title="Bill tracked time to order" description="Convert task hours into an order and invoice using your hourly rate.">
        {billTask && (() => {
          const secs = taskSeconds(billTask.id);
          const hrs = secs / 3600;
          const rateNum = Number(billRate) || 0;
          const gross = Math.round(hrs * rateNum * 100) / 100;
          const mpObj = data.settings.marketplaces.find((m) => m.name === billMarketplace);
          const feePct = mpObj?.feePct ?? 0;
          const { fee, net } = calcFee(gross, feePct);
          const createOrderFromTask = (openInv: boolean) => {
            if (gross <= 0) return;
            localStorage.setItem("ordinadeck:hourly-rate", billRate);
            const orderPayload: Omit<Order, "id"> = {
              title: billTask.title,
              client: billClient.trim(),
              marketplace: billMarketplace || "Direct",
              description: `Time billed: ${formatDuration(secs)} (${hrs.toFixed(2)} hrs @ ${money(rateNum, data.settings.currency)}/hr)`,
              gross,
              currency: data.settings.currency,
              feePct,
              fee,
              net,
              orderDate: today,
              dueDate: billTask.due || today,
              delivery: billTask.done ? "completed" : "active",
              payment: "unpaid",
              notes: `Generated from task timer`,
            };
            const newId = add("orders", orderPayload);
            setBillTask(null);
            toast.success(`Created order for ${money(gross, data.settings.currency)}`);
            if (openInv) setBillInvoice({ id: newId, ...orderPayload });
          };
          return (
            <div className="space-y-4 text-sm">
              <div className="rounded-lg border bg-muted/40 p-3 text-xs space-y-1">
                <p className="font-semibold text-fg">{billTask.title}</p>
                <p>Tracked: <strong>{formatDuration(secs)}</strong> ({hrs.toFixed(2)} hrs) → Gross: <strong className="text-success">{money(gross, data.settings.currency)}</strong></p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={`Hourly rate (${data.settings.currency}/hr)`}>
                  <Input type="number" min="1" step="0.01" value={billRate} onChange={(e) => setBillRate(e.target.value)} />
                </Field>
                <Field label="Client">
                  <Input placeholder="e.g. Acme Co" value={billClient} onChange={(e) => setBillClient(e.target.value)} />
                </Field>
              </div>
              <Field label="Marketplace">
                <select className={sel} value={billMarketplace} onChange={(e) => setBillMarketplace(e.target.value)}>
                  {[...new Set([...data.settings.marketplaces.map((m) => m.name), "Direct"])].map((m) => <option key={m}>{m}</option>)}
                </select>
              </Field>
              <div className="flex flex-wrap justify-end gap-2">
                <Button onClick={() => setBillTask(null)}>Cancel</Button>
                <Button disabled={gross <= 0} onClick={() => createOrderFromTask(false)}>Create Order</Button>
                <Button variant="primary" disabled={gross <= 0} onClick={() => createOrderFromTask(true)}>Create &amp; Open Invoice</Button>
              </div>
            </div>
          );
        })()}
      </Modal>
      <InvoiceModal open={!!billInvoice} onOpenChange={(o) => !o && setBillInvoice(null)} order={billInvoice} workspaceName={data.settings.name} />
    </div>
  );
}
