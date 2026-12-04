import { useMemo, useState } from "react";
import {
  addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameDay,
  isSameMonth, isToday, isValid, parseISO, startOfMonth, startOfWeek, subMonths,
} from "date-fns";
import {
  ArrowLeft, ArrowRight, CalendarDays, Check, Clock3, Plus,
} from "lucide-react";
import { useStore } from "@/store/store";
import type { Task } from "@/store/types";
import { Button, Card, Input } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { eventTypeKey, getEventTypeOptions, taskEventType } from "@/lib/eventTypes";

type CalendarEvent = {
  id: string;
  title: string;
  date: string;
  eventType?: string;
  eventTypeKey?: string;
  source: "task" | "order" | "subscription";
  detail?: string;
  done?: boolean;
  task?: Task;
};
const eventTones = [
  { color: "text-blue-700 dark:text-blue-300", dot: "bg-blue-500", soft: "bg-blue-50 border-blue-200 dark:bg-blue-500/15 dark:border-blue-400/20", accent: "border-l-blue-500" },
  { color: "text-violet-700 dark:text-violet-300", dot: "bg-violet-500", soft: "bg-violet-50 border-violet-200 dark:bg-violet-500/15 dark:border-violet-400/20", accent: "border-l-violet-500" },
  { color: "text-emerald-700 dark:text-emerald-300", dot: "bg-emerald-500", soft: "bg-emerald-50 border-emerald-200 dark:bg-emerald-500/15 dark:border-emerald-400/20", accent: "border-l-emerald-500" },
  { color: "text-amber-700 dark:text-amber-300", dot: "bg-amber-500", soft: "bg-amber-50 border-amber-200 dark:bg-amber-500/15 dark:border-amber-400/20", accent: "border-l-amber-500" },
  { color: "text-rose-700 dark:text-rose-300", dot: "bg-rose-500", soft: "bg-rose-50 border-rose-200 dark:bg-rose-500/15 dark:border-rose-400/20", accent: "border-l-rose-500" },
];
const eventTone = (event: CalendarEvent) => {
  if (event.source === "subscription") return eventTones[3];
  if (event.source === "order") return eventTones[0];
  let hash = 0;
  for (const char of event.eventTypeKey ?? "") hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return eventTones[(hash >>> 0) % eventTones.length];
};
const iso = (d: Date) => format(d, "yyyy-MM-dd");

export default function CalendarPage() {
  const { data, add, update } = useStore();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [selected, setSelected] = useState(() => new Date());
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("General");
  const [eventType, setEventType] = useState("General");
  const [kind, setKind] = useState<"work" | "personal">("work");
  const [selectedEventType, setSelectedEventType] = useState<string | null>(null);
  const eventTypes = getEventTypeOptions(data.tasks);
  const activeEventType = eventTypes.some((option) => option.key === selectedEventType) ? selectedEventType : null;

  const events = useMemo<CalendarEvent[]>(() => {
    const taskEvents: CalendarEvent[] = data.tasks.filter((t) => !!t.due).map((t) => {
      const type = taskEventType(t);
      return {
      id: t.id, title: t.title, date: t.due!, eventType: type, eventTypeKey: eventTypeKey(type), source: "task", done: t.done, task: t,
      detail: `${t.priority} priority · ${t.category}`,
    }; });
    const orderEvents: CalendarEvent[] = data.orders.filter((o) => !!o.dueDate && !["completed", "cancelled"].includes(o.delivery)).map((o) => ({
      id: o.id, title: o.title, date: o.dueDate!, source: "order",
      detail: `${o.client || "Client"} · ${o.delivery} order`,
    }));
    const renewalEvents: CalendarEvent[] = data.subscriptions.filter((s) => s.status === "active" && !!s.nextBilling).map((s) => ({
      id: s.id, title: `${s.name} renewal`, date: s.nextBilling, source: "subscription",
      detail: `${s.currency} ${s.amount.toLocaleString()} · ${s.cycle}`,
    }));
    return [...taskEvents, ...orderEvents, ...renewalEvents].sort((a, b) => a.date.localeCompare(b.date));
  }, [data.tasks, data.orders, data.subscriptions]);

  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(month), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(month), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [month]);
  const monthEvents = events.filter((event) => isSameMonth(parseISO(event.date), month));
  const counts = new Map(eventTypes.map((option) => [option.key, monthEvents.filter((event) => event.eventTypeKey === option.key).length]));
  const visibleEvents = activeEventType ? events.filter((event) => event.eventTypeKey === activeEventType) : events;
  const visibleMonthEvents = activeEventType ? monthEvents.filter((event) => event.eventTypeKey === activeEventType) : monthEvents;
  const selectedEvents = visibleEvents.filter((event) => event.date === iso(selected));
  const todayEvents = visibleEvents.filter((event) => event.date === iso(new Date()));
  const today = iso(new Date());
  const upcomingEvents = data.tasks.filter((task) => {
    if (task.done || !task.due) return false;
    const dueDate = parseISO(task.due);
    return isValid(dueDate) && iso(dueDate) > today;
  }).length;
  const completedEvents = visibleEvents.filter((event) => event.done).length;

  const saveEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !eventType.trim()) return;
    const canonicalType = eventTypes.find((option) => option.key === eventTypeKey(eventType))?.label ?? eventType.trim();
    add("tasks", {
      title: title.trim(), kind, priority: "medium", category: category.trim() || "General", eventType: canonicalType,
      due: iso(selected), done: false, createdAt: new Date().toISOString(),
    });
    toast.success("Calendar event added");
    setTitle(""); setCategory("General"); setEventType("General"); setKind("work"); setAdding(false);
  };
  const toggleTask = (event: CalendarEvent) => {
    if (event.source !== "task" || !event.task) return;
    update("tasks", event.task.id, { done: !event.task.done, doing: false });
  };

  return (
    <div className="space-y-5">
      <section className="calendar-hero">
        <div className="calendar-hero-copy">
          <div className="calendar-eyebrow"><CalendarDays className="h-4 w-4" /> WORKSPACE PLANNER</div>
          <h1>Plan the month ahead</h1>
          <p>Tasks, meetings and renewals—organized in one clear view.</p>
        </div>
        <Button variant="primary" className="calendar-add-button" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> New event</Button>
        <div className="calendar-stats" aria-label="Calendar summary">
          <div className="calendar-stat">
            <span className="calendar-stat-icon calendar-stat-icon-today"><Clock3 className="h-4 w-4" /></span>
            <div><strong>{todayEvents.length}</strong><span>Today</span></div>
          </div>
          <div className="calendar-stat">
            <span className="calendar-stat-icon calendar-stat-icon-upcoming"><CalendarDays className="h-4 w-4" /></span>
            <div><strong>{upcomingEvents}</strong><span>Upcoming</span></div>
          </div>
          <div className="calendar-stat">
            <span className="calendar-stat-icon calendar-stat-icon-done"><Check className="h-4 w-4" /></span>
            <div><strong>{completedEvents}</strong><span>Completed</span></div>
          </div>
        </div>
      </section>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_330px]">
        <Card className="overflow-hidden shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-4">
            <div className="flex items-center gap-3">
              <div className="flex items-center rounded-lg border bg-muted/40 p-1">
                <button aria-label="Previous month" onClick={() => setMonth((m) => startOfMonth(subMonths(m, 1)))} className="rounded-md p-2 text-subtle transition hover:bg-muted hover:text-fg"><ArrowLeft className="h-4 w-4" /></button>
                <button onClick={() => { setMonth(startOfMonth(new Date())); setSelected(new Date()); }} className="rounded-md px-3 py-1.5 text-xs font-semibold text-fg hover:bg-muted">Today</button>
                <button aria-label="Next month" onClick={() => setMonth((m) => startOfMonth(addMonths(m, 1)))} className="rounded-md p-2 text-subtle transition hover:bg-muted hover:text-fg"><ArrowRight className="h-4 w-4" /></button>
              </div>
              <h2 className="text-lg font-semibold tracking-tight">{format(month, "MMMM yyyy")}</h2>
            </div>
            <div aria-label="Filter calendar events by type" className="flex flex-wrap items-center gap-1.5">
              <button type="button" aria-pressed={!activeEventType} onClick={() => setSelectedEventType(null)}
                className={cn("rounded-full border px-2.5 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60",
                  !activeEventType ? "border-primary/20 bg-primary-soft text-primary" : "text-subtle hover:border-primary/30 hover:text-fg")}>
                All <span className="ml-1 min-w-4 rounded-full bg-muted px-1 text-center text-[10px] text-subtle">{monthEvents.length}</span>
              </button>
              {eventTypes.map((option) => {
                const meta = eventTone({ id: option.key, title: "", date: "", eventTypeKey: option.key, source: "task" });
                const active = activeEventType === option.key;
                return <button key={option.key} type="button" aria-pressed={active} onClick={() => setSelectedEventType(option.key)}
                  className={cn("flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60",
                    active ? cn("bg-surface", meta.color, meta.soft.split(" ").find((token) => token.startsWith("border-"))) : "text-subtle hover:border-primary/30 hover:text-fg")}>
                  <span className={cn("h-2 w-2 rounded-full", meta.dot, !active && "opacity-35")} />
                  {option.label}
                  <span className="min-w-4 rounded-full bg-muted px-1 text-center text-[10px] text-subtle">{counts.get(option.key) ?? 0}</span>
                </button>;
              })}
            </div>
          </div>
          <div className="overflow-x-auto">
          <div className="min-w-[700px]">
          <div className="grid grid-cols-7 border-b bg-muted/30">
            {["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map((day) => <div key={day} className="px-3 py-3 text-[10px] font-semibold tracking-[0.12em] text-subtle">{day}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {days.map((day, index) => {
              const dateKey = iso(day);
              const dayEvents = visibleEvents.filter((event) => event.date === dateKey);
              const active = isSameDay(day, selected);
              return (
                <button key={dateKey} onClick={() => setSelected(day)}
                  className={cn(
                    "group relative min-h-[104px] border-b border-r p-2 text-left transition-colors sm:min-h-[118px] sm:p-2.5",
                    !isSameMonth(day, month) && "bg-muted/25 text-subtle/60",
                    isSameMonth(day, month) && "bg-surface hover:bg-muted/50",
                    active && "z-[1] bg-primary-soft ring-2 ring-inset ring-primary/70",
                    isToday(day) && !active && "bg-primary-soft/50",
                    index % 7 === 6 && "border-r-0"
                  )}>
                  <span className={cn("flex h-6 min-w-6 items-center justify-center rounded-lg px-1 text-xs font-semibold",
                    active && "bg-primary text-primary-fg",
                    isToday(day) && !active && "bg-primary-soft text-primary",
                    !isSameMonth(day, month) && "text-subtle/60")}>{format(day, "d")}</span>
                  <div className="mt-1.5 space-y-1">
                    {dayEvents.slice(0, 2).map((event) => (
                      <div key={`${event.source}-${event.id}`} className={cn("truncate rounded-md border px-1.5 py-1.5 text-[9px] font-semibold leading-none sm:text-[10px]", eventTone(event).soft, eventTone(event).color, event.done && "opacity-50 line-through")}>
                        {event.source === "subscription" ? "↻ " : ""}{event.title}
                      </div>
                    ))}
                    {dayEvents.length > 2 && <p className="px-1 text-[9px] font-medium text-subtle">+{dayEvents.length - 2} more</p>}
                  </div>
                  {dayEvents.length > 0 && <span className="absolute bottom-2 right-2 h-1.5 w-1.5 rounded-full bg-primary/50" />}
                </button>
              );
            })}
          </div>
          </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/20 px-4 py-3 text-[11px] text-subtle">
            <span>{visibleMonthEvents.length} item{visibleMonthEvents.length === 1 ? "" : "s"} shown this month</span>
            <span>{monthEvents.length} total event{monthEvents.length === 1 ? "" : "s"}</span>
          </div>
        </Card>

        <Card className="overflow-hidden shadow-sm">
          <div className="flex items-center justify-between gap-2 border-b px-5 py-4">
            <div>
              <p className="text-sm font-semibold">{format(selected, "EEE, MMM d")}</p>
              <p className="mt-1 text-[11px] text-subtle">{selectedEvents.length} item{selectedEvents.length === 1 ? "" : "s"} scheduled</p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus className="h-3.5 w-3.5" /> Add</Button>
          </div>
          <div className="min-h-[260px] p-4">
            {selectedEvents.length === 0 ? (
              <div className="flex min-h-[220px] flex-col items-center justify-center text-center">
                <div className="relative mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-dashed bg-muted/40"><span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-surface bg-primary" /><CalendarDays className="h-5 w-5 text-subtle" /></div>
                <p className="text-sm font-medium">Nothing on this day.</p>
                <p className="mt-1 max-w-[210px] text-xs leading-relaxed text-subtle">Add a task, meeting or personal reminder to plan your day.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {selectedEvents.map((event) => {
                  const meta = eventTone(event);
                  return <div key={`${event.source}-${event.id}`} className={cn("flex gap-3 rounded-xl border border-l-2 bg-surface p-3 transition-colors hover:bg-muted/40", meta.accent)}>
                    <div className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", meta.soft, meta.color)}><CalendarDays className="h-4 w-4" /></div>
                    <div className="min-w-0 flex-1">
                      <p className={cn("truncate text-sm font-medium", event.done && "line-through opacity-60")}>{event.title}</p>
                      <p className="mt-1 text-[11px] text-subtle">{event.detail}</p>
                      <p className="mt-1 text-[10px] font-medium text-subtle">{event.eventType ?? (event.source === "order" ? "Order" : "Subscription")}</p>
                    </div>
                    {event.source === "task" && <button type="button" aria-label={event.done ? "Mark task incomplete" : "Mark task complete"} aria-pressed={!!event.done} onClick={() => toggleTask(event)}
                      className="group mt-1 flex h-9 w-9 shrink-0 items-center justify-center self-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-surface">
                      <span className={cn("flex h-[18px] w-[18px] items-center justify-center rounded-full border-[1.5px] transition-all duration-200 ease-out motion-reduce:transition-none",
                        event.done
                          ? "border-success/45 bg-success/15 text-success"
                          : "border-border/80 bg-surface text-transparent group-hover:border-primary/55 group-hover:bg-primary-soft group-hover:scale-105")}>
                        {event.done && <Check className="h-3 w-3 stroke-[2.5]" />}
                      </span>
                    </button>}
                  </div>;
                })}
              </div>
            )}
          </div>
          <div className="border-t px-5 py-3 text-[11px] text-subtle"><Clock3 className="mr-1.5 inline h-3.5 w-3.5" /> Events are linked to your tasks, orders and subscriptions.</div>
        </Card>
      </div>

      <Modal open={adding} onOpenChange={setAdding} title="Add calendar event" description={`Schedule something for ${format(selected, "MMMM d, yyyy")}.`}>
        <form onSubmit={saveEvent} className="space-y-4">
          <div><label className="mb-1.5 block text-xs font-medium text-subtle">Event title</label><Input autoFocus placeholder="e.g. Client discovery call" value={title} onChange={(e) => setTitle(e.target.value)} required /></div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div><label className="mb-1.5 block text-xs font-medium text-subtle">Event type</label><Input list="calendar-event-types" value={eventType} onChange={(e) => setEventType(e.target.value)} required /></div>
            <div><label className="mb-1.5 block text-xs font-medium text-subtle">Task type</label><select className="h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm" value={kind} onChange={(e) => { const value = e.target.value as "work" | "personal"; setKind(value); if (value === "personal") setCategory("Personal"); else if (category === "Personal") setCategory("General"); }}><option value="work">Work</option><option value="personal">Personal</option></select></div>
            <div><label className="mb-1.5 block text-xs font-medium text-subtle">Category</label><select className="h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm" value={category} onChange={(e) => setCategory(e.target.value)}><option>General</option><option>Meeting</option><option>Client</option><option>Billing</option><option>Admin</option><option>Personal</option></select></div>
          </div>
          <datalist id="calendar-event-types">{eventTypes.map((type) => <option key={type.key} value={type.label} />)}</datalist>
          <div><label className="mb-1.5 block text-xs font-medium text-subtle">Date</label><Input type="date" value={iso(selected)} onChange={(e) => e.target.value && setSelected(parseISO(e.target.value))} /></div>
          <div className="flex justify-end gap-2 pt-1"><Button type="button" onClick={() => setAdding(false)}>Cancel</Button><Button type="submit" variant="primary" disabled={!title.trim() || !eventType.trim()}><Plus className="h-4 w-4" /> Add to calendar</Button></div>
        </form>
      </Modal>
    </div>
  );
}
