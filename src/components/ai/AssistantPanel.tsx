import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FaTelegram, FaWhatsapp } from "react-icons/fa6";
import { Check, Mail } from "lucide-react";
import { cn } from "@/lib/utils";
import { useStore } from "@/store/store";
import { useExtras } from "@/lib/workspaceExtras";
import { cloudEnabled } from "@/lib/supabase";
import { fetchWhatsAppAgentStatus, type AgentConnectionStatus } from "@/lib/whatsappAgent";

type Range = "week" | "month";

const card = "rounded-2xl border border-border bg-surface p-4 shadow-sm";
const title = "text-sm font-semibold tracking-tight text-fg";
const link = "text-xs font-medium text-primary hover:underline";

const startOf = (r: Range) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (r === "week") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  else d.setDate(1);
  return d.getTime();
};

const timeLabel = (iso?: string) => {
  if (!iso || !iso.includes("T")) return "";
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
};

const isToday = (iso?: string) => {
  if (!iso) return false;
  const d = new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso);
  return !isNaN(d.getTime()) && d.toDateString() === new Date().toDateString();
};

function TodayTasks() {
  const { data, update } = useStore();
  const tasks = useMemo(() => {
    const today = data.tasks.filter((t) => isToday(t.due) || isToday(t.reminder));
    return today
      .sort((a, b) => Number(a.done) - Number(b.done) || (a.reminder || a.due || "").localeCompare(b.reminder || b.due || ""))
      .slice(0, 5);
  }, [data.tasks]);

  return (
    <section className={card} aria-label="Today's tasks">
      <div className="mb-3 flex items-center justify-between">
        <h2 className={title}>Today's tasks</h2>
        <Link to="/tasks" className={link}>View all</Link>
      </div>
      {tasks.length === 0 ? (
        <p className="rounded-xl bg-muted/60 px-3 py-4 text-xs leading-relaxed text-subtle">
          No tasks due today. Type "Remind me to…" in chat to add one.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-xl bg-muted/40">
          {tasks.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-3 py-2.5">
              <button
                type="button"
                role="checkbox"
                aria-checked={t.done}
                aria-label={t.done ? `Mark "${t.title}" not done` : `Mark "${t.title}" done`}
                onClick={() => update("tasks", t.id, { done: !t.done })}
                className={cn(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
                  t.done ? "border-primary bg-primary text-white" : "border-border bg-surface hover:border-primary",
                )}
              >
                {t.done && <Check className="h-3 w-3" strokeWidth={3} />}
              </button>
              <span className={cn("min-w-0 flex-1 truncate text-[13px]", t.done ? "text-subtle line-through" : "text-fg")}>
                {t.title}
              </span>
              <span className="shrink-0 text-xs tabular-nums text-subtle">{timeLabel(t.reminder) || timeLabel(t.due)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Productivity() {
  const { data } = useStore();
  const { extras } = useExtras();
  const [range, setRange] = useState<Range>("week");

  const s = useMemo(() => {
    const from = startOf(range);
    const inRange = (iso?: string) => !!iso && new Date(iso).getTime() >= from;
    const due = data.tasks.filter((t) => inRange(t.due) || inRange(t.createdAt));
    const done = due.filter((t) => t.done).length;
    const seconds = (extras.timeLogs ?? []).filter((l) => inRange(l.createdAt)).reduce((a, l) => a + l.seconds, 0);
    const mins = Math.round(seconds / 60);
    const delivered = data.orders.filter((o) => o.delivery === "completed" && inRange(o.dueDate || o.orderDate)).length;
    return { pct: due.length ? Math.round((done / due.length) * 100) : 0, done, total: due.length, mins, delivered };
  }, [data.tasks, data.orders, extras.timeLogs, range]);

  const R = 46;
  const C = 2 * Math.PI * R;
  const focus = s.mins >= 60 ? `${Math.floor(s.mins / 60)}h ${String(s.mins % 60).padStart(2, "0")}m` : `${s.mins}m`;

  return (
    <section className={card} aria-label="Productivity">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className={title}>Productivity</h2>
        <select
          value={range}
          onChange={(e) => setRange(e.target.value as Range)}
          aria-label="Productivity period"
          className="rounded-lg border border-border bg-surface px-2 py-1 text-xs text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
        >
          <option value="week">This week</option>
          <option value="month">This month</option>
        </select>
      </div>
      <div className="flex items-center gap-4">
        <div className="relative h-[104px] w-[104px] shrink-0">
          <svg viewBox="0 0 104 104" className="h-full w-full -rotate-90" role="img" aria-label={`${s.pct}% of tasks completed`}>
            <circle cx="52" cy="52" r={R} fill="none" stroke="currentColor" className="text-border" strokeWidth="8" />
            <circle
              cx="52" cy="52" r={R} fill="none" stroke="#12A6A8" strokeWidth="8" strokeLinecap="round"
              strokeDasharray={C} strokeDashoffset={C * (1 - s.pct / 100)}
              style={{ transition: "stroke-dashoffset .5s ease" }}
            />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-xl font-bold tabular-nums text-fg">{s.pct}%</span>
        </div>
        <dl className="min-w-0 flex-1 space-y-2 text-xs">
          <div><dt className="text-subtle">Tasks completed</dt><dd className="text-base font-semibold tabular-nums text-fg">{s.done}<span className="text-xs font-normal text-subtle"> / {s.total}</span></dd></div>
          <div><dt className="text-subtle">Focus time</dt><dd className="text-base font-semibold tabular-nums text-fg">{focus}</dd></div>
          <div><dt className="text-subtle">Orders delivered</dt><dd className="text-base font-semibold tabular-nums text-fg">{s.delivered}</dd></div>
        </dl>
      </div>
    </section>
  );
}

type Tone = "on" | "off" | "warn";
const TONE: Record<Tone, string> = {
  on: "bg-success/15 text-success",
  off: "bg-muted text-subtle",
  warn: "bg-warn/15 text-warn",
};

function Integrations() {
  const { extras } = useExtras();
  const [wa, setWa] = useState<AgentConnectionStatus | "loading">(cloudEnabled ? "loading" : "not_connected");

  useEffect(() => {
    if (!cloudEnabled) return;
    let live = true;
    fetchWhatsAppAgentStatus()
      .then((r) => live && setWa(r.connection.connection_status))
      .catch(() => live && setWa("not_connected"));
    return () => { live = false; };
  }, []);

  const waLabel = wa === "loading" ? "Checking" : wa === "connected" ? "Connected" : wa === "not_connected" ? "Not connected" : "Needs attention";
  const waTone: Tone = wa === "connected" ? "on" : wa === "not_connected" || wa === "loading" ? "off" : "warn";

  const tgOn = Boolean(extras.telegramChatId.trim() && extras.telegramEnabled);
  const emOn = Boolean(extras.emailNotificationsEnabled && extras.notificationEmail.trim());

  const rows: { key: string; name: string; icon: React.ReactNode; label: string; tone: Tone; to: string }[] = [
    { key: "wa", name: "WhatsApp", icon: <FaWhatsapp className="h-5 w-5 text-[#25D366]" />, label: waLabel, tone: waTone, to: "/settings#agent" },
    { key: "tg", name: "Telegram", icon: <FaTelegram className="h-5 w-5 text-[#2AABEE]" />, label: tgOn ? "Connected" : "Not connected", tone: tgOn ? "on" : "off", to: "/settings#notifications" },
    { key: "em", name: "Email", icon: <Mail className="h-5 w-5 text-amber-500" />, label: emOn ? "Connected" : "Not connected", tone: emOn ? "on" : "off", to: "/settings#email" },
  ];

  return (
    <section className={card} aria-label="Integrations">
      <div className="mb-3 flex items-center justify-between">
        <h2 className={title}>Integrations</h2>
        <Link to="/settings" className={link}>Manage</Link>
      </div>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.key}>
            <Link
              to={r.to}
              className="flex items-center gap-3 rounded-xl bg-muted/50 px-3 py-2.5 transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface">{r.icon}</span>
              <span className="flex-1 text-[13px] font-medium text-fg">{r.name}</span>
              <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", TONE[r.tone])}>{r.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AssistantPanel() {
  return (
    <aside className="no-scrollbar hidden min-h-0 w-[320px] shrink-0 flex-col gap-4 overflow-y-auto xl:flex" aria-label="Assistant side panel">
      <TodayTasks />
      <Productivity />
      <Integrations />
    </aside>
  );
}
