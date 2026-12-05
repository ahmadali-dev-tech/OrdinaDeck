import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  UserRound, SlidersHorizontal, Moon, Sun, Store, Bell,
  Download, ShieldCheck, LockKeyhole, LogOut, Plus, Trash2, Check,
  ChevronRight, Sparkles, CircleHelp, Monitor, Database, Palette, RotateCcw,
  MessageCircle, Send, ExternalLink, Bot, CheckCircle2, Terminal
} from "lucide-react";
import { Card, Input, Button } from "@/components/ui/primitives";
import { useStore } from "@/store/store";
import { useExtras } from "@/lib/workspaceExtras";
import { openWhatsApp } from "@/lib/whatsapp";
import { CURRENCIES } from "@/lib/fees";
import { VOICE_LANGS } from "@/lib/useVoice";
import { useAuth } from "@/auth/AuthProvider";
import { clearCachedDataIfSynced } from "@/store/offlineDb";
import { EXPORTS, exportBackup, exportCollection } from "@/lib/exportData";

function SectionHeading({ eyebrow, title, description, icon: Icon }: {
  eyebrow: string; title: string; description: string; icon: React.ElementType;
}) {
  return (
    <div className="mb-5 flex items-start gap-3">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary"><Icon className="h-[18px] w-[18px]" /></div>
      <div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-primary">{eyebrow}</p><h2 className="mt-1 text-lg font-semibold tracking-tight">{title}</h2><p className="mt-1 max-w-2xl text-xs leading-relaxed text-subtle">{description}</p></div>
    </div>
  );
}
function SettingRow({ title, description, children, last = false }: {
  title: string; description?: string; children: React.ReactNode; last?: boolean;
}) {
  return <div className={`flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between ${last ? "" : "border-b border-border/70"}`}>
    <div className="min-w-0"><p className="text-[13px] font-semibold">{title}</p>{description && <p className="mt-1 max-w-xl text-xs leading-relaxed text-subtle">{description}</p>}</div>
    <div className="shrink-0">{children}</div>
  </div>;
}
function NotificationsRow() {
  const supported = typeof Notification !== "undefined";
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">(supported ? Notification.permission : "unsupported");
  const ask = async () => { try { const r = await Notification.requestPermission(); setPerm(r); if (r === "granted") toast.success("Browser notifications enabled"); else toast.error("Notifications were not allowed"); } catch { toast.error("Couldn't request permission in this browser"); } };
  return <SettingRow title="Browser notifications" description="Optional desktop alerts for reminders and subscription renewals while OrdinaDeck is open.">
    <div className="flex items-center gap-3"><span className="text-xs font-medium text-subtle">{perm === "unsupported" ? "Not supported" : perm === "granted" ? "Enabled" : perm === "denied" ? "Blocked" : "Disabled"}</span>{perm === "default" && <Button size="sm" onClick={() => void ask()}>Enable alerts</Button>}{perm === "granted" && <span className="flex items-center gap-1 text-xs font-semibold text-success"><Check className="h-3.5 w-3.5" />On</span>}</div>
  </SettingRow>;
}
function PasswordRow() {
  const auth = useAuth(); const [pw, setPw] = useState(""); const [busy, setBusy] = useState(false);
  return <form className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between" onSubmit={async (e) => { e.preventDefault(); if (pw.length < 8) return toast.error("Use at least 8 characters"); setBusy(true); try { await auth.updatePassword(pw); setPw(""); toast.success("Password updated"); } catch (x) { toast.error((x as Error).message); } finally { setBusy(false); } }}>
    <div><p className="text-[13px] font-semibold">Change password</p><p className="mt-1 text-xs text-subtle">Choose at least 8 characters.</p></div>
    <div className="flex gap-2"><Input type="password" autoComplete="new-password" aria-label="New password" placeholder="New password" className="w-48" value={pw} onChange={(e) => setPw(e.target.value)} /><Button type="submit" size="sm" disabled={busy || !pw}>{busy ? "Updating…" : "Update"}</Button></div>
  </form>;
}
function ExportSection() {
  const { data } = useStore();
  return <div className="space-y-3">
    <p className="text-xs leading-relaxed text-subtle">Download workspace records as CSV for spreadsheets, or create a full JSON backup. Exports include the data currently available in your workspace.</p>
    <div className="flex flex-wrap gap-2">{(Object.keys(EXPORTS) as (keyof typeof EXPORTS)[]).map((k) => <Button key={k} size="sm" variant="outline" onClick={() => { const n = exportCollection(k, data); n ? toast.success(`Exported ${n} ${EXPORTS[k].label.toLowerCase()} record${n === 1 ? "" : "s"}`) : toast.info(`No ${EXPORTS[k].label.toLowerCase()} yet. Downloaded headers only.`); }}>{EXPORTS[k].label} CSV</Button>)}<Button size="sm" variant="primary" onClick={() => { exportBackup(data); toast.success("Backup downloaded"); }}><Download className="h-3.5 w-3.5" />Full backup</Button></div>
  </div>;
}
export default function Settings() {
  const auth = useAuth();
  const { data, setSettings, pendingCount } = useStore();
  const { extras, setTaxRate, setUseConversion, setExchangeRate, resetRates, setGoals, setWhatsAppSettings } = useExtras();
  const [signingOut, setSigningOut] = useState(false);
  const [active, setActive] = useState("profile");
  const [displayName, setDisplayName] = useState(data.settings.name);
  const [newMarketplace, setNewMarketplace] = useState("");
  const sections = useMemo(() => [
    { id: "profile", label: "Profile", icon: UserRound },
    { id: "preferences", label: "Preferences", icon: SlidersHorizontal },
    { id: "marketplaces", label: "Marketplace fees", icon: Store },
    { id: "notifications", label: "Telegram & Alerts", icon: Bell },
    { id: "data", label: "Data & privacy", icon: Database },
  ], []);
  const signOut = async () => {
    if (pendingCount > 0 && !window.confirm(`${pendingCount} unsynced change${pendingCount === 1 ? "" : "s"} will stay saved on this device and sync next time you sign in. Sign out anyway?`)) return;
    setSigningOut(true); let signedOut = false;
    try { await auth.signOut(); signedOut = true; if (auth.userId) { const cleared = await clearCachedDataIfSynced(auth.userId); if (!cleared) toast.warning("Signed out. Offline data and unsynced changes were kept on this device."); } }
    catch (error) { toast.error(signedOut ? "Signed out, but couldn't clear the offline copy: " + (error as Error).message : "Couldn't sign out: " + (error as Error).message); }
    finally { setSigningOut(false); }
  };
  const saveName = () => { setSettings({ name: displayName.trim() }); toast.success("Profile updated"); };
  const saveMarketplace = (i: number, patch: Partial<{ name: string; feePct: number }>) => { setSettings({ marketplaces: data.settings.marketplaces.map((m, j) => j === i ? { ...m, ...patch } : m) }); toast.success("Marketplace fee saved"); };
  const goTo = (id: string) => { setActive(id); document.getElementById(`settings-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const telegramConnected = Boolean(extras.telegramChatId.trim() && extras.telegramEnabled);

  return (
    <div className="mx-auto max-w-[1180px] space-y-7 pb-10">
      <div className="relative overflow-hidden rounded-3xl bg-[#111827] px-6 py-7 text-white shadow-xl shadow-indigo-950/10 sm:px-8 sm:py-8">
        <div className="pointer-events-none absolute -right-12 -top-28 h-72 w-72 rounded-full bg-violet-500/20 blur-3xl" /><div className="pointer-events-none absolute bottom-[-130px] left-[42%] h-64 w-64 rounded-full bg-indigo-500/15 blur-3xl" />
        <div className="relative flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
          <div><div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[.07] px-3 py-1 text-[10px] font-semibold uppercase tracking-[.15em] text-violet-200"><Sparkles className="h-3 w-3" />Workspace controls</div><h1 className="text-3xl font-bold tracking-tight sm:text-[34px]">Settings</h1><p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-300">Make OrdinaDeck work the way you do. Manage your profile, preferences, Telegram bot, and workspace data.</p></div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[.05] px-3 py-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_0_4px_rgba(52,211,153,.12)]" />
              {auth.enabled ? "Account connected" : "Local workspace"}
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[.05] px-3 py-1.5">
              <Send className="h-3 w-3 text-indigo-300" />
              {telegramConnected ? "Telegram linked" : "Telegram not linked"}
            </span>
          </div>
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[230px_minmax(0,1fr)]">
        <aside className="space-y-3 lg:sticky lg:top-5">
          <Card className="overflow-hidden rounded-2xl p-3">
            <p className="px-3 pb-2 pt-1 text-[10px] font-bold uppercase tracking-[.15em] text-subtle">Manage</p>
            <nav className="space-y-1">{sections.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => goTo(id)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition-colors ${active === id ? "bg-primary-soft text-primary" : "text-subtle hover:bg-muted hover:text-fg"}`}><Icon className="h-4 w-4" />{label}<ChevronRight className={`ml-auto h-3.5 w-3.5 ${active === id ? "opacity-100" : "opacity-0"}`} /></button>)}</nav>
          </Card>
          <Card className="rounded-2xl p-4">
            <div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 text-sm font-bold text-white">{(data.settings.name || auth.email || "O")[0].toUpperCase()}</div><div className="min-w-0"><p className="truncate text-xs font-bold">{data.settings.name || "Your workspace"}</p><p className="mt-1 truncate text-[10px] text-subtle">{auth.email || "Personal workspace"}</p></div></div>
            <div className="mt-4 flex items-center justify-between border-t border-border/70 pt-3 text-[10px] text-subtle"><span>Workspace status</span><span className="font-semibold text-success">Active</span></div>
          </Card>
        </aside>

        <div className="min-w-0 space-y-5">
          <Card id="settings-profile" className="scroll-mt-5 rounded-2xl p-5 sm:p-6">
            <SectionHeading eyebrow="Your account" title="Profile & account" description="Personalize the name shown around your workspace and manage account access." icon={UserRound} />
            <SettingRow title="Display name" description="Used for your dashboard greeting and workspace identity."><div className="flex gap-2"><Input className="w-48" value={displayName} onChange={(e) => setDisplayName(e.target.value)} onBlur={saveName} onKeyDown={(e) => { if (e.key === "Enter") { e.currentTarget.blur(); saveName(); } }} placeholder="Your name" /><Button size="sm" onClick={saveName}>Save</Button></div></SettingRow>
            <SettingRow title="Email address" description="Your sign-in identity for this OrdinaDeck workspace." last><div className="rounded-lg bg-muted px-3 py-2 text-xs font-medium">{auth.email || "Local mode — no account email"}</div></SettingRow>
            {auth.enabled && <><div className="border-t border-border/70"><PasswordRow /></div><div className="flex flex-col gap-3 border-t border-border/70 pt-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-[13px] font-semibold">Sign out</p><p className="mt-1 text-xs text-subtle">Sign out of this device. Unsynced changes will be kept locally.</p></div><Button size="sm" variant="outline" disabled={signingOut} onClick={() => void signOut()}><LogOut className="h-3.5 w-3.5" />{signingOut ? "Signing out…" : "Sign out"}</Button></div></>}
            {!auth.enabled && <div className="mt-4 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs leading-relaxed text-subtle"><CircleHelp className="mr-2 inline h-4 w-4 text-amber-500" />Local mode is active. Add Supabase keys from the README to enable accounts and cloud sync.</div>}
          </Card>

          <Card id="settings-preferences" className="scroll-mt-5 rounded-2xl p-5 sm:p-6">
            <SectionHeading eyebrow="Personalize" title="Workspace preferences" description="Choose how amounts, appearance, tax estimates, and voice commands work across OrdinaDeck." icon={Palette} />
            <SettingRow title="Base currency" description="Dashboard totals and financial summaries use this currency."><select className="h-10 min-w-36 rounded-xl border border-border bg-surface px-3 text-xs font-semibold outline-none focus:ring-2 focus:ring-primary/20" value={data.settings.currency} onChange={(e) => { setSettings({ currency: e.target.value }); resetRates(e.target.value); toast.success("Currency updated"); }}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></SettingRow>
            <SettingRow title="Multi-currency conversion" description={`Convert foreign currency orders, income, and expenses into ${data.settings.currency} automatically.`}>
              <label className="flex items-center gap-2 text-xs font-semibold">
                <input type="checkbox" className="h-4 w-4" checked={extras.useConversion} onChange={(e) => { setUseConversion(e.target.checked); toast.success(e.target.checked ? "Conversion enabled" : "Conversion disabled"); }} />
                {extras.useConversion ? "Enabled" : "Disabled"}
              </label>
            </SettingRow>
            {extras.useConversion && (
              <div className="border-b border-border/70 py-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-subtle">Exchange rates (1 unit → {data.settings.currency})</p>
                  <Button size="sm" variant="ghost" onClick={() => { resetRates(data.settings.currency); toast.success("Exchange rates reset"); }}><RotateCcw className="h-3.5 w-3.5" />Reset defaults</Button>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {CURRENCIES.filter((c) => c !== data.settings.currency).map((cur) => (
                    <div key={cur} className="flex items-center gap-1.5 rounded-lg border bg-muted/30 px-2.5 py-1.5">
                      <span className="text-xs font-semibold text-subtle w-9">{cur}</span>
                      <Input type="number" step="0.0001" min="0.0001" className="h-7 bg-surface px-2 text-xs" value={extras.exchangeRates[cur] ?? 1} onChange={(e) => setExchangeRate(cur, Number(e.target.value))} />
                    </div>
                  ))}
                </div>
              </div>
            )}
            <SettingRow title="Monthly revenue & hours goals" description="Track live monthly progress and daily pace on your Dashboard.">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-subtle">{data.settings.currency}</span>
                  <Input type="number" min={0} step="50" className="h-9 w-28 text-xs font-semibold" aria-label="Monthly revenue goal" placeholder="Revenue" value={extras.monthlyRevenueGoal || ""} onChange={(e) => setGoals(Number(e.target.value), extras.monthlyHoursGoal)} />
                </div>
                <div className="flex items-center gap-1.5">
                  <Input type="number" min={0} step="1" className="h-9 w-24 text-xs font-semibold" aria-label="Monthly hours goal" placeholder="Hours" value={extras.monthlyHoursGoal || ""} onChange={(e) => setGoals(extras.monthlyRevenueGoal, Number(e.target.value))} />
                  <span className="text-xs text-subtle">hrs</span>
                </div>
              </div>
            </SettingRow>
            <SettingRow title="Estimated tax rate (%)" description="Optional percentage of net profit to set aside for taxes on Dashboard and Insights.">
              <div className="relative w-28">
                <Input type="number" min={0} max={80} step="0.5" className="h-9 pr-7 text-xs font-semibold" value={extras.taxRatePct} onChange={(e) => setTaxRate(Number(e.target.value))} />
                <span className="pointer-events-none absolute right-3 top-2.5 text-xs text-subtle">%</span>
              </div>
            </SettingRow>
            <SettingRow title="Appearance" description="Switch between the light and dark workspace themes."><div className="flex rounded-xl border border-border bg-muted p-1"><button onClick={() => setSettings({ dark: false })} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold ${!data.settings.dark ? "bg-surface text-fg shadow-sm" : "text-subtle"}`}><Sun className="h-3.5 w-3.5" />Light</button><button onClick={() => setSettings({ dark: true })} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold ${data.settings.dark ? "bg-surface text-fg shadow-sm" : "text-subtle"}`}><Moon className="h-3.5 w-3.5" />Dark</button></div></SettingRow>
            <SettingRow title="Voice command language" description="Choose the language your microphone commands are recognized in. Urdu supports Urdu and Roman Urdu; Hindi supports Hinglish."><select aria-label="Voice language" className="h-10 min-w-40 rounded-xl border border-border bg-surface px-3 text-xs font-semibold outline-none focus:ring-2 focus:ring-primary/20" value={data.settings.voiceLang} onChange={(e) => { setSettings({ voiceLang: e.target.value }); toast.success("Voice language updated"); }}>{VOICE_LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</select></SettingRow>
            <SettingRow title="Interface theme" description="The selected appearance is applied immediately throughout your workspace." last><div className="flex items-center gap-2 text-xs text-subtle"><Monitor className="h-4 w-4" />{data.settings.dark ? "Dark appearance active" : "Light appearance active"}</div></SettingRow>
          </Card>

          <Card id="settings-marketplaces" className="scroll-mt-5 rounded-2xl p-5 sm:p-6">
            <SectionHeading eyebrow="Order management" title="Marketplace fee presets" description="Maintain the default platform fees used by your order fee calculator. Existing orders keep their saved fee." icon={Store} />
            <div className="mb-3 grid grid-cols-[minmax(0,1fr)_110px_40px] gap-2 px-1 text-[10px] font-bold uppercase tracking-[.12em] text-subtle"><span>Marketplace</span><span>Fee rate</span><span /></div>
            <div className="space-y-2">{data.settings.marketplaces.map((m, i) => <div key={`${m.name}-${i}`} className="grid grid-cols-[minmax(0,1fr)_110px_40px] items-center gap-2 rounded-xl border border-border/70 bg-muted/30 p-2"><Input key={`${m.name}-name`} defaultValue={m.name} aria-label="Marketplace name" className="h-9 bg-surface" onBlur={(e) => { const n = e.target.value.trim(); if (!n) { e.target.value = m.name; return; } if (n !== m.name) saveMarketplace(i, { name: n }); }} /><div className="relative"><Input type="number" min={0} max={100} step="0.01" className="h-9 bg-surface pr-7" aria-label="Fee percent" defaultValue={m.feePct} onBlur={(e) => { const v = Number(e.target.value); if (isNaN(v) || v < 0 || v > 100) { toast.error("Fee must be 0–100%"); e.target.value = String(m.feePct); return; } if (v !== m.feePct) saveMarketplace(i, { feePct: v }); }} /><span className="pointer-events-none absolute right-3 top-2.5 text-xs text-subtle">%</span></div><Button variant="ghost" size="icon" aria-label={`Remove ${m.name}`} disabled={data.settings.marketplaces.length <= 1} onClick={() => setSettings({ marketplaces: data.settings.marketplaces.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4 text-subtle" /></Button></div>)}</div>
            <div className="mt-3 flex flex-wrap gap-2"><Input value={newMarketplace} onChange={(e) => setNewMarketplace(e.target.value)} placeholder="Add marketplace name…" className="max-w-xs" /><Button size="sm" variant="outline" disabled={!newMarketplace.trim()} onClick={() => { setSettings({ marketplaces: [...data.settings.marketplaces, { name: newMarketplace.trim(), feePct: 0 }] }); setNewMarketplace(""); toast.success("Marketplace added"); }}><Plus className="h-3.5 w-3.5" />Add marketplace</Button></div>
          </Card>

          <Card id="settings-notifications" className="scroll-mt-5 rounded-2xl p-5 sm:p-6">
            <SectionHeading eyebrow="Stay informed & control remotely" title="Telegram Bot & Notifications" description="Connect @OrdinaDeck_bot to log income, tasks, expenses, and orders from Telegram, ask for monthly reports, and receive automated reminders." icon={Bell} />

            {/* Featured Telegram Setup Card */}
            <div className="mb-5 rounded-2xl border border-indigo-500/20 bg-gradient-to-br from-indigo-500/[0.06] via-violet-500/[0.04] to-transparent p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm">
                    <Bot className="h-5 w-5" />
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
                <a
                  href="https://t.me/OrdinaDeck_bot"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700"
                >
                  <Send className="h-3.5 w-3.5" />
                  Open @OrdinaDeck_bot
                  <ExternalLink className="h-3 w-3 opacity-80" />
                </a>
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
                  <label className="flex items-center gap-1.5 text-xs font-medium">
                    <input
                      type="checkbox"
                      className="h-4 w-4"
                      checked={extras.telegramEnabled}
                      onChange={(e) => {
                        setWhatsAppSettings({ telegramEnabled: e.target.checked });
                        toast.success(e.target.checked ? "Telegram bot enabled" : "Telegram bot paused");
                      }}
                    />
                    Active
                  </label>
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
            <SettingRow title="WhatsApp number (Optional)" description="Include country code (e.g. +923001234567). Works with instant wa.me buttons and CallMeBot reminders.">
              <div className="flex gap-2">
                <Input className="h-9 w-48 text-xs" placeholder="+923001234567" value={extras.whatsappPhone} onChange={(e) => setWhatsAppSettings({ whatsappPhone: e.target.value })} />
                <Button size="sm" variant="outline" disabled={!extras.whatsappPhone.trim()} onClick={() => openWhatsApp(extras.whatsappPhone, `Hi! OrdinaDeck WhatsApp reminders are connected for ${data.settings.name || "my workspace"}.`)}><MessageCircle className="h-3.5 w-3.5 text-success" />Test</Button>
              </div>
            </SettingRow>
            <SettingRow title="CallMeBot API key (Optional)" description='Free personal WhatsApp alerts when CallMeBot slots are open: message "I allow callmebot to send me messages" to +34 644 71 81 99.'>
              <Input className="h-9 w-48 text-xs" placeholder="CallMeBot API key" value={extras.callmebotApiKey} onChange={(e) => setWhatsAppSettings({ callmebotApiKey: e.target.value })} />
            </SettingRow>
            <SettingRow title="Automated alert topics" description="Sent automatically to Telegram Bot (and WhatsApp when configured) for due tasks, 3-day renewals, and Monday digests." last>
              <div className="flex flex-wrap gap-3 text-xs">
                <label className="flex items-center gap-1.5"><input type="checkbox" className="h-3.5 w-3.5" checked={extras.whatsappTaskReminders} onChange={(e) => setWhatsAppSettings({ whatsappTaskReminders: e.target.checked })} />Tasks</label>
                <label className="flex items-center gap-1.5"><input type="checkbox" className="h-3.5 w-3.5" checked={extras.whatsappRenewalAlerts} onChange={(e) => setWhatsAppSettings({ whatsappRenewalAlerts: e.target.checked })} />Renewals</label>
                <label className="flex items-center gap-1.5"><input type="checkbox" className="h-3.5 w-3.5" checked={extras.whatsappWeeklyDigest} onChange={(e) => setWhatsAppSettings({ whatsappWeeklyDigest: e.target.checked })} />Weekly digest</label>
              </div>
            </SettingRow>
          </Card>

          <Card id="settings-data" className="scroll-mt-5 rounded-2xl p-5 sm:p-6">
            <SectionHeading eyebrow="Your information" title="Data, export & privacy" description="Take a copy of your workspace data and understand how your information is stored." icon={ShieldCheck} />
            <div className="rounded-xl border border-border/70 bg-muted/30 p-4"><div className="mb-3 flex items-center gap-2 text-xs font-semibold"><Download className="h-4 w-4 text-primary" />Export your workspace</div><ExportSection /></div>
            <div className="mt-4 space-y-2 rounded-xl border border-border/70 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold"><LockKeyhole className="h-4 w-4 text-primary" />Privacy & security</div>
              <ul className="list-disc space-y-2 pl-5 text-xs leading-relaxed text-subtle">{auth.enabled ? <><li>Your records are tied to your account and protected by database row-level security.</li><li>AI requests go through a server function that requires your signed-in session. The AI key is never exposed in the app.</li><li>A copy of your data is cached on this device for offline use. Use a trusted device.</li></> : <><li>Local mode: your data stays in this browser and is not sent to a database. Clearing browser data deletes it, so export a backup.</li><li>Text you send to the AI assistant is sent to the configured AI service to be interpreted. Voice recognition uses your browser's speech service.</li></>}<li>Nothing the AI proposes is saved without your confirmation.</li></ul>
            </div>
          </Card>

          <p className="px-1 text-center text-[10px] text-subtle">OrdinaDeck settings · Your workspace, your way</p>
        </div>
      </div>
    </div>
  );
}
