import { useCallback, useEffect, useState } from "react";
import { FaWhatsapp } from "react-icons/fa6";
import { toast } from "sonner";
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  Eye,
  EyeOff,
  History,
  Info,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Unplug,
} from "lucide-react";
import { useAuth } from "@/auth/AuthProvider";
import { Button, Card, Input } from "@/components/ui/primitives";
import {
  cancelWhatsAppReminder,
  connectWhatsAppAgent,
  createCustomWhatsAppReminder,
  DEFAULT_PREFERENCES,
  disconnectWhatsAppAgent,
  fetchWhatsAppAgentStatus,
  saveWhatsAppPreferences,
  sendTestWhatsAppReminder,
  verifyWhatsAppAgent,
  type AgentConnectionStatus,
  type WhatsAppAgentAudit,
  type WhatsAppAgentConnection,
  type WhatsAppAgentLog,
  type WhatsAppNotificationPreferences,
  type WhatsAppReminder,
} from "@/lib/whatsappAgent";

const STATUS_META: Record<
  AgentConnectionStatus,
  { label: string; tone: string }
> = {
  not_connected: {
    label: "Not Connected",
    tone: "bg-slate-500/15 text-slate-600 dark:text-slate-300",
  },
  connecting: {
    label: "Connecting",
    tone: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
  },
  connected: {
    label: "Connected",
    tone: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  },
  connection_error: {
    label: "Connection Error",
    tone: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
  },
  reconnection_required: {
    label: "Reconnection Required",
    tone: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  },
  unsupported: {
    label: "Unsupported / Unavailable",
    tone: "bg-orange-500/15 text-orange-600 dark:text-orange-400",
  },
};

const NOTIFICATION_TOGGLES: {
  key: keyof WhatsAppNotificationPreferences;
  label: string;
  desc: string;
}[] = [
  {
    key: "daily_summary_enabled",
    label: "Daily Business Summary",
    desc: "Morning recap of pending tasks, deadlines, active orders, and outstanding payments.",
  },
  {
    key: "task_reminders_enabled",
    label: "Task Deadline Reminders",
    desc: "Alerts when tasks are due today or overdue.",
  },
  {
    key: "pending_task_notifications_enabled",
    label: "Pending Task Notifications",
    desc: "Periodic nudges for open high-priority tasks.",
  },
  {
    key: "order_updates_enabled",
    label: "Order Updates",
    desc: "Notifications when orders are created or status changes.",
  },
  {
    key: "payment_reminders_enabled",
    label: "Payment Due Reminders",
    desc: "Alerts for unpaid or partially paid orders nearing due dates.",
  },
  {
    key: "subscription_reminders_enabled",
    label: "Subscription Renewal Alerts",
    desc: "Advance warning before recurring subscriptions renew.",
  },
  {
    key: "income_notifications_enabled",
    label: "Income Notifications",
    desc: "Confirmation alerts when new income is recorded.",
  },
  {
    key: "expense_notifications_enabled",
    label: "Expense Notifications",
    desc: "Alerts when new expenses are logged.",
  },
  {
    key: "custom_reminders_enabled",
    label: "Custom Reminders",
    desc: "Deliver one-time and recurring reminders created in OrdinaDeck or WhatsApp.",
  },
];

export function WhatsAppAgentSection() {
  const auth = useAuth();
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);

  const [apiKeyInput, setApiKeyInput] = useState("");
  const [agentNameInput, setAgentNameInput] = useState(
    "OrdinaDeck Personal Agent",
  );
  const [showKey, setShowKey] = useState(false);

  const [connection, setConnection] = useState<WhatsAppAgentConnection>({
    connection_status: "not_connected",
    creator_linked: false,
  });
  const [prefs, setPrefs] =
    useState<WhatsAppNotificationPreferences>(DEFAULT_PREFERENCES);
  const [reminders, setReminders] = useState<WhatsAppReminder[]>([]);
  const [logs, setLogs] = useState<WhatsAppAgentLog[]>([]);
  const [audit, setAudit] = useState<WhatsAppAgentAudit[]>([]);

  const [remTitle, setRemTitle] = useState("");
  const [remDate, setRemDate] = useState("");
  const [remRecurrence, setRemRecurrence] = useState<
    "" | "daily" | "weekly" | "monthly"
  >("");
  const [addingReminder, setAddingReminder] = useState(false);

  const loadStatus = useCallback(async () => {
    if (!auth.enabled || !auth.userId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await fetchWhatsAppAgentStatus();
      setConnection(data.connection);
      if (data.preferences)
        setPrefs({ ...DEFAULT_PREFERENCES, ...data.preferences });
      setReminders(data.reminders);
      setLogs(data.logs);
      setAudit(data.audit);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [auth.enabled, auth.userId]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (
      !auth.enabled ||
      !auth.userId ||
      connection.connection_status !== "connected" ||
      connection.creator_linked
    )
      return;
    const id = window.setInterval(() => {
      void loadStatus();
    }, 5000);
    return () => window.clearInterval(id);
  }, [
    auth.enabled,
    auth.userId,
    connection.connection_status,
    connection.creator_linked,
    loadStatus,
  ]);

  const handleConnect = async () => {
    if (!apiKeyInput.trim())
      return toast.error("Paste your WhatsApp Agent API key first.");
    setConnecting(true);
    setConnection((prev) => ({ ...prev, connection_status: "connecting" }));
    try {
      const res = await connectWhatsAppAgent(
        apiKeyInput.trim(),
        agentNameInput.trim(),
      );
      setConnection(res.connection);
      setApiKeyInput("");
      toast.success(res.message || "WhatsApp AI Agent connected.");
      await loadStatus();
    } catch (err) {
      const e = err as Error & { connection_status?: AgentConnectionStatus };
      setConnection((prev) => ({
        ...prev,
        connection_status: e.connection_status || "connection_error",
        last_error: e.message,
      }));
      toast.error(e.message);
    } finally {
      setConnecting(false);
    }
  };

  const handleVerify = async () => {
    setVerifying(true);
    try {
      const res = await verifyWhatsAppAgent();
      setConnection(res.connection);
      toast.success(res.message || "Connection verified.");
      await loadStatus();
    } catch (err) {
      toast.error((err as Error).message);
      await loadStatus();
    } finally {
      setVerifying(false);
    }
  };

  const handleDisconnect = async () => {
    if (
      !window.confirm(
        "Disconnect your Personal WhatsApp AI Agent? Stored credentials will be removed.",
      )
    )
      return;
    setDisconnecting(true);
    try {
      await disconnectWhatsAppAgent();
      setConnection({
        connection_status: "not_connected",
        creator_linked: false,
      });
      toast.success("WhatsApp AI Agent disconnected.");
      await loadStatus();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setDisconnecting(false);
    }
  };

  const handleSavePrefs = async (
    nextPrefs: WhatsAppNotificationPreferences,
  ) => {
    setPrefs(nextPrefs);
    if (!auth.userId) return;
    setSavingPrefs(true);
    try {
      await saveWhatsAppPreferences(auth.userId, nextPrefs);
      toast.success("Preferences saved");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleAddReminder = async () => {
    if (!auth.userId || !remTitle.trim() || !remDate) {
      return toast.error("Enter a reminder title and date/time.");
    }
    setAddingReminder(true);
    try {
      await createCustomWhatsAppReminder(auth.userId, {
        title: remTitle,
        scheduled_at: remDate,
        timezone: prefs.timezone,
        recurrence_rule: remRecurrence,
      });
      setRemTitle("");
      setRemDate("");
      setRemRecurrence("");
      toast.success("Reminder scheduled");
      await loadStatus();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setAddingReminder(false);
    }
  };

  const handleTestSend = async () => {
    setSendingTest(true);
    try {
      const res = await sendTestWhatsAppReminder(
        "OrdinaDeck test reminder: Your WhatsApp AI Agent connection is working.",
      );
      if (res.ok) toast.success("Test reminder sent to your WhatsApp Agent!");
      else toast.error(res.error || "Could not send test reminder.");
      await loadStatus();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSendingTest(false);
    }
  };

  const statusInfo =
    STATUS_META[connection.connection_status] || STATUS_META.not_connected;
  const isConnected = connection.connection_status === "connected";

  return (
    <Card
      id="settings-integrations"
      className="scroll-mt-5 rounded-2xl p-5 sm:p-6 space-y-6"
    >
      {/* A. Integration Overview Card */}
      <div className="rounded-2xl border border-emerald-500/20 bg-gradient-to-br from-emerald-500/[0.07] via-teal-500/[0.04] to-transparent p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#25D366] text-white shadow-sm">
              <FaWhatsapp className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold">WhatsApp AI Agent</h3>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusInfo.tone}`}
                >
                  {isConnected ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <AlertTriangle className="h-3 w-3" />
                  )}
                  {statusInfo.label}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-subtle">
                Connect your personal WhatsApp Agent (
                <span className="font-medium text-ink">Settings → Agents</span>)
                to query business metrics, manage orders &amp; tasks, and
                receive automated reminders.
              </p>
              {connection.last_verified_at && (
                <p className="mt-1 text-[11px] text-subtle">
                  Last verified:{" "}
                  {new Date(connection.last_verified_at).toLocaleString()}
                  {connection.key_last4
                    ? ` · Key ••••${connection.key_last4}`
                    : ""}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isConnected && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleVerify}
                  disabled={verifying}
                >
                  {verifying ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Verify
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleTestSend}
                  disabled={sendingTest}
                >
                  {sendingTest ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Test Reminder
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-rose-600 hover:text-rose-700"
                  onClick={handleDisconnect}
                  disabled={disconnecting}
                >
                  <Unplug className="h-3.5 w-3.5" />
                  Disconnect
                </Button>
              </>
            )}
          </div>
        </div>

        {connection.last_error && (
          <div className="mt-3 rounded-xl border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">
            {connection.last_error}
          </div>
        )}

        {isConnected && !connection.creator_linked && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Send one message (e.g. &ldquo;summary&rdquo;) to your Agent inside
              WhatsApp so the long-poll worker captures your creator ID for
              proactive reminders.
            </span>
          </div>
        )}
      </div>

      {!auth.enabled && (
        <div className="rounded-xl border border-border bg-muted/40 p-4 text-xs text-subtle">
          Sign in with Supabase cloud sync enabled to connect and store your
          Personal WhatsApp AI Agent credentials securely.
        </div>
      )}

      {/* B. Guided Connection Setup */}
      {auth.enabled && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
              <ShieldCheck className="h-4 w-4" /> Step 1: Create Your Agent in
              WhatsApp
            </div>
            <ol className="list-decimal space-y-1.5 pl-4 text-xs text-subtle">
              <li>
                Open WhatsApp on Android or iOS and go to{" "}
                <strong className="text-ink">Settings → Agents</strong>.
              </li>
              <li>
                Tap <strong className="text-ink">Add an agent</strong>, give it
                a name (e.g. OrdinaDeck), and tap Add.
              </li>
              <li>
                Open the agent&apos;s{" "}
                <strong className="text-ink">Chat info → API key</strong> and
                copy the Bearer token.
              </li>
              <li>
                Note: Meta currently rolls this out in limited countries; chats
                with third-party agents are not end-to-end encrypted and only
                you can chat with your agent.
              </li>
            </ol>
          </div>

          <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
              <KeyRound className="h-4 w-4" /> Step 2: Connect Your Agent
            </div>
            <div className="space-y-2">
              <Input
                value={agentNameInput}
                onChange={(e) => setAgentNameInput(e.target.value)}
                placeholder="Agent label (e.g. OrdinaDeck Assistant)"
                className="h-9 bg-surface text-xs"
                disabled={isConnected || connecting}
              />
              <div className="relative">
                <Input
                  type={showKey ? "text" : "password"}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={
                    isConnected
                      ? "Disconnect current agent first to enter a new key"
                      : "Paste WhatsApp Agent API key…"
                  }
                  className="h-9 bg-surface pr-10 text-xs"
                  autoComplete="off"
                  disabled={isConnected || connecting}
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  aria-label={showKey ? "Hide API key" : "Show API key"}
                  disabled={isConnected}
                  className="absolute right-2.5 top-2.5 text-subtle hover:text-ink disabled:opacity-40"
                >
                  {showKey ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              <Button
                size="sm"
                onClick={handleConnect}
                disabled={isConnected || connecting || !apiKeyInput.trim()}
              >
                {connecting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {isConnected ? "Agent Connected" : "Connect Agent"}
              </Button>
              {isConnected && (
                <p className="text-[11px] text-subtle">
                  Disconnect the current agent first before connecting a
                  different Agent API key.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* C. Notification Preferences */}
      {auth.enabled && !loading && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Bell className="h-4 w-4 text-primary" /> Notification Preferences
            </div>
            {savingPrefs && (
              <span className="text-[11px] text-subtle">Saving…</span>
            )}
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {NOTIFICATION_TOGGLES.map((item) => {
              const checked = Boolean(prefs[item.key]);
              return (
                <label
                  key={item.key}
                  className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-border/70 bg-surface p-3 hover:border-primary/40"
                >
                  <div>
                    <div className="text-xs font-semibold">{item.label}</div>
                    <div className="mt-0.5 text-[11px] leading-snug text-subtle">
                      {item.desc}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      void handleSavePrefs({
                        ...prefs,
                        [item.key]: e.target.checked,
                      })
                    }
                    className="mt-0.5 h-4 w-4 accent-teal-600"
                  />
                </label>
              );
            })}
          </div>
        </div>
      )}

      {/* D. Reminder Scheduling */}
      {auth.enabled && !loading && (
        <div className="space-y-4 rounded-xl border border-border/80 bg-muted/20 p-4">
          <div className="flex items-center gap-2 text-sm font-bold">
            <CalendarClock className="h-4 w-4 text-primary" /> Reminder
            Scheduling &amp; Quiet Hours
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1 text-xs">
              <span className="font-medium text-subtle">
                Daily summary time
              </span>
              <Input
                type="time"
                value={prefs.daily_summary_time}
                onChange={(e) =>
                  void handleSavePrefs({
                    ...prefs,
                    daily_summary_time: e.target.value,
                  })
                }
                className="h-9 bg-surface"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-subtle">
                Reminder delivery time
              </span>
              <Input
                type="time"
                value={prefs.reminder_delivery_time}
                onChange={(e) =>
                  void handleSavePrefs({
                    ...prefs,
                    reminder_delivery_time: e.target.value,
                  })
                }
                className="h-9 bg-surface"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-subtle">
                Task reminder frequency
              </span>
              <select
                value={prefs.task_reminder_frequency}
                onChange={(e) =>
                  void handleSavePrefs({
                    ...prefs,
                    task_reminder_frequency: e.target
                      .value as WhatsAppNotificationPreferences["task_reminder_frequency"],
                  })
                }
                className="h-9 w-full rounded-xl border border-border bg-surface px-2.5 text-xs font-medium"
              >
                <option value="daily">Daily</option>
                <option value="twice_daily">Twice Daily</option>
                <option value="weekdays">Weekdays Only</option>
                <option value="hourly">Hourly</option>
              </select>
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-subtle">Timezone</span>
              <Input
                value={prefs.timezone}
                onChange={(e) =>
                  setPrefs({ ...prefs, timezone: e.target.value })
                }
                onBlur={() => void handleSavePrefs(prefs)}
                className="h-9 bg-surface"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-subtle">
                Payment reminder (days before)
              </span>
              <Input
                type="number"
                min={0}
                max={30}
                value={prefs.payment_reminder_days_before}
                onChange={(e) =>
                  void handleSavePrefs({
                    ...prefs,
                    payment_reminder_days_before: Number(e.target.value) || 0,
                  })
                }
                className="h-9 bg-surface"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-subtle">
                Renewal alert (days before)
              </span>
              <Input
                type="number"
                min={0}
                max={30}
                value={prefs.subscription_warning_days_before}
                onChange={(e) =>
                  void handleSavePrefs({
                    ...prefs,
                    subscription_warning_days_before:
                      Number(e.target.value) || 0,
                  })
                }
                className="h-9 bg-surface"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-subtle">Quiet hours start</span>
              <Input
                type="time"
                value={prefs.quiet_hours_start}
                onChange={(e) =>
                  void handleSavePrefs({
                    ...prefs,
                    quiet_hours_start: e.target.value,
                  })
                }
                className="h-9 bg-surface"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-subtle">Quiet hours end</span>
              <Input
                type="time"
                value={prefs.quiet_hours_end}
                onChange={(e) =>
                  void handleSavePrefs({
                    ...prefs,
                    quiet_hours_end: e.target.value,
                  })
                }
                className="h-9 bg-surface"
              />
            </label>
          </div>

          {/* Custom Reminder Creator */}
          <div className="border-t border-border/60 pt-3">
            <div className="mb-2 text-xs font-semibold">
              Schedule Custom Reminder
            </div>
            <div className="flex flex-wrap gap-2">
              <Input
                value={remTitle}
                onChange={(e) => setRemTitle(e.target.value)}
                placeholder="Reminder title (e.g. Send project proposal)"
                className="h-9 min-w-[220px] flex-1 bg-surface text-xs"
              />
              <Input
                type="datetime-local"
                value={remDate}
                onChange={(e) => setRemDate(e.target.value)}
                className="h-9 w-auto bg-surface text-xs"
              />
              <select
                value={remRecurrence}
                onChange={(e) =>
                  setRemRecurrence(
                    e.target.value as "" | "daily" | "weekly" | "monthly",
                  )
                }
                className="h-9 rounded-xl border border-border bg-surface px-2.5 text-xs"
              >
                <option value="">One-time</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
              <Button
                size="sm"
                onClick={handleAddReminder}
                disabled={addingReminder}
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </Button>
            </div>
          </div>

          {reminders.length > 0 && (
            <div className="space-y-1.5 pt-2">
              {reminders.slice(0, 6).map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-surface px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold">{r.title}</span>
                    <span className="ml-2 text-subtle">
                      {new Date(r.scheduled_at).toLocaleString()}{" "}
                      {r.recurrence_rule ? `(${r.recurrence_rule})` : ""}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase">
                      {r.delivery_status}
                    </span>
                    {r.delivery_status === "scheduled" && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!auth.userId) return;
                          await cancelWhatsAppReminder(auth.userId, r.id);
                          toast.success("Reminder cancelled");
                          await loadStatus();
                        }}
                        aria-label="Cancel reminder"
                        className="text-subtle hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* E. Recent Activity & Delivery Logs */}
      {auth.enabled && (logs.length > 0 || audit.length > 0) && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-border/70 p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <History className="h-3.5 w-3.5 text-primary" /> Delivery &amp;
              Connection Logs
            </div>
            <div className="max-h-44 space-y-1.5 overflow-y-auto text-[11px]">
              {logs.map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-muted/30 px-2.5 py-1.5"
                >
                  <span className="truncate">
                    <strong>{l.event_type}</strong>{" "}
                    {l.error_message ? `— ${l.error_message}` : ""}
                  </span>
                  <span
                    className={
                      l.execution_status === "success"
                        ? "text-emerald-600 font-semibold"
                        : "text-rose-600 font-semibold"
                    }
                  >
                    {l.execution_status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-border/70 p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <ShieldCheck className="h-3.5 w-3.5 text-primary" /> AI Action
              Audit Log
            </div>
            <div className="max-h-44 space-y-1.5 overflow-y-auto text-[11px]">
              {audit.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-muted/30 px-2.5 py-1.5"
                >
                  <span className="truncate">
                    {a.summary || `${a.action_type} (${a.entity_type})`}
                  </span>
                  <span className="shrink-0 text-subtle">
                    {a.execution_status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
