import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { getISOWeek, getISOWeekYear } from "date-fns";
import { CalendarCheck, Sparkles, X } from "lucide-react";
import { FaWhatsapp } from "react-icons/fa6";
import { Button, Card } from "@/components/ui/primitives";
import { useStore } from "@/store/store";
import { useExtras } from "@/lib/workspaceExtras";
import { buildWeeklyDigest } from "@/lib/digest";
import { digestWhatsAppMessage, openWhatsApp } from "@/lib/whatsapp";
import { money } from "@/lib/utils";

const weekKey = (d = new Date()) => `${getISOWeekYear(d)}-W${getISOWeek(d)}`;
const KEY = "ordinadeck-weekly-summary-dismissed";
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

/** Once a week (until dismissed) shows last 7 days at a glance, with one-tap AI summary or WhatsApp. */
export function WeeklySummary() {
  const { data } = useStore();
  const { extras } = useExtras();
  const nav = useNavigate();
  const [hidden, setHidden] = useState(() => read() === weekKey());
  if (hidden) return null;
  const d = buildWeeklyDigest(data, extras);
  if (d.revenue === 0 && d.expenses === 0 && d.overdueCount === 0 && d.hours === 0) return null;
  const c = d.currency;
  const dismiss = () => { try { localStorage.setItem(KEY, weekKey()); } catch { /* storage unavailable */ } setHidden(true); };
  return (
    <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between" aria-label="Weekly summary">
      <div className="flex min-w-0 items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary"><CalendarCheck className="h-5 w-5" /></span>
        <div className="min-w-0">
          <p className="text-sm font-semibold">Your week at a glance <span className="font-normal text-subtle">({d.from} to {d.to})</span></p>
          <p className="mt-0.5 text-xs text-subtle">
            Earned <b className="text-fg">{money(d.revenue, c)}</b> · spent <b className="text-fg">{money(d.expenses, c)}</b> · profit <b className={d.profit < 0 ? "text-danger" : "text-success"}>{money(d.profit, c)}</b>
            {d.hours > 0 && <> · {d.hours.toFixed(1)}h tracked</>}{d.overdueCount > 0 && <> · <b className="text-warn">{d.overdueCount} overdue</b></>}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" onClick={() => nav("/assistant", { state: { prompt: d.prompt } })}><Sparkles className="h-4 w-4" />AI summary</Button>
        <Button size="sm" onClick={() => openWhatsApp(extras.whatsappPhone, digestWhatsAppMessage(d))}><FaWhatsapp className="h-4 w-4 text-[#25D366]" />WhatsApp</Button>
        <Button size="icon" aria-label="Dismiss weekly summary" onClick={dismiss}><X className="h-4 w-4" /></Button>
      </div>
    </Card>
  );
}
