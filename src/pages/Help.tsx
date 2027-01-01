import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronDown, Copy, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button, Card } from "@/components/ui/primitives";
import { useStore } from "@/store/store";
import { useAuth } from "@/auth/AuthProvider";

const COMMANDS = [
  "Create a Fiverr logo design order for $250, due Friday",
  "Received $500 from Upwork for website development, renewed Figma for $15, and remind me to submit the project tomorrow",
  "Show my total earnings this month",
  "Kal Fiverr ka 200 dollar wala order complete karna hai",
];
const FAQ_TOPICS: { topic: string; items: [string, string][] }[] = [
  {
    topic: "AI & Voice",
    items: [
      ["Does the AI save things on its own?", "No. The assistant only prepares review cards. Nothing is saved until you press Confirm. You can edit any field or discard it."],
      ["Which browsers support voice input?", "Live speech recognition depends on your browser's speech service, which works in Chrome, Edge and Safari. Firefox shows a message and lets you type instead."],
    ],
  },
  {
    topic: "Orders & Finances",
    items: [
      ["How are platform fees calculated?", "Net = Gross − Fee, where Fee = Gross × fee %. Marketplace presets live in Settings → Marketplaces. Changing a preset never alters saved orders."],
      ["Why are some transactions missing from my totals?", "Totals and charts are calculated in your base currency. Any record in a different currency is listed in its own currency and flagged in the note under the totals."],
    ],
  },
  {
    topic: "Sync, Privacy & Backup",
    items: [
      ["Does it work offline?", "In cloud mode, installed or previously opened, the app shell and your last synced data open offline. Edits queue on the device and sync when you reconnect."],
      ["Is my data private?", "In cloud mode each record belongs to your account and database rules stop other accounts reading it. In local mode data stays inside your browser."],
      ["How do I back up or move my data?", "Settings → Data export downloads each record type as CSV and a full JSON backup. You can import that JSON file on another device."],
    ],
  },
];
const FAQ: [string, string][] = FAQ_TOPICS.flatMap((g) => g.items);

export default function Help() {
  const nav = useNavigate(); const { data, status, online, pendingCount } = useStore(); const auth = useAuth();
  const [open, setOpen] = useState<number | null>(0);
  const [find, setFind] = useState("");
  const diag = () => [
    `OrdinaDeck diagnostics`, `Mode: ${auth.enabled ? "cloud" : "local"}`, `Online: ${online}`, `Sync status: ${status}`, `Pending changes: ${pendingCount}`,
    `Base currency: ${data.settings.currency}`, `Records: ${data.orders.length} orders, ${data.income.length} income, ${data.expenses.length} expenses, ${data.subscriptions.length} subscriptions, ${data.tasks.length} tasks, ${data.notes.length} notes`,
    `Speech recognition: ${("SpeechRecognition" in window || "webkitSpeechRecognition" in window) ? "available" : "unavailable"}`, `Service worker: ${"serviceWorker" in navigator ? "supported" : "unsupported"}`, `Browser: ${navigator.userAgent}`,
  ].join("\n");
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Card className="p-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4 text-primary" />Things to try with the AI assistant</h2>
        <p className="mt-1 text-xs text-subtle">Selecting an example sends it to the assistant. It only prepares review cards; nothing is saved until you confirm.</p>
        <ul className="mt-3 space-y-2">{COMMANDS.map((c) => (
          <li key={c}><button onClick={() => nav("/assistant", { state: { prompt: c } })} className="w-full rounded-xl border bg-bg px-3 py-2 text-left text-sm hover:bg-muted">{c}</button></li>))}</ul>
      </Card>
      <input type="search" aria-label="Search questions" placeholder="Search questions" value={find} onChange={(e) => setFind(e.target.value)} className="h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm text-fg" />
      <div className="space-y-4">
        {FAQ_TOPICS.map(({ topic, items }) => {
          const term = find.trim().toLowerCase();
          const matched = items.filter(([q, a]) => `${topic} ${q} ${a}`.toLowerCase().includes(term));
          if (matched.length === 0) return null;
          return (
            <Card key={topic} className="divide-y">
              <h2 className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-subtle">{topic}</h2>
              {matched.map(([q, a]) => {
                const i = FAQ.findIndex(([fq]) => fq === q);
                return (
                  <div key={q}>
                    <button className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left text-sm font-medium" aria-expanded={open === i} aria-controls={`faq-${i}`} onClick={() => setOpen(open === i ? null : i)}>
                      {q}<ChevronDown className={"h-4 w-4 shrink-0 text-subtle transition-transform " + (open === i ? "rotate-180" : "")} /></button>
                    {open === i && <p id={`faq-${i}`} className="px-5 pb-4 text-sm leading-relaxed text-subtle">{a}</p>}
                  </div>
                );
              })}
            </Card>
          );
        })}
      </div>
      <Card className="p-5">
        <h2 className="text-sm font-semibold">Troubleshooting</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-subtle">
          <li>Microphone blocked: allow microphone access for this site in your browser's address-bar settings, then try again.</li>
          <li>Changes not syncing: check the status indicator in the top bar, then use Retry sync in the banner. Queued changes stay on this device until they succeed.</li>
          <li>AI not responding: the AI function needs to be running and configured, see the README. Your typed command is kept so you can retry.</li>
          <li>Something looks wrong: copy the diagnostics below when reporting the problem. It contains record counts and browser details, not your record contents.</li>
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => navigator.clipboard.writeText(diag()).then(() => toast.success("Diagnostics copied"), () => toast.error("Couldn't copy. Your browser blocked clipboard access."))}><Copy className="h-4 w-4" />Copy diagnostics</Button>
          <Link to="/settings" className="inline-flex h-9 items-center rounded-xl border bg-surface px-3.5 text-sm font-semibold shadow-sm hover:border-primary/40 hover:bg-primary-soft hover:text-primary">Open settings</Link>
        </div>
      </Card>
    </div>
  );
}
