import { useEffect, useRef } from "react";
import { addMonths, addWeeks, addYears, format, parseISO } from "date-fns";
import { toast } from "sonner";
import { useStore } from "@/store/store";
import { useExtras } from "@/lib/workspaceExtras";
import { calcFee } from "@/lib/fees";
import { buildWeeklyDigest, isInvoiceOverdue } from "@/lib/digest";
import { digestWhatsAppMessage, openWhatsApp, orderWhatsAppMessage } from "@/lib/whatsapp";
import { playNotificationSound } from "@/lib/sound";
import { money } from "@/lib/utils";
import type { Cycle } from "@/store/types";

const advanceCycle = (iso: string, c: Cycle) =>
  format({ weekly: addWeeks, monthly: addMonths, quarterly: (d: Date, n: number) => addMonths(d, 3 * n), yearly: addYears }[c](parseISO(iso), 1), "yyyy-MM-dd");

const INVOICE_REM_KEY = "ordinadeck:inv-reminded:v1";
const MONDAY_DIGEST_KEY = "ordinadeck:monday-digest:v1";

function getDailyMap(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(INVOICE_REM_KEY) || "{}"); } catch { return {}; }
}
function markDailyReminded(id: string, day: string) {
  try {
    const map = getDailyMap();
    map[id] = day;
    localStorage.setItem(INVOICE_REM_KEY, JSON.stringify(map));
  } catch {}
}

/** Fires task reminders, invoice due-date reminders, auto-retainer orders, and Monday weekly digests. */
export function useReminders() {
  const { data, add, update } = useStore();
  const { extras, updateRetainer } = useExtras();
  const dataRef = useRef(data); dataRef.current = data;
  const extrasRef = useRef(extras); extrasRef.current = extras;

  useEffect(() => {
    const tick = () => {
      const now = Date.now();
      const today = format(new Date(), "yyyy-MM-dd");
      let played = false;

      // 1. Task reminders
      dataRef.current.tasks.forEach((t) => {
        if (t.done || !t.reminder || t.reminded || new Date(t.reminder).getTime() > now) return;
        update("tasks", t.id, { reminded: true });
        if (!played) { playNotificationSound(); played = true; }
        toast.warning(`Reminder: ${t.title}`, { duration: 12000 });
        if ("Notification" in window && Notification.permission === "granted") {
          new Notification("OrdinaDeck reminder", { body: t.title });
        }
      });

      // 2. Auto-create orders & invoices for due retainers
      for (const r of extrasRef.current.retainers) {
        if (r.status !== "active" || !r.autoCreateOrder || r.nextDate > today) continue;
        const mp = dataRef.current.settings.marketplaces.find((m) => m.name === r.marketplace);
        const feePct = mp?.feePct ?? 0;
        const { fee, net } = calcFee(r.amount, feePct);
        const periodLabel = format(parseISO(r.nextDate), "MMM yyyy");
        add("orders", {
          title: `${r.source} (${periodLabel})`,
          client: r.source,
          marketplace: r.marketplace || "Direct",
          description: `Auto-generated ${r.cycle} retainer invoice`,
          gross: r.amount,
          currency: r.currency,
          feePct,
          fee,
          net,
          orderDate: today,
          dueDate: r.nextDate,
          delivery: "active",
          payment: "unpaid",
          notes: `Retainer ID: ${r.id}`,
        });
        updateRetainer(r.id, { nextDate: advanceCycle(r.nextDate, r.cycle) });
        toast.success(`Auto-created retainer order & invoice for ${r.source} (${money(r.amount, r.currency)})`);
      }

      // 3. Invoice due-date & overdue automatic reminders (once per day per order)
      const dailyMap = getDailyMap();
      for (const o of dataRef.current.orders) {
        if (o.payment === "paid" || o.delivery === "cancelled" || !o.dueDate) continue;
        const dueToday = o.dueDate === today;
        const overdue = isInvoiceOverdue(o);
        if (!dueToday && !overdue) continue;
        if (dailyMap[o.id] === today) continue;
        markDailyReminded(o.id, today);

        const paid = extrasRef.current.orderPayments
          .filter((p) => p.orderId === o.id)
          .reduce((s, p) => s + p.amount, 0);
        const remaining = Math.max(0, o.net - paid);
        const cp = o.client ? extrasRef.current.clientProfiles[o.client.trim().toLowerCase()] : undefined;

        if (!played) { playNotificationSound(); played = true; }
        toast.warning(
          overdue
            ? `Overdue invoice: ${o.title} (${money(remaining, o.currency)})`
            : `Invoice due today: ${o.title} (${money(remaining, o.currency)})`,
          {
            duration: 14000,
            action: {
              label: "WhatsApp",
              onClick: () => openWhatsApp(cp?.phone, orderWhatsAppMessage(o, remaining, dataRef.current.settings.name)),
            },
          },
        );
        if ("Notification" in window && Notification.permission === "granted") {
          new Notification(overdue ? "Overdue invoice" : "Invoice due today", {
            body: `${o.title} — ${money(remaining, o.currency)}`,
          });
        }
      }

      // 4. Monday Weekly AI Summary prompt/reminder
      if (new Date().getDay() === 1) {
        const lastMonday = localStorage.getItem(MONDAY_DIGEST_KEY);
        const wantsDigest =
          extrasRef.current.whatsappWeeklyDigest ||
          extrasRef.current.emailWeeklyDigest ||
          extrasRef.current.telegramEnabled;
        if (wantsDigest && lastMonday !== today) {
          localStorage.setItem(MONDAY_DIGEST_KEY, today);
          const d = buildWeeklyDigest(dataRef.current, extrasRef.current);
          toast.info(
            `Monday Weekly Summary ready: ${money(d.profit, d.currency)} net profit · ${d.pendingOrdersCount} pending orders`,
            {
              duration: 15000,
              action: {
                label: "Send WhatsApp",
                onClick: () => openWhatsApp(extrasRef.current.whatsappPhone, digestWhatsAppMessage(d)),
              },
            },
          );
        }
      }
    };

    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, []); // eslint-disable-line
}
