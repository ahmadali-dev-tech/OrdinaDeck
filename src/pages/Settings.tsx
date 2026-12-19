import { FaWhatsapp, FaTelegram } from "react-icons/fa6";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  UserRound, SlidersHorizontal, Moon, Sun, Store, Bell,
  Download, ShieldCheck, LockKeyhole, LogOut, Plus, Trash2, Check,
  ChevronRight, Sparkles, CircleHelp, Monitor, Database, Palette, RotateCcw,
  MessageCircle, Send, ExternalLink, Bot, CheckCircle2, Terminal,
  Coins, Target, Percent, Mic, FileSpreadsheet, HardDriveDownload, Info,
  Eye, EyeOff, Copy, KeyRound, ShieldAlert, Smartphone, X, Pencil, Laptop, MapPin, Clock, RefreshCw, Volume2, Upload, Camera,
  Mail,
} from "lucide-react";
import { Card, Input, Button, Badge } from "@/components/ui/primitives";
import { sel } from "@/components/ui/form";
import { cn, money } from "@/lib/utils";
import { useStore } from "@/store/store";
import { useExtras } from "@/lib/workspaceExtras";
import { sendEmail } from "@/lib/email";
import { openWhatsApp } from "@/lib/whatsapp";
import { CURRENCIES } from "@/lib/fees";
import { VOICE_LANGS } from "@/lib/useVoice";
import { useAuth } from "@/auth/AuthProvider";
import { supabase } from "@/lib/supabase";
import { getDeviceId, registerCurrentDevice, revokeDeviceSession, revokeOtherDeviceSessions, sendTelegramTest, type DeviceSession } from "@/lib/deviceSessions";
import { getSoundChoice, isSoundEnabled, playNotificationSound, setSoundChoice, setSoundEnabled, SOUND_OPTIONS, type SoundChoice } from "@/lib/sound";
import { clearCachedDataIfSynced } from "@/store/offlineDb";
import { EXPORTS, exportBackup, exportCollection } from "@/lib/exportData";
import { importBackupIntoStore, parseBackupJson } from "@/lib/importData";
import { calcBankTakeHome, fetchLiveRates } from "@/lib/currency";
import { WhatsAppAgentSection } from "@/components/settings/WhatsAppAgentSection";
import { cancelMondayWeeklySummary, scheduleMondayWeeklySummary } from "@/lib/whatsappAgent";
import { AvatarCropModal } from "@/components/settings/AvatarCropModal";

function SectionHeading({ eyebrow, title, description, icon: Icon, badge, action }: {
  eyebrow: string; title: string; description: string; icon: React.ElementType; badge?: string; action?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary"><Icon className="h-[18px] w-[18px]" /></div>
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.16em] text-primary">{eyebrow}</p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight">{title}</h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-subtle">{description}</p>
        </div>
      </div>
      {action ?? (badge && (
        <span className="inline-flex items-center rounded-full border border-border/70 bg-muted/50 px-2.5 py-1 text-[10px] font-semibold text-subtle">
          {badge}
        </span>
      ))}
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? "bg-teal-600" : "bg-muted ring-1 ring-inset ring-border"
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
          checked ? "translate-x-5" : "translate-x-0"
        }`}
      />
    </button>
  );
}

function SettingRow({ title, description, children, last = false }: {
  title: string; description?: string; children: React.ReactNode; last?: boolean;
}) {
  return (
    <div className={`flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between ${last ? "" : "border-b border-border/70"}`}>
      <div className="min-w-0">
        <p className="text-[13px] font-semibold">{title}</p>
        {description && <p className="mt-1 max-w-xl text-xs leading-relaxed text-subtle">{description}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function NotificationSoundRow() {
  const [enabled, setEnabled] = useState(() => isSoundEnabled());
  const [choice, setChoice] = useState<SoundChoice>(() => getSoundChoice());
  return (
    <SettingRow title="Notification sound" description="Play an audio chime when task reminders or alerts trigger while OrdinaDeck is open.">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Notification sound tone"
          className={cn(sel, "h-9 w-auto text-xs font-semibold")}
          value={choice}
          disabled={!enabled}
          onChange={(e) => {
            const next = e.target.value as SoundChoice;
            setChoice(next);
            setSoundChoice(next);
            playNotificationSound(next, true);
          }}
        >
          {SOUND_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
        <Button size="sm" variant="outline" disabled={!enabled} onClick={() => playNotificationSound(choice, true)}>
          <Volume2 className="h-3.5 w-3.5 text-primary" />Test
        </Button>
        <Toggle
          checked={enabled}
          label="Notification sound"
          onChange={(next) => {
            setEnabled(next);
            setSoundEnabled(next);
            toast.success(next ? "Notification sound enabled" : "Notification sound muted");
          }}
        />
      </div>
    </SettingRow>
  );
}

function NotificationsRow() {
  const supported = typeof Notification !== "undefined";
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">(supported ? Notification.permission : "unsupported");
  const ask = async () => {
    try {
      const r = await Notification.requestPermission();
      setPerm(r);
      if (r === "granted") toast.success("Browser notifications enabled");
      else toast.error("Notifications were not allowed");
    } catch {
      toast.error("Couldn't request permission in this browser");
    }
  };
  return (
    <SettingRow title="Browser notifications" description="Optional desktop alerts for reminders and subscription renewals while OrdinaDeck is open.">
      <div className="flex items-center gap-3">
        <span className="text-xs font-medium text-subtle">
          {perm === "unsupported" ? "Not supported" : perm === "granted" ? "Enabled" : perm === "denied" ? "Blocked" : "Disabled"}
        </span>
        {perm === "default" && <Button size="sm" onClick={() => void ask()}>Enable alerts</Button>}
        {perm === "granted" && <span className="flex items-center gap-1 text-xs font-semibold text-success"><Check className="h-3.5 w-3.5" />On</span>}
      </div>
    </SettingRow>
  );
}

function PasswordRow() {
  const auth = useAuth();
  const [step, setStep] = useState<"locked" | "verify" | "update">("locked");
  const [currentPw, setCurrentPw] = useState("");
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [signOutOthers, setSignOutOthers] = useState(true);
  const [busy, setBusy] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState<number>(0);
  const [lastChanged, setLastChanged] = useState<string>(() => {
    try { return localStorage.getItem("ordinadeck_pw_updated_at") || ""; } catch { return ""; }
  });

  const hasLen = pw.length >= 8;
  const hasCase = /[a-z]/.test(pw) && /[A-Z]/.test(pw);
  const hasNumOrSym = /[0-9!@#$%^&*()_+\-=[\]{};':"\|,.<>/?]/.test(pw);
  const isDifferent = pw.length > 0 && pw !== currentPw;
  const matches = pw.length > 0 && pw === confirm;
  const score = [hasLen, hasCase, hasNumOrSym, pw.length >= 12].filter(Boolean).length;
  const strengthLabel = !pw ? "Enter a new password" : score <= 1 ? "Weak" : score === 2 ? "Fair" : score === 3 ? "Good" : "Strong";
  const strengthColor = score <= 1 ? "bg-rose-500" : score === 2 ? "bg-amber-500" : score === 3 ? "bg-teal-500" : "bg-emerald-500";
  const canSubmit = hasLen && hasCase && hasNumOrSym && isDifferent && matches && !busy;

  const resetFlow = () => {
    setStep("locked");
    setCurrentPw("");
    setPw("");
    setConfirm("");
    setShowCurrent(false);
    setShowPw(false);
  };

  const handleVerifyCurrent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (Date.now() < lockedUntil) {
      const secs = Math.ceil((lockedUntil - Date.now()) / 1000);
      return toast.error(`Too many failed attempts. Try again in ${secs}s.`);
    }
    if (!currentPw || !auth.email) return toast.error("Enter your current password");
    setBusy(true);
    try {
      await auth.signIn(auth.email, currentPw);
      setAttempts(0);
      setStep("update");
      toast.success("Identity verified. Choose your new password.");
    } catch {
      const next = attempts + 1;
      setAttempts(next);
      if (next >= 5) {
        setLockedUntil(Date.now() + 30_000);
        setAttempts(0);
        toast.error("5 incorrect attempts. Locked for 30 seconds.");
      } else {
        toast.error(`Incorrect current password (${5 - next} attempts left)`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasLen || !hasCase || !hasNumOrSym) return toast.error("Password does not meet security requirements");
    if (!isDifferent) return toast.error("New password must be different from your current password");
    if (!matches) return toast.error("Passwords do not match");
    setBusy(true);
    try {
      await auth.updatePassword(pw);
      if (signOutOthers && supabase) {
        await supabase.auth.signOut({ scope: "others" }).catch(() => null);
      }
      const stamp = new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
      try { localStorage.setItem("ordinadeck_pw_updated_at", stamp); } catch { /* ignore */ }
      setLastChanged(stamp);
      resetFlow();
      toast.success(signOutOthers ? "Password updated & other devices signed out" : "Password updated securely");
    } catch (x) {
      toast.error((x as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSignOutOthers = async () => {
    if (!supabase) return;
    setRevoking(true);
    try {
      const { error } = await supabase.auth.signOut({ scope: "others" });
      if (error) throw new Error(error.message);
      toast.success("All other devices have been signed out");
    } catch (x) {
      toast.error((x as Error).message);
    } finally {
      setRevoking(false);
    }
  };

  if (step === "locked") {
    return (
      <div className="space-y-3.5">
        <div className="space-y-2 rounded-xl border border-border/70 bg-muted/30 p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-subtle">Password protection</span>
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />Active
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-subtle">Verification gate</span>
            <span className="font-semibold text-fg">Current password required</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-subtle">Last updated</span>
            <span className="font-semibold text-fg">{lastChanged || "Not changed recently"}</span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" className="flex-1 whitespace-nowrap" onClick={() => setStep("verify")}>
            <KeyRound className="h-3.5 w-3.5 shrink-0" />
            Change password
          </Button>
          <Button type="button" size="sm" variant="outline" className="flex-1 whitespace-nowrap" disabled={revoking} onClick={() => void handleSignOutOthers()}>
            <Smartphone className="h-3.5 w-3.5 shrink-0" />
            {revoking ? "Signing out…" : "Sign out other devices"}
          </Button>
        </div>
      </div>
    );
  }

  if (step === "verify") {
    return (
      <form className="space-y-3.5" onSubmit={(e) => void handleVerifyCurrent(e)}>
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
            <ShieldAlert className="h-3 w-3" />Step 1 of 2 · Verify identity
          </span>
          <button type="button" onClick={resetFlow} className="inline-flex items-center gap-1 text-[11px] font-medium text-subtle hover:text-fg">
            <X className="h-3 w-3" />Cancel
          </button>
        </div>

        <p className="text-[11px] leading-relaxed text-subtle">
          Enter your current password to unlock password changes for <span className="font-semibold text-fg">{auth.email}</span>.
        </p>

        <div className="relative">
          <Input
            type={showCurrent ? "text" : "password"}
            autoComplete="current-password"
            aria-label="Current password"
            placeholder="Enter current password"
            className="h-9 bg-surface pr-9 text-xs"
            value={currentPw}
            onChange={(e) => setCurrentPw(e.target.value)}
            autoFocus
          />
          <button
            type="button"
            aria-label={showCurrent ? "Hide password" : "Show password"}
            onClick={() => setShowCurrent((v) => !v)}
            className="absolute right-2.5 top-2.5 text-subtle hover:text-fg"
          >
            {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>

        <Button type="submit" size="sm" className="w-full" disabled={busy || !currentPw}>
          <LockKeyhole className="h-3.5 w-3.5" />
          {busy ? "Verifying…" : "Verify & continue"}
        </Button>
      </form>
    );
  }

  return (
    <form className="space-y-3" onSubmit={(e) => void handleUpdatePassword(e)}>
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="h-3 w-3" />Step 2 of 2 · Identity verified
        </span>
        <button type="button" onClick={resetFlow} className="inline-flex items-center gap-1 text-[11px] font-medium text-subtle hover:text-fg">
          <X className="h-3 w-3" />Cancel
        </button>
      </div>

      <div className="space-y-2">
        <div className="relative">
          <Input
            type={showPw ? "text" : "password"}
            autoComplete="new-password"
            aria-label="New password"
            placeholder="New password (8+ chars)"
            className="h-9 bg-surface pr-9 text-xs"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            autoFocus
          />
          <button
            type="button"
            aria-label={showPw ? "Hide password" : "Show password"}
            onClick={() => setShowPw((v) => !v)}
            className="absolute right-2.5 top-2.5 text-subtle hover:text-fg"
          >
            {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>

        <Input
          type={showPw ? "text" : "password"}
          autoComplete="new-password"
          aria-label="Confirm new password"
          placeholder="Confirm new password"
          className="h-9 bg-surface text-xs"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
      </div>

      {/* Strength meter */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-subtle">Password strength</span>
          <span className="font-semibold text-fg">{strengthLabel}</span>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {[1, 2, 3, 4].map((stepBar) => (
            <div
              key={stepBar}
              className={`h-1.5 rounded-full transition-colors ${pw && score >= stepBar ? strengthColor : "bg-muted"}`}
            />
          ))}
        </div>
      </div>

      {/* Security checklist */}
      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
        <span className={`flex items-center gap-1.5 ${hasLen ? "font-medium text-emerald-600 dark:text-emerald-400" : "text-subtle"}`}>
          <CheckCircle2 className="h-3 w-3 shrink-0" />8+ characters
        </span>
        <span className={`flex items-center gap-1.5 ${hasCase ? "font-medium text-emerald-600 dark:text-emerald-400" : "text-subtle"}`}>
          <CheckCircle2 className="h-3 w-3 shrink-0" />Upper &amp; lowercase
        </span>
        <span className={`flex items-center gap-1.5 ${hasNumOrSym ? "font-medium text-emerald-600 dark:text-emerald-400" : "text-subtle"}`}>
          <CheckCircle2 className="h-3 w-3 shrink-0" />Number or symbol
        </span>
        <span className={`flex items-center gap-1.5 ${isDifferent ? "font-medium text-emerald-600 dark:text-emerald-400" : "text-subtle"}`}>
          <CheckCircle2 className="h-3 w-3 shrink-0" />Not current password
        </span>
        <span className={`col-span-2 flex items-center gap-1.5 ${matches ? "font-medium text-emerald-600 dark:text-emerald-400" : "text-subtle"}`}>
          <CheckCircle2 className="h-3 w-3 shrink-0" />Passwords match
        </span>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/40 px-3 py-2 text-[11px] text-subtle">
        <span>Sign out all other devices after updating</span>
        <Toggle checked={signOutOthers} onChange={setSignOutOthers} label="Sign out all other devices after updating" />
      </div>

      <Button type="submit" size="sm" className="w-full" disabled={!canSubmit}>
        <KeyRound className="h-3.5 w-3.5" />
        {busy ? "Updating password…" : "Update password"}
      </Button>
    </form>
  );
}

function formatSessionTime(iso: string) {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function ActiveDevicesPanel() {
  const auth = useAuth();
  const [sessions, setSessions] = useState<DeviceSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [revokingAll, setRevokingAll] = useState(false);
  const currentDeviceId = getDeviceId();

  const load = async () => {
    setLoading(true);
    try {
      const list = await registerCurrentDevice(false);
      setSessions(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (auth.enabled && auth.userId) void load();
    else setLoading(false);
  }, [auth.enabled, auth.userId]);

  if (!auth.enabled) return null;

  const otherCount = sessions.filter((x) => x.device_id !== currentDeviceId).length;

  return (
    <div className="mt-4 rounded-2xl border border-border/80 bg-surface p-4 shadow-sm">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <Laptop className="h-3.5 w-3.5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <p className="text-xs font-bold">Logged-in Devices</p>
              <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-subtle">
                {sessions.length} active
              </span>
            </div>
            <p className="text-[10px] text-subtle">See every device using your account, its location, login time, and sign out remotely.</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" disabled={loading} onClick={() => void load()}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          {otherCount > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="whitespace-nowrap"
              disabled={revokingAll}
              onClick={async () => {
                setRevokingAll(true);
                try {
                  const next = await revokeOtherDeviceSessions();
                  setSessions(next);
                  toast.success("Signed out all other devices");
                } catch (e) {
                  toast.error((e as Error).message);
                } finally {
                  setRevokingAll(false);
                }
              }}
            >
              {revokingAll ? "Signing out…" : `Log out ${otherCount} other`}
            </Button>
          )}
        </div>
      </div>

      {loading && !sessions.length ? (
        <p className="py-4 text-center text-xs text-subtle">Loading active devices…</p>
      ) : !sessions.length ? (
        <p className="py-4 text-center text-xs text-subtle">No active device records found yet. Run the latest SQL migration to enable device tracking.</p>
      ) : (
        <div className="space-y-2.5">
          {sessions.map((item) => {
            const isCurrent = item.device_id === currentDeviceId;
            const isMobile = /iPhone|iPad|Android/i.test(item.os || item.device_name);
            const DeviceIcon = isMobile ? Smartphone : Laptop;
            return (
              <div
                key={item.device_id}
                className={`flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between ${
                  isCurrent ? "border-teal-500/25 bg-teal-500/[0.04]" : "border-border/70 bg-muted/20"
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                    isCurrent ? "bg-primary-soft text-primary" : "bg-muted text-subtle"
                  }`}>
                    <DeviceIcon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-bold text-fg">{item.device_name}</p>
                      {isCurrent && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          This device
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-subtle">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3 shrink-0 text-primary" />
                        {item.location || "Unknown location"}
                        {item.ip_address ? ` (${item.ip_address})` : ""}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 shrink-0" />
                        Logged in: {formatSessionTime(item.logged_in_at)}
                      </span>
                    </div>
                  </div>
                </div>

                {!isCurrent && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="shrink-0 whitespace-nowrap"
                    disabled={busyId === item.device_id}
                    onClick={async () => {
                      setBusyId(item.device_id);
                      try {
                        const next = await revokeDeviceSession(item.device_id);
                        setSessions(next);
                        toast.success(`Logged out ${item.device_name}`);
                      } catch (e) {
                        toast.error((e as Error).message);
                      } finally {
                        setBusyId(null);
                      }
                    }}
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    {busyId === item.device_id ? "Logging out…" : "Log out"}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ExportSection() {
  const { data, add, setSettings } = useStore();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="rounded-xl border border-border/70 bg-surface p-4">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <FileSpreadsheet className="h-4 w-4 text-primary" />
          Spreadsheet CSV Exports
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed text-subtle">
          Export individual tables for Excel, Google Sheets, or your accountant.
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {(Object.keys(EXPORTS) as (keyof typeof EXPORTS)[]).map((k) => (
            <Button
              key={k}
              size="sm"
              variant="outline"
              onClick={() => {
                const n = exportCollection(k, data);
                n
                  ? toast.success(`Exported ${n} ${EXPORTS[k].label.toLowerCase()} record${n === 1 ? "" : "s"}`)
                  : toast.info(`No ${EXPORTS[k].label.toLowerCase()} yet. Downloaded headers only.`);
              }}
            >
              {EXPORTS[k].label}
            </Button>
          ))}
        </div>
      </div>

      <div className="flex flex-col justify-between rounded-xl border border-border/70 bg-surface p-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold">
            <HardDriveDownload className="h-4 w-4 text-primary" />
            Backup &amp; Restore (JSON)
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-subtle">
            Download a full portable snapshot or restore records from an existing OrdinaDeck JSON backup file.
          </p>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              exportBackup(data);
              toast.success("Full backup downloaded");
            }}
          >
            <Download className="h-3.5 w-3.5" />
            Download backup
          </Button>
          <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold hover:bg-muted">
            <Upload className="h-3.5 w-3.5 text-primary" />
            Restore JSON
            <input
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                try {
                  const text = await file.text();
                  const parsed = parseBackupJson(text);
                  if (!window.confirm(`Import ${parsed.total} record(s) from ${file.name} into your workspace?`)) return;
                  const count = importBackupIntoStore(parsed, add, setSettings);
                  toast.success(`Restored ${count} record(s) from backup`);
                } catch (err) {
                  toast.error((err as Error).message || "Could not restore backup");
                }
              }}
            />
          </label>
        </div>
      </div>
    </div>
  );
}

export default function Settings() {
  const auth = useAuth();
  const { data, setSettings, pendingCount } = useStore();
  const { extras, setTaxRate, setUseConversion, setExchangeRate, setBankDeductions, resetRates, setGoals, setWhatsAppSettings, setEmailSettings, setAvatarUrl } = useExtras();
  const [testingEmail, setTestingEmail] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [active, setActive] = useState("profile");
  const accountName = (auth.session?.user?.user_metadata?.display_name as string | undefined) || "";
  const [displayName, setDisplayName] = useState(data.settings.name || accountName);
  const [editingName, setEditingName] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [fetchingRates, setFetchingRates] = useState(false);
  const [testingTg, setTestingTg] = useState(false);
  const [newMarketplace, setNewMarketplace] = useState("");
  const sections = useMemo(() => [
    { id: "profile", label: "Profile & Account", short: "Profile", icon: UserRound },
    { id: "preferences", label: "Appearance & Preferences", short: "Appearance", icon: SlidersHorizontal },
    { id: "marketplaces", label: "Business & Marketplaces", short: "Business", icon: Store },
    { id: "email", label: "Email & Account Mail", short: "Email", icon: Mail },
    { id: "notifications", label: "Telegram & WhatsApp Alerts", short: "Alerts", icon: Bell },
    { id: "agent", label: "WhatsApp AI Agent", short: "AI Agent", icon: Bot },
    { id: "data", label: "Data Export & Privacy", short: "Data & Privacy", icon: Database },
  ], []);

  // Highlight the section currently under the top of the scroll area.
  const navLock = useRef(0);
  useEffect(() => {
    const els = sections.map((x) => document.getElementById(`settings-${x.id}`)).filter((el): el is HTMLElement => !!el);
    if (!els.length || typeof IntersectionObserver === "undefined") return;
    const visible = new Map<string, number>();
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { const id = en.target.id.replace("settings-", ""); if (en.isIntersecting) visible.set(id, en.boundingClientRect.top); else visible.delete(id); });
      if (Date.now() < navLock.current || !visible.size) return;
      const first = sections.find((x) => visible.has(x.id));
      if (first) setActive(first.id);
    }, { rootMargin: "-12% 0px -68% 0px", threshold: 0 });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [sections]);
  useEffect(() => { document.getElementById(`settings-pill-${active}`)?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" }); }, [active]);

  const signOut = async () => {
    if (pendingCount > 0 && !window.confirm(`${pendingCount} unsynced change${pendingCount === 1 ? "" : "s"} will stay saved on this device and sync next time you sign in. Sign out anyway?`)) return;
    setSigningOut(true);
    let signedOut = false;
    try {
      await auth.signOut();
      signedOut = true;
      if (auth.userId) {
        const cleared = await clearCachedDataIfSynced(auth.userId);
        if (!cleared) toast.warning("Signed out. Offline data and unsynced changes were kept on this device.");
      }
    } catch (error) {
      toast.error(signedOut ? "Signed out, but couldn't clear the offline copy: " + (error as Error).message : "Couldn't sign out: " + (error as Error).message);
    } finally {
      setSigningOut(false);
    }
  };

  const closeCropper = () => {
    if (cropSrc) URL.revokeObjectURL(cropSrc);
    setCropSrc(null);
  };

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("Image must be under 10 MB");
      return;
    }
    if (cropSrc) URL.revokeObjectURL(cropSrc);
    setCropSrc(URL.createObjectURL(file));
  };

  const handleSaveCroppedAvatar = async ({ blob, dataUrl }: { blob: Blob; dataUrl: string }) => {
    setSavingAvatar(true);
    try {
      let finalUrl = dataUrl;
      if (auth.enabled && supabase && auth.userId) {
        const path = `${auth.userId}/avatar.jpg`;
        const { error: upErr } = await supabase.storage
          .from("avatars")
          .upload(path, blob, { upsert: true, contentType: "image/jpeg" });
        if (!upErr) {
          const { data: pub } = supabase.storage.from("avatars").getPublicUrl(path);
          if (pub?.publicUrl) {
            finalUrl = `${pub.publicUrl}?t=${Date.now()}`;
          }
        }
        if (!finalUrl.startsWith("data:")) {
          await supabase.auth.updateUser({ data: { avatar_url: finalUrl } }).catch(() => null);
        } else {
          await supabase.auth.updateUser({ data: { avatar_url: null } }).catch(() => null);
        }
      }
      setAvatarUrl(finalUrl);
      closeCropper();
      toast.success(auth.enabled ? "Profile picture saved & synced" : "Profile picture updated");
    } catch {
      toast.error("Couldn't save profile picture");
    } finally {
      setSavingAvatar(false);
    }
  };

  const removeAvatar = async () => {
    setSavingAvatar(true);
    try {
      setAvatarUrl("");
      if (auth.enabled && supabase && auth.userId) {
        await supabase.storage.from("avatars").remove([`${auth.userId}/avatar.jpg`]).catch(() => null);
        await supabase.auth.updateUser({ data: { avatar_url: null } }).catch(() => null);
      }
      toast.success("Profile picture removed");
    } finally {
      setSavingAvatar(false);
    }
  };

  const saveName = async () => {
    const clean = displayName.trim();
    if (!clean) return toast.error("Display name cannot be empty");
    setSavingName(true);
    try {
      setSettings({ name: clean });
      if (auth.enabled && supabase) {
        await supabase.auth.updateUser({ data: { display_name: clean } }).catch(() => null);
      }
      setEditingName(false);
      toast.success("Display name updated");
    } finally {
      setSavingName(false);
    }
  };

  const saveMarketplace = (i: number, patch: Partial<{ name: string; feePct: number }>) => {
    setSettings({ marketplaces: data.settings.marketplaces.map((m, j) => j === i ? { ...m, ...patch } : m) });
    toast.success("Marketplace fee saved");
  };

  const addMarketplace = () => {
    if (!newMarketplace.trim()) return;
    setSettings({ marketplaces: [...data.settings.marketplaces, { name: newMarketplace.trim(), feePct: 0 }] });
    setNewMarketplace("");
    toast.success("Marketplace added");
  };

  const goTo = (id: string) => {
    setActive(id);
    navLock.current = Date.now() + 900;
    document.getElementById(`settings-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  useEffect(() => {
    const id = window.location.hash.replace("#", "");
    if (id) setTimeout(() => goTo(id), 150);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const telegramConnected = Boolean(extras.telegramChatId.trim() && extras.telegramEnabled);
  const initial = (data.settings.name || auth.email || "O")[0].toUpperCase();
  const avatarUrl = extras.avatarUrl || (auth.session?.user?.user_metadata?.avatar_url as string | undefined) || "";

  return (
    <div className="mx-auto max-w-[1180px] space-y-7 pb-10">
      {/* Hero Header */}
      <div className="relative overflow-hidden rounded-3xl bg-[#111827] px-6 py-7 text-white shadow-xl shadow-teal-950/10 sm:px-8 sm:py-8">
        <div className="pointer-events-none absolute -right-12 -top-28 h-72 w-72 rounded-full bg-cyan-500/20 blur-3xl" />
        <div className="pointer-events-none absolute bottom-[-130px] left-[42%] h-64 w-64 rounded-full bg-teal-500/15 blur-3xl" />
        <div className="relative flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[.07] px-3 py-1 text-[10px] font-semibold uppercase tracking-[.15em] text-cyan-200">
              <Sparkles className="h-3 w-3" />Workspace controls
            </div>
            <h1 className="text-3xl font-bold tracking-tight sm:text-[34px]">Settings</h1>
            <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-300">
              Configure your profile, appearance, marketplace fees, email, Telegram &amp; WhatsApp alerts, and workspace backups.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-300">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[.05] px-3 py-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_0_4px_rgba(52,211,153,.12)]" />
              {auth.enabled ? "Cloud sync active" : "Local workspace"}
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[.05] px-3 py-1.5">
              <FaTelegram className="h-3.5 w-3.5 text-[#27A7E7]" />
              {telegramConnected ? "Telegram linked" : "Telegram not linked"}
            </span>
          </div>
        </div>
      </div>

      {/* Mobile / tablet: horizontally scrollable pill bar */}
      <nav aria-label="Settings sections" className="sticky top-0 z-20 -mx-4 border-b bg-bg/90 px-4 py-2 backdrop-blur-md md:-mx-7 md:px-7 lg:hidden">
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          {sections.map(({ id, short, icon: Icon }) => (
            <button key={id} id={`settings-pill-${id}`} type="button" onClick={() => goTo(id)} aria-current={active === id ? "true" : undefined}
              className={cn("inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors", active === id ? "border-primary bg-primary text-primary-fg shadow-sm" : "bg-surface text-subtle hover:border-primary/40 hover:text-fg")}>
              <Icon className="h-3.5 w-3.5" />{short}
            </button>
          ))}
        </div>
      </nav>

      <div className="grid items-start gap-5 lg:grid-cols-[250px_minmax(0,1fr)]">
        {/* Sticky Sidebar (desktop) */}
        <aside className="hidden space-y-3 lg:sticky lg:top-0 lg:block">
          <Card className="overflow-hidden rounded-2xl p-3">
            <p className="px-3 pb-2 pt-1 text-[10px] font-bold uppercase tracking-[.15em] text-subtle">Sections</p>
            <nav className="space-y-1" aria-label="Settings sections">
              {sections.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => goTo(id)}
                  aria-current={active === id ? "true" : undefined}
                  className={`flex h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-xs font-semibold transition-colors ${active === id ? "bg-primary-soft text-primary" : "text-subtle hover:bg-muted hover:text-fg"}`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {label}
                  <ChevronRight className={`ml-auto h-3.5 w-3.5 ${active === id ? "opacity-100" : "opacity-0"}`} />
                </button>
              ))}
            </nav>
          </Card>

          <Card className="rounded-2xl p-4">
            <div className="flex items-center gap-3">
              {avatarUrl ? (
                <img src={avatarUrl} alt="Profile" className="h-10 w-10 shrink-0 rounded-xl object-cover ring-1 ring-border" />
              ) : (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-teal-600 text-sm font-bold text-white">
                  {initial}
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate text-xs font-bold">{data.settings.name || "Your workspace"}</p>
                <p className="mt-0.5 truncate text-[10px] text-subtle">{auth.email || "Personal workspace"}</p>
              </div>
            </div>
            <div className="mt-4 space-y-2 border-t border-border/70 pt-3 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-subtle">Base currency</span>
                <span className="font-semibold">{data.settings.currency}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-subtle">Tax reserve</span>
                <span className="font-semibold">{extras.taxRatePct}%</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-subtle">Telegram bot</span>
                <span className={`font-semibold ${telegramConnected ? "text-success" : "text-subtle"}`}>
                  {telegramConnected ? "Connected" : "Off"}
                </span>
              </div>
            </div>
          </Card>
        </aside>

        {/* Main Content */}
        <div className="min-w-0 space-y-5">
          {/* 1. Profile & Account */}
          <Card id="settings-profile" className="scroll-mt-16 lg:scroll-mt-5 overflow-hidden rounded-2xl p-0">
            {/* Cover Banner + Overlapping Avatar */}
            <div className="relative h-24 bg-gradient-to-r from-[#111827] via-teal-950 to-cyan-950 px-6">
              <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-cyan-500/25 blur-2xl" />
              <div className="pointer-events-none absolute bottom-0 left-1/3 h-24 w-48 rounded-full bg-teal-500/20 blur-2xl" />
              <div className="relative flex h-full items-start justify-between pt-4">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[.14em] text-cyan-200 backdrop-blur-sm">
                  <UserRound className="h-3 w-3" />Your Account
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-semibold text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  {auth.enabled ? (pendingCount > 0 ? `${pendingCount} pending sync` : "Cloud Synced") : "Local Mode"}
                </span>
              </div>
            </div>

            <div className="px-5 pb-6 sm:px-6">
              {/* Avatar & Quick Actions Row */}
              <div className="mb-6 flex flex-col gap-4 pt-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3.5">
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleAvatarChange(e)}
                  />
                  <div className="group relative shrink-0">
                    <button
                      type="button"
                      disabled={savingAvatar}
                      onClick={() => avatarInputRef.current?.click()}
                      title="Change profile picture"
                      aria-label="Change profile picture"
                      className="relative flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-teal-500 to-cyan-600 text-lg font-bold text-white shadow-md shadow-teal-500/20 ring-2 ring-transparent transition hover:ring-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      {avatarUrl ? (
                        <img src={avatarUrl} alt="Profile" className="h-full w-full object-cover" />
                      ) : (
                        initial
                      )}
                      <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
                        <Camera className="h-5 w-5 text-white" />
                      </span>
                    </button>
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold leading-tight tracking-tight">{data.settings.name || accountName || "OrdinaDeck Workspace"}</h2>
                      {auth.enabled && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-semibold text-primary">
                          <ShieldCheck className="h-3 w-3" />RLS Protected
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-subtle">{auth.email || "Local browser storage · No sign-in required"}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" disabled={savingAvatar} onClick={() => avatarInputRef.current?.click()}>
                    <Camera className="h-3.5 w-3.5" />
                    {savingAvatar ? "Saving…" : avatarUrl ? "Change photo" : "Upload photo"}
                  </Button>
                  {avatarUrl && (
                    <Button size="sm" variant="ghost" disabled={savingAvatar} onClick={() => void removeAvatar()} className="text-danger hover:bg-danger/10 hover:text-danger">
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </Button>
                  )}
                  {auth.enabled && (
                    <Button size="sm" variant="outline" disabled={signingOut} onClick={() => void signOut()}>
                      <LogOut className="h-3.5 w-3.5" />
                      {signingOut ? "Signing out…" : "Sign out"}
                    </Button>
                  )}
                </div>
              </div>

              {/* 2-Card Grid: Account Details + Password Security */}
              <div className="grid gap-4 lg:grid-cols-2">
                {/* Account Details Card */}
                <div className="flex flex-col justify-between rounded-2xl border border-border/80 bg-surface p-4 shadow-sm">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between border-b border-border/60 pb-3">
                      <div className="flex items-center gap-2">
                        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-soft text-primary">
                          <UserRound className="h-3.5 w-3.5" />
                        </div>
                        <div>
                          <p className="text-xs font-bold">Account Details</p>
                          <p className="text-[10px] text-subtle">Identity &amp; workspace email</p>
                        </div>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold">Display name</label>
                        {!editingName && (
                          <button
                            type="button"
                            onClick={() => { setDisplayName(data.settings.name || accountName || ""); setEditingName(true); }}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                          >
                            <Pencil className="h-3 w-3" />Edit
                          </button>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-subtle">Synced from your account profile for greetings and invoices.</p>
                      {editingName ? (
                        <div className="mt-2 flex gap-2">
                          <Input
                            className="h-9 text-xs"
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") void saveName();
                              if (e.key === "Escape") setEditingName(false);
                            }}
                            placeholder="Enter display name"
                            autoFocus
                          />
                          <Button size="sm" disabled={savingName} onClick={() => void saveName()}>
                            {savingName ? "Saving…" : "Save"}
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setEditingName(false)}>
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/40 px-3 py-2">
                          <span className="truncate text-xs font-semibold">{data.settings.name || accountName || "Not set"}</span>
                          <span className="text-[10px] font-medium text-subtle">Account name</span>
                        </div>
                      )}
                    </div>

                    <div className="border-t border-border/60 pt-3.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold">Sign-in email</label>
                        {auth.email && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="h-3 w-3" />Verified
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-subtle">Primary email for cloud sync and account recovery.</p>
                      <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/40 px-3 py-2">
                        <span className="truncate text-xs font-medium">{auth.email || "Local mode — no account email"}</span>
                        {auth.email && (
                          <button
                            type="button"
                            onClick={() => { void navigator.clipboard?.writeText(auth.email!); toast.success("Email copied"); }}
                            className="shrink-0 rounded-md p-1 text-subtle hover:bg-muted hover:text-fg"
                            aria-label="Copy email"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between rounded-xl bg-muted/40 px-3 py-2 text-[11px] text-subtle">
                    <span>Offline cache</span>
                    <span className="font-semibold text-fg">{auth.enabled ? "Enabled (auto-sync)" : "Browser only"}</span>
                  </div>
                </div>

                {/* Password & Security Card */}
                <div className="rounded-2xl border border-border/80 bg-surface p-4 shadow-sm">
                  <div className="mb-3.5 flex items-center justify-between border-b border-border/60 pb-3">
                    <div className="flex items-center gap-2">
                      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-soft text-primary">
                        <LockKeyhole className="h-3.5 w-3.5" />
                      </div>
                      <div>
                        <p className="text-xs font-bold">Password &amp; Security</p>
                        <p className="text-[10px] text-subtle">Update credentials &amp; check strength</p>
                      </div>
                    </div>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-subtle">Encrypted</span>
                  </div>

                  {auth.enabled ? (
                    <PasswordRow />
                  ) : (
                    <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3.5 text-xs leading-relaxed text-subtle">
                      <CircleHelp className="mr-2 inline h-4 w-4 text-amber-500" />
                      Local mode is active. Connect Supabase to enable password login, cloud sync, and Telegram integration.
                    </div>
                  )}
                </div>
              </div>

              <ActiveDevicesPanel />
            </div>
          </Card>

          {/* 2. Preferences */}
          <Card id="settings-preferences" className="scroll-mt-16 lg:scroll-mt-5 rounded-2xl p-5 sm:p-6">
            <SectionHeading
              eyebrow="Personalize"
              title="Appearance & preferences"
              description="Currency conversion, monthly targets, tax set-aside estimates, light/dark theme, and voice command language."
              icon={Palette}
            />

            {/* Currency & Conversion Group */}
            <div className="mb-4 rounded-2xl border border-border/70 bg-muted/20 p-4">
              <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[.12em] text-primary">
                <Coins className="h-3.5 w-3.5" />Currency &amp; Exchange Rates
              </div>
              <SettingRow title="Base currency" description="All dashboard totals, profit charts, and tax estimates are rolled up into this currency.">
                <select
                  className={cn(sel, "h-9 w-auto min-w-36 text-xs font-semibold")}
                  value={data.settings.currency}
                  onChange={(e) => { setSettings({ currency: e.target.value }); resetRates(e.target.value); toast.success("Currency updated"); }}
                >
                  {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </SettingRow>
              <SettingRow
                title="Multi-currency conversion"
                description={`Automatically convert foreign-currency orders, income, and expenses into ${data.settings.currency} across totals.`}
                last={!extras.useConversion}
              >
                <div className="flex items-center gap-2.5">
                  <Toggle
                    checked={extras.useConversion}
                    label="Multi-currency conversion"
                    onChange={(next) => {
                      setUseConversion(next);
                      toast.success(next ? "Conversion enabled" : "Conversion disabled");
                    }}
                  />
                  <span className="text-xs font-semibold">{extras.useConversion ? "Enabled" : "Disabled"}</span>
                </div>
              </SettingRow>
              {extras.useConversion && (
                <div className="space-y-2.5 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-subtle">Exchange rates (1 unit → {data.settings.currency})</p>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={fetchingRates}
                        onClick={async () => {
                          setFetchingRates(true);
                          try {
                            const live = await fetchLiveRates(data.settings.currency, CURRENCIES);
                            Object.entries(live).forEach(([cur, rate]) => setExchangeRate(cur, rate));
                            toast.success(`Live rates updated for ${data.settings.currency}`);
                          } catch (err) {
                            toast.error((err as Error).message || "Failed to fetch live rates");
                          } finally {
                            setFetchingRates(false);
                          }
                        }}
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${fetchingRates ? "animate-spin" : ""}`} />
                        {fetchingRates ? "Fetching…" : "Fetch live rates"}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => { resetRates(data.settings.currency); toast.success("Exchange rates reset"); }}>
                        <RotateCcw className="h-3.5 w-3.5" />Reset defaults
                      </Button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {CURRENCIES.filter((c) => c !== data.settings.currency).map((cur) => (
                      <div key={cur} className="flex items-center gap-1.5 rounded-lg border bg-surface px-2.5 py-1.5">
                        <span className="w-9 text-xs font-semibold text-subtle">{cur}</span>
                        <Input
                          type="number"
                          step="0.0001"
                          min="0.0001"
                          className="h-7 bg-muted/30 px-2 text-xs"
                          value={extras.exchangeRates[cur] ?? 1}
                          onChange={(e) => setExchangeRate(cur, Number(e.target.value))}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="mt-3 space-y-2.5 border-t border-border/60 pt-3">
                <div>
                  <p className="text-xs font-semibold">Bank take-home deductions (withdrawal &amp; FX spread)</p>
                  <p className="text-[11px] text-subtle">
                    Estimate what actually lands in your local {data.settings.currency} bank account after payout fees and bank FX margin.
                  </p>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <label className="space-y-1 text-xs">
                    <span className="text-subtle">Withdrawal fee (%)</span>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      step="0.1"
                      className="h-8 bg-surface text-xs"
                      value={extras.withdrawalFeePct || ""}
                      placeholder="e.g. 2"
                      onChange={(e) => setBankDeductions({ withdrawalFeePct: Number(e.target.value) || 0 })}
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="text-subtle">Fixed payout fee</span>
                    <Input
                      type="number"
                      min={0}
                      step="0.1"
                      className="h-8 bg-surface text-xs"
                      value={extras.withdrawalFixedFee || ""}
                      placeholder="e.g. 1.5"
                      onChange={(e) => setBankDeductions({ withdrawalFixedFee: Number(e.target.value) || 0 })}
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="text-subtle">FX spread / margin (%)</span>
                    <Input
                      type="number"
                      min={0}
                      max={50}
                      step="0.1"
                      className="h-8 bg-surface text-xs"
                      value={extras.fxSpreadPct || ""}
                      placeholder="e.g. 2"
                      onChange={(e) => setBankDeductions({ fxSpreadPct: Number(e.target.value) || 0 })}
                    />
                  </label>
                </div>
                {(() => {
                  const sampleCur = data.settings.currency === "USD" ? "EUR" : "USD";
                  const sample = calcBankTakeHome(100, sampleCur, data.settings.currency, extras.exchangeRates, {
                    withdrawalFeePct: extras.withdrawalFeePct,
                    withdrawalFixedFee: extras.withdrawalFixedFee,
                    fxSpreadPct: extras.fxSpreadPct,
                  });
                  return (
                    <p className="text-[11px] text-subtle">
                      Preview: <span className="font-semibold text-fg">{money(100, sampleCur)}</span> platform net →{" "}
                      <span className="font-semibold text-success">{money(sample.bankAmount, data.settings.currency)}</span> in bank
                      {sampleCur !== data.settings.currency ? ` (effective rate: ${sample.effectiveFxRate})` : ""}
                    </p>
                  );
                })()}
              </div>
            </div>

            {/* Goals & Tax Group */}
            <div className="mb-4 rounded-2xl border border-border/70 bg-muted/20 p-4">
              <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[.12em] text-primary">
                <Target className="h-3.5 w-3.5" />Goals &amp; Tax Planning
              </div>
              <SettingRow title="Monthly revenue & hours goals" description="Powers the live progress bar and daily pace indicator on your Dashboard.">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium text-subtle">{data.settings.currency}</span>
                    <Input
                      type="number"
                      min={0}
                      step="50"
                      className="h-9 w-28 bg-surface text-xs font-semibold"
                      aria-label="Monthly revenue goal"
                      placeholder="Revenue"
                      value={extras.monthlyRevenueGoal || ""}
                      onChange={(e) => setGoals(Number(e.target.value), extras.monthlyHoursGoal)}
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Input
                      type="number"
                      min={0}
                      step="1"
                      className="h-9 w-24 bg-surface text-xs font-semibold"
                      aria-label="Monthly hours goal"
                      placeholder="Hours"
                      value={extras.monthlyHoursGoal || ""}
                      onChange={(e) => setGoals(extras.monthlyRevenueGoal, Number(e.target.value))}
                    />
                    <span className="text-xs font-medium text-subtle">hrs</span>
                  </div>
                </div>
              </SettingRow>
              <SettingRow
                title="Estimated tax set-aside (%)"
                description="Estimates how much of your net profit to reserve for taxes on Dashboard and Insights. Does not alter saved transactions."
                last
              >
                <div className="flex flex-col items-end gap-2">
                  <div className="flex items-center gap-1.5">
                    {[0, 10, 15, 20, 25, 30].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setTaxRate(pct)}
                        className={`h-8 rounded-lg px-2.5 text-[11px] font-semibold transition-colors ${extras.taxRatePct === pct ? "bg-primary text-white" : "bg-surface text-subtle hover:bg-muted"}`}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                  <div className="relative w-28">
                    <Input
                      type="number"
                      min={0}
                      max={80}
                      step="0.5"
                      className="h-9 bg-surface pr-7 text-xs font-semibold"
                      value={extras.taxRatePct}
                      onChange={(e) => setTaxRate(Number(e.target.value))}
                    />
                    <Percent className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-subtle" />
                  </div>
                </div>
              </SettingRow>
            </div>

            {/* Theme & Voice Group */}
            <div className="rounded-2xl border border-border/70 bg-muted/20 p-4">
              <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[.12em] text-primary">
                <Mic className="h-3.5 w-3.5" />Appearance &amp; Voice AI
              </div>
              <SettingRow title="Appearance" description="Switch between Light and Dark workspace themes instantly.">
                <div className="flex h-10 items-stretch rounded-xl border border-border bg-surface p-1">
                  <button
                    type="button"
                    onClick={() => setSettings({ dark: false })}
                    className={`flex items-center gap-2 rounded-lg px-3 text-xs font-semibold ${!data.settings.dark ? "bg-primary-soft text-primary" : "text-subtle"}`}
                  >
                    <Sun className="h-3.5 w-3.5" />Light
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettings({ dark: true })}
                    className={`flex items-center gap-2 rounded-lg px-3 text-xs font-semibold ${data.settings.dark ? "bg-primary-soft text-primary" : "text-subtle"}`}
                  >
                    <Moon className="h-3.5 w-3.5" />Dark
                  </button>
                </div>
              </SettingRow>
              <SettingRow title="Voice command language" description="Used when speaking to the AI assistant. Urdu supports Urdu & Roman Urdu; Hindi supports Hinglish.">
                <select
                  aria-label="Voice language"
                  className={cn(sel, "h-9 w-auto min-w-44 text-xs font-semibold")}
                  value={data.settings.voiceLang}
                  onChange={(e) => { setSettings({ voiceLang: e.target.value }); toast.success("Voice language updated"); }}
                >
                  {VOICE_LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
                </select>
              </SettingRow>
              <SettingRow title="Active interface theme" description="Applied across every page, chart, and modal in your workspace." last>
                <div className="flex items-center gap-2 text-xs font-medium text-subtle">
                  <Monitor className="h-4 w-4 text-primary" />
                  {data.settings.dark ? "Dark mode active" : "Light mode active"}
                </div>
              </SettingRow>
            </div>
          </Card>

          {/* 3. Marketplace Fees */}
          <Card id="settings-marketplaces" className="scroll-mt-16 lg:scroll-mt-5 rounded-2xl p-5 sm:p-6">
            <SectionHeading
              eyebrow="Business & marketplaces"
              title="Marketplace fee presets"
              description="Define default platform commission rates used by the Orders fee calculator."
              icon={Store}
              badge={`${data.settings.marketplaces.length} platform${data.settings.marketplaces.length === 1 ? "" : "s"}`}
            />

            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-teal-500/20 bg-teal-500/[0.05] p-3 text-xs leading-relaxed text-subtle">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>
                When you create an order and pick a marketplace (e.g. Fiverr 20%, Upwork 10%, Direct 0%), OrdinaDeck automatically calculates the platform fee and your net payout. Changing a preset here only affects future orders—existing orders keep their saved fee.
              </span>
            </div>

            <div className="mb-2 grid grid-cols-[minmax(0,1fr)_120px_40px] gap-2 px-2 text-[10px] font-bold uppercase tracking-[.12em] text-subtle">
              <span>Marketplace</span><span>Default fee</span><span />
            </div>
            <div className="space-y-2">
              {data.settings.marketplaces.map((m, i) => (
                <div key={`${m.name}-${i}`} className="grid grid-cols-[minmax(0,1fr)_120px_40px] items-center gap-2 rounded-xl border border-border/70 bg-muted/30 p-2">
                  <Input
                    key={`${m.name}-name`}
                    defaultValue={m.name}
                    aria-label="Marketplace name"
                    className="h-9 bg-surface"
                    onBlur={(e) => {
                      const n = e.target.value.trim();
                      if (!n) { e.target.value = m.name; return; }
                      if (n !== m.name) saveMarketplace(i, { name: n });
                    }}
                  />
                  <div className="relative">
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      className="h-9 bg-surface pr-7"
                      aria-label="Fee percent"
                      defaultValue={m.feePct}
                      onBlur={(e) => {
                        const v = Number(e.target.value);
                        if (isNaN(v) || v < 0 || v > 100) { toast.error("Fee must be 0–100%"); e.target.value = String(m.feePct); return; }
                        if (v !== m.feePct) saveMarketplace(i, { feePct: v });
                      }}
                    />
                    <span className="pointer-events-none absolute right-3 top-2.5 text-xs text-subtle">%</span>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${m.name}`}
                    disabled={data.settings.marketplaces.length <= 1}
                    onClick={() => setSettings({ marketplaces: data.settings.marketplaces.filter((_, j) => j !== i) })}
                  >
                    <Trash2 className="h-4 w-4 text-subtle" />
                  </Button>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Input
                value={newMarketplace}
                onChange={(e) => setNewMarketplace(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") addMarketplace(); }}
                placeholder="Add marketplace name (e.g. Toptal, Behance)…"
                className="max-w-xs"
              />
              <Button size="sm" variant="outline" disabled={!newMarketplace.trim()} onClick={addMarketplace}>
                <Plus className="h-3.5 w-3.5" />Add marketplace
              </Button>
            </div>
          </Card>

          {/* 4. Email & Account Mail */}
          <Card id="settings-email" className="scroll-mt-16 lg:scroll-mt-5 rounded-2xl p-5 sm:p-6">
            <SectionHeading
              eyebrow="Email & Account Mail"
              title="Email Notifications & Account Mail"
              description="Manage what you receive in your inbox. Signup verification and password reset emails are always enabled."
              icon={Mail}
              action={
                <Badge tone="success">Auth Mail Required · Active</Badge>
              }
            />

            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3.5 py-2.5 text-xs">
              <div>
                <p className="font-semibold text-fg">Signup verification & Password reset emails</p>
                <p className="mt-0.5 text-[11px] text-subtle">Required security emails sent automatically via your configured SMTP when users sign up or reset passwords.</p>
              </div>
              <Badge tone="success">Always Required</Badge>
            </div>

            <div className="flex flex-col gap-3 rounded-xl border border-border/70 bg-surface p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-semibold">Notification email address</p>
                <p className="mt-0.5 text-[11px] text-subtle">Where task reminders, renewal alerts, and weekly digests are delivered.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <Input
                  type="email"
                  className="h-9 w-56 text-xs"
                  placeholder={auth.email || "you@example.com"}
                  value={extras.notificationEmail}
                  onChange={(e) => setEmailSettings({ notificationEmail: e.target.value })}
                />
                <Toggle
                  checked={extras.emailNotificationsEnabled}
                  label="Enable email notifications"
                  onChange={(next) => {
                    setEmailSettings({ emailNotificationsEnabled: next });
                    toast.success(next ? "Email notifications enabled" : "Email notifications paused");
                  }}
                />
                <Button
                  size="sm"
                  variant="outline"
                  disabled={testingEmail || !(extras.notificationEmail.trim() || auth.email)}
                  onClick={async () => {
                    const target = extras.notificationEmail.trim() || auth.email || "";
                    if (!target) return;
                    setTestingEmail(true);
                    try {
                      await sendEmail({
                        to: target,
                        subject: "OrdinaDeck Email Test",
                        body: `Hi ${data.settings.name || "there"},\n\nYour Resend email integration is connected and working!`,
                        replyTo: auth.email || undefined,
                      });
                      toast.success(`Test email sent to ${target}`);
                    } catch (err) {
                      toast.error((err as Error).message || "Failed to send test email");
                    } finally {
                      setTestingEmail(false);
                    }
                  }}
                >
                  <Mail className="h-3.5 w-3.5 text-primary" />
                  {testingEmail ? "Sending…" : "Test"}
                </Button>
              </div>
            </div>

            <div className="pt-4">
              <div className="mb-3">
                <p className="text-[13px] font-semibold">Choose what you receive on email</p>
                <p className="mt-1 text-xs text-subtle">Select which automated workspace updates are emailed to your inbox.</p>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-3">
                <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/20 p-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">Tasks</p>
                    <p className="mt-0.5 text-[11px] text-subtle">Due today or overdue</p>
                  </div>
                  <Toggle checked={extras.emailTaskReminders} label="Email task reminders" onChange={(next) => setEmailSettings({ emailTaskReminders: next })} />
                </div>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/20 p-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">Renewals</p>
                    <p className="mt-0.5 text-[11px] text-subtle">3 days before billing</p>
                  </div>
                  <Toggle checked={extras.emailRenewalAlerts} label="Email renewal alerts" onChange={(next) => setEmailSettings({ emailRenewalAlerts: next })} />
                </div>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/20 p-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">Weekly digest</p>
                    <p className="mt-0.5 text-[11px] text-subtle">Monday revenue recap</p>
                  </div>
                  <Toggle checked={extras.emailWeeklyDigest} label="Email weekly digest" onChange={(next) => setEmailSettings({ emailWeeklyDigest: next })} />
                </div>
              </div>
            </div>
          </Card>

          {/* 5. Telegram & WhatsApp alerts */}
          <Card id="settings-notifications" className="scroll-mt-16 lg:scroll-mt-5 rounded-2xl p-5 sm:p-6">
            <SectionHeading eyebrow="Telegram & WhatsApp alerts" title="Telegram & WhatsApp Alerts" description="Connect @OrdinaDeck_bot to log income, tasks, expenses, and orders from Telegram, ask for monthly reports, and receive automated reminders." icon={Bell} />

            {/* Featured Telegram Setup Card */}
            <div className="mb-5 rounded-2xl border border-teal-500/20 bg-gradient-to-br from-teal-500/[0.06] via-cyan-500/[0.04] to-transparent p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#27A7E7] text-white shadow-sm">
                    <FaTelegram className="h-6 w-6" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold">OrdinaDeck Telegram Assistant</h3>
                      {telegramConnected ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" />Connected
                        </span>
                      ) : extras.telegramChatId.trim() ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                          Paused
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-[10px] font-semibold text-subtle">
                          Not linked
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-subtle">Free two-way AI control + daily reminders on Telegram.</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={testingTg || !extras.telegramChatId.trim()}
                    onClick={async () => {
                      setTestingTg(true);
                      try {
                        await sendTelegramTest();
                        toast.success("Test alert sent to your Telegram!");
                      } catch (err) {
                        toast.error((err as Error).message);
                      } finally {
                        setTestingTg(false);
                      }
                    }}
                  >
                    <Bell className="h-3.5 w-3.5 text-primary" />
                    {testingTg ? "Sending…" : "Test alert"}
                  </Button>
                  <a
                    href="https://t.me/OrdinaDeck_bot"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-xl bg-teal-600 px-3.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-teal-700"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Open @OrdinaDeck_bot
                    <ExternalLink className="h-3 w-3 opacity-80" />
                  </a>
                </div>
              </div>

              {/* 3-Step Connection Guide */}
              <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
                <div className="rounded-xl border border-border/70 bg-surface/80 p-3">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary-soft text-[11px] font-bold text-primary">1</span>
                  <p className="mt-2 text-xs font-semibold">Search @OrdinaDeck_bot</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-subtle">Open Telegram, search <span className="font-mono font-semibold text-fg">@OrdinaDeck_bot</span>, or click the button above.</p>
                </div>
                <div className="rounded-xl border border-border/70 bg-surface/80 p-3">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary-soft text-[11px] font-bold text-primary">2</span>
                  <p className="mt-2 text-xs font-semibold">Click Start to get ID</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-subtle">Tap <span className="font-semibold text-fg">Start</span> (or send <span className="font-mono font-semibold text-fg">/start</span>) and copy <span className="font-semibold text-fg">Your Telegram Chat ID</span>.</p>
                </div>
                <div className="rounded-xl border border-border/70 bg-surface/80 p-3">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary-soft text-[11px] font-bold text-primary">3</span>
                  <p className="mt-2 text-xs font-semibold">Paste ID below</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-subtle">Paste the number in the <span className="font-semibold text-fg">Telegram Chat ID</span> field and keep <span className="font-semibold text-fg">Active</span> checked.</p>
                </div>
              </div>

              {/* Chat ID Input */}
              <div className="mt-4 flex flex-col gap-3 rounded-xl border border-border/70 bg-surface p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-semibold">Telegram Chat ID</p>
                  <p className="mt-0.5 text-[11px] text-subtle">Paste the numeric ID returned by <span className="font-mono">@OrdinaDeck_bot</span>.</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <Input
                    className="h-9 w-44 font-mono text-xs"
                    placeholder="e.g. 7931531425"
                    value={extras.telegramChatId}
                    onChange={(e) => setWhatsAppSettings({ telegramChatId: e.target.value.trim() })}
                  />
                  <div className="flex items-center gap-2">
                    <Toggle
                      checked={extras.telegramEnabled}
                      label="Telegram bot active"
                      onChange={(next) => {
                        setWhatsAppSettings({ telegramEnabled: next });
                        toast.success(next ? "Telegram bot enabled" : "Telegram bot paused");
                      }}
                    />
                    <span className="text-xs font-medium">{extras.telegramEnabled ? "Active" : "Paused"}</span>
                  </div>
                </div>
              </div>

              {/* What you can control from Telegram */}
              <div className="mt-4 rounded-xl border border-border/70 bg-surface/70 p-3.5">
                <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold">
                  <Terminal className="h-3.5 w-3.5 text-primary" />
                  Control everything from Telegram
                </div>
                <div className="grid gap-2.5 text-[11px] sm:grid-cols-3">
                  <div className="rounded-lg bg-muted/50 p-2.5">
                    <p className="font-semibold text-fg">Log Income &amp; Expenses</p>
                    <p className="mt-1 text-subtle">“Received $500 from Upwork for website”</p>
                    <p className="mt-0.5 text-subtle">“Renewed Figma for $15”</p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-2.5">
                    <p className="font-semibold text-fg">Add Tasks &amp; Orders</p>
                    <p className="mt-1 text-subtle">“/add Send invoice to client”</p>
                    <p className="mt-0.5 text-subtle">“New Fiverr order for $250 due Friday”</p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-2.5">
                    <p className="font-semibold text-fg">Monthly Details &amp; Status</p>
                    <p className="mt-1 text-subtle">“/summary” — active orders &amp; tasks</p>
                    <p className="mt-0.5 text-subtle">“What income did I receive this month?”</p>
                  </div>
                </div>
              </div>
            </div>

            <NotificationsRow />
            <NotificationSoundRow />
            <SettingRow title="WhatsApp number (Optional)" description="Include country code (e.g. +923001234567). Works with instant wa.me buttons.">
              <div className="flex gap-2">
                <Input className="h-9 w-48 text-xs" placeholder="+923001234567" value={extras.whatsappPhone} onChange={(e) => setWhatsAppSettings({ whatsappPhone: e.target.value })} />
                <Button size="sm" variant="outline" disabled={!extras.whatsappPhone.trim()} onClick={() => openWhatsApp(extras.whatsappPhone, `Hi! OrdinaDeck WhatsApp reminders are connected for ${data.settings.name || "my workspace"}.`)}><FaWhatsapp className="h-3.5 w-3.5 text-[#25D366]" />Test</Button>
              </div>
            </SettingRow>
            <div className="pt-4">
              <div className="mb-3">
                <p className="text-[13px] font-semibold">Automated alert topics</p>
                <p className="mt-1 text-xs text-subtle">Choose which automated alerts are sent to your Telegram Bot (and WhatsApp when configured).</p>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-3">
                <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/20 p-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">Tasks</p>
                    <p className="mt-0.5 text-[11px] text-subtle">Due today or overdue</p>
                  </div>
                  <Toggle checked={extras.whatsappTaskReminders} label="Task reminders" onChange={(next) => setWhatsAppSettings({ whatsappTaskReminders: next })} />
                </div>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/20 p-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">Renewals</p>
                    <p className="mt-0.5 text-[11px] text-subtle">3 days before billing</p>
                  </div>
                  <Toggle checked={extras.whatsappRenewalAlerts} label="Renewal alerts" onChange={(next) => setWhatsAppSettings({ whatsappRenewalAlerts: next })} />
                </div>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/20 p-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">Weekly digest</p>
                    <p className="mt-0.5 text-[11px] text-subtle">Monday revenue recap</p>
                  </div>
                  <Toggle
                    checked={extras.whatsappWeeklyDigest}
                    label="Weekly digest"
                    onChange={(next) => {
                      setWhatsAppSettings({ whatsappWeeklyDigest: next });
                      if (auth.userId) {
                        const action = next
                          ? scheduleMondayWeeklySummary(auth.userId, Intl.DateTimeFormat().resolvedOptions().timeZone)
                          : cancelMondayWeeklySummary(auth.userId);
                        void action.catch((err: unknown) => {
                          toast.error((err as Error)?.message || "Could not update weekly summary schedule.");
                        });
                      }
                    }}
                  />
                </div>
              </div>
            </div>
          </Card>

          {/* 5. Data, Export & Privacy */}
          {/* 4b. Integrations: Personal WhatsApp AI Agent */}
          <WhatsAppAgentSection />

          <Card id="settings-data" className="scroll-mt-16 lg:scroll-mt-5 rounded-2xl p-5 sm:p-6">
            <SectionHeading
              eyebrow="Your information"
              title="Data export & privacy"
              description="Export spreadsheets or full JSON backups anytime, and review how your workspace data is protected."
              icon={ShieldCheck}
            />
            <div className="rounded-2xl border border-border/70 bg-muted/20 p-4">
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold">
                <Download className="h-4 w-4 text-primary" />Export your workspace
              </div>
              <ExportSection />
            </div>

            <div className="mt-4 rounded-2xl border border-border/70 bg-muted/20 p-4">
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold">
                <LockKeyhole className="h-4 w-4 text-primary" />Privacy &amp; security guarantees
              </div>
              <div className="grid gap-2.5 text-xs sm:grid-cols-3">
                <div className="rounded-xl border border-border/60 bg-surface p-3">
                  <p className="font-semibold text-fg">{auth.enabled ? "Row-Level Isolation" : "Local-Only Storage"}</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-subtle">
                    {auth.enabled
                      ? "Your records are tied to your user ID and protected by Supabase Row Level Security."
                      : "All data stays inside this browser. Export backups regularly so you never lose records."}
                  </p>
                </div>
                <div className="rounded-xl border border-border/60 bg-surface p-3">
                  <p className="font-semibold text-fg">Protected AI Keys</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-subtle">
                    {auth.enabled
                      ? "AI requests run through authenticated server Edge Functions—API keys never reach the browser."
                      : "Commands are sent only to your configured AI endpoint. Voice recognition uses your browser."}
                  </p>
                </div>
                <div className="rounded-xl border border-border/60 bg-surface p-3">
                  <p className="font-semibold text-fg">Human-in-the-Loop</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-subtle">
                    In the web assistant, nothing proposed by AI is saved to your workspace until you review and confirm.
                  </p>
                </div>
              </div>
            </div>
          </Card>

          <p className="px-1 text-center text-[10px] text-subtle">OrdinaDeck settings · Your workspace, your way</p>
        </div>
      </div>

      <AvatarCropModal
        open={!!cropSrc}
        imageSrc={cropSrc}
        saving={savingAvatar}
        onCancel={closeCropper}
        onSave={(res) => void handleSaveCroppedAvatar(res)}
      />
    </div>
  );
}
