import { useEffect, useRef } from "react";
import { format, parseISO } from "date-fns";
import { toast } from "sonner";
import { useStore } from "@/store/store";
import { useExtras } from "@/lib/workspaceExtras";
import { calcFee } from "@/lib/fees";
import { buildWeeklyDigest, isDeliveryOverdue, isInvoiceOverdue } from "@/lib/digest";
import { sendEmail } from "@/lib/email";
import { cloudEnabled } from "@/lib/supabase";
import { digestWhatsAppMessage, openWhatsApp, orderWhatsAppMessage } from "@/lib/whatsapp";
import { playNotificationSound } from "@/lib/sound";
import { money } from "@/lib/utils";
import type { Order } from "@/store/types";
import { collectDueRetainerOrders } from "@/lib/retainerCatchUp";
import { afterFailure, retryDecision, type RetryState } from "@/lib/digestRetry";

const INVOICE_REM_KEY = "ordinadeck:inv-reminded:v1";
const DELIVERY_REM_KEY = "ordinadeck:deliv-reminded:v1";
const QUOTE_ACC_KEY = "ordinadeck:quote-accepted-seen:v1";
const RETAINER_PROC_KEY = "ordinadeck:retainer-processed:v1";
const MONDAY_DIGEST_KEY = "ordinadeck:monday-digest:v1";
const MONDAY_RETRY_KEY = "ordinadeck:monday-digest-retry:v1";
let mondayInFlight = false;

function readRetry(): RetryState | null {
  try { return JSON.parse(safeGetItem(MONDAY_RETRY_KEY) || "null"); } catch { return null; }
}

function safeGetMap(key: string): Record<string, string> {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function safeSetMap(key: string, map: Record<string, string>) {
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // Ignore storage errors (private mode / quota)
  }
}

function safeGetItem(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetItem(key: string, val: string) {
  try {
    localStorage.setItem(key, val);
  } catch {
    // Ignore storage errors
  }
}

/** Fires task reminders, invoice due-date reminders, idempotent auto-retainer orders, and Monday weekly digests. */
export function useReminders() {
  const { data, add, update, retrySync } = useStore();
  const { extras, updateRetainer } = useExtras();

  const dataRef = useRef(data); dataRef.current = data;
  const extrasRef = useRef(extras); extrasRef.current = extras;
  const addRef = useRef(add); addRef.current = add;
  const updateRef = useRef(update); updateRef.current = update;
  const updateRetainerRef = useRef(updateRetainer); updateRetainerRef.current = updateRetainer;
  const retrySyncRef = useRef(retrySync); retrySyncRef.current = retrySync;

  useEffect(() => {
    const tick = () => {
      const now = Date.now();
      const today = format(new Date(), "yyyy-MM-dd");
      let played = false;

      // 1. Task reminders
      dataRef.current.tasks.forEach((t) => {
        if (t.done || !t.reminder || t.reminded || new Date(t.reminder).getTime() > now) return;
        updateRef.current("tasks", t.id, { reminded: true });
        if (!played) { playNotificationSound(); played = true; }
        toast.warning(`Reminder: ${t.title}`, {
          duration: 15000,
          action: {
            label: "Snooze 1h",
            onClick: () => {
              const nextIso = new Date(Date.now() + 3600_000).toISOString().slice(0, 16);
              updateRef.current("tasks", t.id, { reminder: nextIso, reminded: false });
              toast.info(`Snoozed "${t.title}" for 1 hour`);
            },
          },
          cancel: {
            label: "Mark done",
            onClick: () => {
              updateRef.current("tasks", t.id, { done: true });
              toast.success(`Completed "${t.title}"`);
            },
          },
        });
        if ("Notification" in window && Notification.permission === "granted") {
          const n = new Notification("OrdinaDeck reminder", {
            body: t.title,
            tag: `task-${t.id}`,
          });
          n.onclick = () => {
            window.focus();
            if (window.location.pathname !== "/tasks") window.location.assign("/tasks");
            n.close();
          };
        }
      });

      // 2. Idempotent auto-create orders & invoices for due retainers (catches up missed periods)
      const procMap = safeGetMap(RETAINER_PROC_KEY);
      let procChanged = false;
      for (const r of extrasRef.current.retainers) {
        const { toCreate, nextDate } = collectDueRetainerOrders(r, dataRef.current.orders, procMap, today);
        if (nextDate !== r.nextDate) {
          updateRetainerRef.current(r.id, { nextDate });
        }
        if (toCreate.length > 0) {
          const mp = dataRef.current.settings.marketplaces.find((m) => m.name === r.marketplace);
          const feePct = mp?.feePct ?? 0;
          const { fee, net } = calcFee(r.amount, feePct);
          for (const item of toCreate) {
            procMap[item.procKey] = "1";
            procChanged = true;
            const periodLabel = format(parseISO(item.dueDate), "MMM yyyy");
            addRef.current("orders", {
              title: `${r.source} (${periodLabel})`,
              client: r.source,
              marketplace: r.marketplace || "Direct",
              description: `Auto-generated ${r.cycle} retainer invoice`,
              gross: r.amount,
              currency: r.currency,
              feePct,
              fee,
              net,
              // Back-filled periods are dated to their own period so monthly insights stay accurate.
              orderDate: item.dueDate,
              dueDate: item.dueDate,
              delivery: "active",
              payment: "unpaid",
              notes: `Retainer ID: ${r.id}`,
            });
          }
          toast.success(
            toCreate.length === 1
              ? `Auto-created retainer order & invoice for ${r.source} (${money(r.amount, r.currency)})`
              : `Auto-created ${toCreate.length} retainer orders for ${r.source}`,
          );
        }
      }
      if (procChanged) {
        // Keep only the most recent 100 processed keys
        const entries = Object.entries(procMap).slice(-100);
        safeSetMap(RETAINER_PROC_KEY, Object.fromEntries(entries));
      }

      // 3. Invoice due-date & overdue automatic reminders (pruned daily + grouped when > 3)
      const rawDaily = safeGetMap(INVOICE_REM_KEY);
      const dailyMap: Record<string, string> = {};
      for (const [k, v] of Object.entries(rawDaily)) {
        if (v === today) dailyMap[k] = v;
      }

      const dueItems: { order: Order; remaining: number; overdue: boolean }[] = [];
      for (const o of dataRef.current.orders) {
        if (o.payment === "paid" || o.delivery === "cancelled" || !o.dueDate) continue;
        const dueToday = o.dueDate === today;
        const overdue = isInvoiceOverdue(o);
        if (!dueToday && !overdue) continue;
        if (dailyMap[o.id] === today) continue;

        dailyMap[o.id] = today;
        const paid = extrasRef.current.orderPayments
          .filter((p) => p.orderId === o.id)
          .reduce((s, p) => s + p.amount, 0);
        dueItems.push({ order: o, remaining: Math.max(0, o.net - paid), overdue });
      }

      if (dueItems.length > 0) {
        safeSetMap(INVOICE_REM_KEY, dailyMap);
        if (!played) { playNotificationSound(); played = true; }

        if (dueItems.length > 3) {
          const overdueCnt = dueItems.filter((d) => d.overdue).length;
          const dueTodayCnt = dueItems.length - overdueCnt;
          const msg = `${dueItems.length} invoices need attention (${overdueCnt} overdue, ${dueTodayCnt} due today)`;
          toast.warning(msg, { duration: 14000 });
          if ("Notification" in window && Notification.permission === "granted") {
            new Notification("OrdinaDeck Invoice Reminders", { body: msg });
          }
        } else {
          for (const { order: o, remaining, overdue } of dueItems) {
            const cp = o.client ? extrasRef.current.clientProfiles[o.client.trim().toLowerCase()] : undefined;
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
        }
      } else if (Object.keys(rawDaily).length !== Object.keys(dailyMap).length) {
        // Persist pruned map even when no new reminders fired
        safeSetMap(INVOICE_REM_KEY, dailyMap);
      }

      // 3b. Order delivery due-date & overdue reminders (includes paid orders that are not completed yet)
      const rawDeliv = safeGetMap(DELIVERY_REM_KEY);
      const delivMap: Record<string, string> = {};
      for (const [k, v] of Object.entries(rawDeliv)) {
        if (v === today) delivMap[k] = v;
      }

      const invoiceNotifiedIds = new Set(dueItems.map((d) => d.order.id));
      const delivItems: { order: Order; overdue: boolean }[] = [];
      for (const o of dataRef.current.orders) {
        if (o.delivery === "completed" || o.delivery === "cancelled" || !o.dueDate) continue;
        const dueToday = o.dueDate === today;
        const overdue = isDeliveryOverdue(o);
        if (!dueToday && !overdue) continue;
        if (delivMap[o.id] === today) continue;
        delivMap[o.id] = today;
        if (invoiceNotifiedIds.has(o.id)) continue;
        delivItems.push({ order: o, overdue });
      }

      if (delivItems.length > 0) {
        safeSetMap(DELIVERY_REM_KEY, delivMap);
        if (!played) { playNotificationSound(); played = true; }
        if (delivItems.length > 3) {
          const overdueCnt = delivItems.filter((d) => d.overdue).length;
          const dueTodayCnt = delivItems.length - overdueCnt;
          const msg = `${delivItems.length} orders need delivery attention (${overdueCnt} overdue, ${dueTodayCnt} due today)`;
          toast.warning(msg, { duration: 14000 });
          if ("Notification" in window && Notification.permission === "granted") {
            new Notification("OrdinaDeck Order Deadlines", { body: msg });
          }
        } else {
          for (const { order: o, overdue } of delivItems) {
            toast.warning(
              overdue
                ? `Order delivery overdue: ${o.title}${o.client ? ` (${o.client})` : ""}`
                : `Order due today: ${o.title}${o.client ? ` (${o.client})` : ""}`,
              { duration: 14000 },
            );
            if ("Notification" in window && Notification.permission === "granted") {
              new Notification(overdue ? "Order delivery overdue" : "Order due today", {
                body: `${o.title}${o.client ? ` — ${o.client}` : ""}`,
              });
            }
          }
        }
      } else if (Object.keys(rawDeliv).length !== Object.keys(delivMap).length) {
        safeSetMap(DELIVERY_REM_KEY, delivMap);
      }

      // 4. Monday Weekly AI Summary (only when a configured channel is enabled)
      if (new Date().getDay() === 1) {
        const lastMonday = safeGetItem(MONDAY_DIGEST_KEY);
        const hasWa = extrasRef.current.whatsappWeeklyDigest && !!extrasRef.current.whatsappPhone.trim();
        const hasTg = extrasRef.current.telegramEnabled && !!extrasRef.current.telegramChatId.trim();
        const hasEmail =
          extrasRef.current.emailNotificationsEnabled &&
          extrasRef.current.emailWeeklyDigest &&
          !!extrasRef.current.notificationEmail.trim();

        if ((hasWa || hasTg || hasEmail) && lastMonday !== today && !mondayInFlight) {
          const emailViaCloud = hasEmail && cloudEnabled;
          const retry = readRetry();
          const decision = emailViaCloud ? retryDecision(retry, today, Date.now()) : "send";
          if (decision === "giveup") {
            safeSetItem(MONDAY_DIGEST_KEY, today);
          } else if (decision === "send") {
            const d = buildWeeklyDigest(dataRef.current, extrasRef.current);
            const firstAttempt = !retry || retry.day !== today || retry.attempts === 0;
            if (emailViaCloud) {
              mondayInFlight = true;
              void sendEmail({
                to: extrasRef.current.notificationEmail.trim(),
                subject: `OrdinaDeck Weekly Summary (${d.from} to ${d.to})`,
                body: d.summaryText,
              })
                .then(() => safeSetItem(MONDAY_DIGEST_KEY, today))
                .catch((err) => {
                  // Retry a limited number of times, 30 minutes apart (see digestRetry.ts).
                  safeSetItem(MONDAY_RETRY_KEY, JSON.stringify(afterFailure(readRetry(), today, Date.now())));
                  console.warn("Monday weekly email digest failed:", err);
                })
                .finally(() => { mondayInFlight = false; });
            } else {
              safeSetItem(MONDAY_DIGEST_KEY, today);
            }

            if (firstAttempt) {
              toast.info(
                `Monday Weekly Summary ready: ${money(d.profit, d.currency)} net profit · ${d.pendingOrdersCount} pending orders`,
                {
                  duration: 15000,
                  ...(hasWa
                    ? {
                        action: {
                          label: "Send WhatsApp",
                          onClick: () => openWhatsApp(extrasRef.current.whatsappPhone, digestWhatsAppMessage(d)),
                        },
                      }
                    : {}),
                },
              );
            }
          }
        }
      }

    };

    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, []);

  // Instant notification & order hydration when a client accepts a quote via the portal
  useEffect(() => {
    const seenQuotes = safeGetMap(QUOTE_ACC_KEY);
    let quotesSeenChanged = false;
    let shouldHydrateOrders = false;
    let played = false;
    for (const q of extras.quotes) {
      if (!q.acceptedAt || seenQuotes[q.id] === q.acceptedAt) continue;
      seenQuotes[q.id] = q.acceptedAt;
      quotesSeenChanged = true;
      shouldHydrateOrders = true;
      if (!played) { playNotificationSound(); played = true; }
      toast.success(
        `Quote accepted! "${q.title}"${q.client ? ` (${q.client})` : ""} is now an active order.`,
        { duration: 15000 },
      );
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("Quote Accepted — New Active Order", {
          body: `${q.title}${q.client ? ` (${q.client})` : ""} — ${money(q.gross, q.currency)}`,
        });
      }
    }
    if (quotesSeenChanged) {
      safeSetMap(QUOTE_ACC_KEY, Object.fromEntries(Object.entries(seenQuotes).slice(-100)));
    }
    if (shouldHydrateOrders) {
      void retrySyncRef.current();
    }
  }, [extras.quotes]);
}
