import { addDays, format, parseISO, startOfWeek, endOfWeek, isWithinInterval } from "date-fns";
import type { Data, Order } from "@/store/types";
import type { WorkspaceExtras } from "./workspaceExtras";
import { convertAmount } from "./currency";
import { money } from "./utils";

/* -------------------------------------------------------------------------- */
/* 6. Email / Message → Order / Task / Lead Parser                            */
/* -------------------------------------------------------------------------- */

export interface ParsedMessageDraft {
  intent: "order" | "task" | "lead";
  title: string;
  client: string;
  amount: number;
  currency: string;
  marketplace: string;
  dueDate?: string;
  priority: "low" | "medium" | "high";
  notes: string;
  confidence: "high" | "medium" | "low";
}

const CUR_PATTERNS: [RegExp, string][] = [
  [/\bUSD\b|\$/i, "USD"],
  [/\bPKR\b|\bRs\.?\s*/i, "PKR"],
  [/\bEUR\b|€/i, "EUR"],
  [/\bGBP\b|£/i, "GBP"],
  [/\bAED\b/i, "AED"],
  [/\bCAD\b/i, "CAD"],
  [/\bAUD\b/i, "AUD"],
];

/** Value of a "Label: value" line, as written in an order text file. */
function labelled(text: string, labels: string): string {
  const m = text.match(new RegExp(`^[ \\t]*(?:[-*•][ \\t]*)?(?:${labels})[ \\t]*[:=\\-–][ \\t]*(.+)$`, "im"));
  return m ? m[1].trim() : "";
}

/** Reads written-out dates such as "20 Jan 2027". Numeric forms like 01/02/2027 are ambiguous and skipped. */
function writtenDate(value: string): string | undefined {
  if (!/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(value) || !/\b20\d{2}\b/.test(value)) return;
  const d = new Date(value.replace(/(\d)(st|nd|rd|th)\b/gi, "$1"));
  return Number.isNaN(d.getTime()) ? undefined : format(d, "yyyy-MM-dd");
}

export function parseMessageToDraft(
  rawText: string,
  settings: Data["settings"],
): ParsedMessageDraft {
  const text = rawText.trim();
  const lower = text.toLowerCase();

  // Detect intent
  let intent: ParsedMessageDraft["intent"] = "order";
  const hasPrice = /(\$|€|£|\bUSD\b|\bPKR\b|\bRs\.?|\bEUR\b|\bGBP\b|\bAED\b)\s*\d|\d[\d,]*\s*(usd|pkr|eur|gbp|aed|dollars?|bucks?)/i.test(text);
  const taskKeywords = /\b(remind|reminder|todo|to-do|fix|update|send|review|call|meeting|submit|check|follow up|follow-up)\b/i;
  const leadKeywords = /\b(quote|pricing|how much|estimate|budget|interested|inquiry|can you do|are you available)\b/i;

  if (!hasPrice && leadKeywords.test(text)) intent = "lead";
  else if (!hasPrice && taskKeywords.test(text)) intent = "task";

  // Extract amount & currency
  let currency = settings.currency || "USD";
  for (const [re, code] of CUR_PATTERNS) {
    if (re.test(text)) {
      currency = code;
      break;
    }
  }
  let amount = 0;
  const amtMatch =
    text.match(/(?:\$|€|£|Rs\.?|USD|PKR|EUR|GBP|AED)\s*([\d,]+(?:\.\d{1,2})?)(\s*k)?/i) ||
    text.match(/([\d,]+(?:\.\d{1,2})?)(\s*k)?\s*(?:USD|PKR|EUR|GBP|AED|dollars?)/i);
  if (amtMatch) {
    amount = Number(amtMatch[1].replace(/,/g, "")) || 0;
    if (amtMatch[2]) amount *= 1000;
  }

  // Labelled budget/amount line wins, with or without a currency symbol
  const budget = labelled(text, "total amount|total budget|total price|budget|amount|price|total|payments? amount|payments?");
  const budgetMatch = budget.match(/^(?:(?:rs\.?|usd|pkr|eur|gbp|aed|cad|aud|\$|€|£)\s*)?(\d[\d,]*(?:\.\d{1,2})?)(\s*k\b)?/i);
  if (budgetMatch) {
    amount = (Number(budgetMatch[1].replace(/,/g, "")) || 0) * (budgetMatch[2] ? 1000 : 1);
    intent = "order";
    const named = CUR_PATTERNS.find(([re]) => re.test(`${budget} ${labelled(text, "currency")}`));
    if (named) currency = named[1];
  }

  // Extract client name
  let client = "";
  const fromMatch =
    text.match(/(?:^|\n)\s*From:\s*([^<\n\r(]+)/i) ||
    text.match(/(?:client|sender|by)\s*[:\-]\s*([^\n\r,]+)/i) ||
    text.match(/(?:regards|thanks|cheers|best)[,\s]*\n\s*([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)/);
  const namedClient = labelled(text, "client name|client|customer name|customer");
  if (namedClient || fromMatch) {
    client = (namedClient || fromMatch![1]).trim().replace(/["']/g, "").slice(0, 60);
  }

  // Extract title (prefer Subject line, else first meaningful line)
  let title = "";
  const subjMatch = text.match(/(?:^|\n)\s*Subject:\s*([^\n\r]+)/i);
  const namedTitle = labelled(text, "order title|project title|project name|title|project|order details|order|subject");
  if (namedTitle) {
    title = namedTitle.replace(/^(re|fwd|fw):\s*/i, "").slice(0, 72);
  } else if (subjMatch) {
    title = subjMatch[1].replace(/^(re|fwd|fw):\s*/i, "").trim();
  } else {
    const firstLine = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 3 && !/^from:/i.test(l) && !/^to:/i.test(l) && !/^date:/i.test(l));
    title = (firstLine || "Client Request").slice(0, 72);
  }

  // Extract marketplace
  let marketplace = settings.marketplaces[0]?.name ?? "Direct";
  for (const mp of settings.marketplaces) {
    if (lower.includes(mp.name.toLowerCase())) {
      marketplace = mp.name;
      break;
    }
  }
  if (lower.includes("upwork")) marketplace = "Upwork";
  else if (lower.includes("fiverr")) marketplace = "Fiverr";
  else if (lower.includes("whatsapp")) marketplace = "Direct";

  // Extract due date
  let dueDate: string | undefined;
  const now = new Date();
  const isoMatch = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  const inDaysMatch = lower.match(/\bin\s+(\d{1,2})\s+days?\b/);
  const deadline = labelled(text, "due date|due|deadline|delivery date|deliver by");
  const namedDue = deadline.match(/\b20\d{2}-\d{2}-\d{2}\b/)?.[0] ?? writtenDate(deadline);
  if (namedDue) {
    dueDate = namedDue;
  } else if (isoMatch) {
    dueDate = isoMatch[1];
  } else if (/\btomorrow\b/.test(lower)) {
    dueDate = format(addDays(now, 1), "yyyy-MM-dd");
  } else if (/\btoday\b|\basap\b|\burgent\b/.test(lower)) {
    dueDate = format(now, "yyyy-MM-dd");
  } else if (/\bnext week\b/.test(lower)) {
    dueDate = format(addDays(now, 7), "yyyy-MM-dd");
  } else if (inDaysMatch) {
    dueDate = format(addDays(now, Number(inDaysMatch[1]) || 1), "yyyy-MM-dd");
  }

  // Priority
  const namedPriority = labelled(text, "priority").toLowerCase().match(/^(low|medium|high)\b/)?.[1];
  const priority: ParsedMessageDraft["priority"] = namedPriority
    ? (namedPriority as ParsedMessageDraft["priority"])
    : /\b(urgent|asap|immediately|today|rush|overdue)\b/i.test(text)
      ? "high"
      : /\b(whenever|no rush|low priority|sometime)\b/i.test(text)
        ? "low"
        : "medium";

  const confidence: ParsedMessageDraft["confidence"] =
    title && (amount > 0 || dueDate || client)
      ? amount > 0 && client
        ? "high"
        : "medium"
      : "low";

  return {
    intent,
    title,
    client,
    amount,
    currency,
    marketplace,
    dueDate,
    priority,
    notes: text.slice(0, 1200),
    confidence,
  };
}

/* -------------------------------------------------------------------------- */
/* 7. Weekly Business Coach (Actionable Advice)                               */
/* -------------------------------------------------------------------------- */

export interface CoachTip {
  id: string;
  severity: "risk" | "warn" | "opportunity" | "win";
  title: string;
  badge: string;
  detail: string;
  actionLabel: string;
  actionTo: string;
}

export function generateCoachTips(data: Data, extras: WorkspaceExtras): CoachTip[] {
  const base = data.settings.currency;
  const val = (amt: number, cur: string) =>
    extras.useConversion ? convertAmount(amt, cur, base, extras.exchangeRates) : cur === base ? amt : 0;

  const tips: CoachTip[] = [];
  const liveOrders = data.orders.filter((o) => o.delivery !== "cancelled");

  // 1. Client concentration risk
  const byClient = new Map<string, number>();
  let totalOrderNet = 0;
  for (const o of liveOrders) {
    const net = val(o.net, o.currency);
    totalOrderNet += net;
    const key = o.client?.trim() || "Unknown client";
    byClient.set(key, (byClient.get(key) ?? 0) + net);
  }
  if (totalOrderNet > 0 && byClient.size >= 1) {
    const sorted = [...byClient.entries()].sort((a, b) => b[1] - a[1]);
    const [topClient, topVal] = sorted[0];
    const share = Math.round((topVal / totalOrderNet) * 100);
    if (share >= 40 && topClient !== "Unknown client") {
      tips.push({
        id: "client-concentration",
        severity: "risk",
        title: `High reliance on ${topClient}`,
        badge: `${share}% of revenue`,
        detail: `${topClient} generates ${share}% (${money(topVal, base)}) of your order net income. If they pause work, your cashflow drops sharply — try onboarding 1–2 new leads this week to diversify.`,
        actionLabel: "Open Leads",
        actionTo: "/leads",
      });
    }
  }

  // 2. Marketplace fee drag
  const byMp = new Map<string, { gross: number; fee: number; orders: number }>();
  for (const o of liveOrders) {
    const cur = byMp.get(o.marketplace) ?? { gross: 0, fee: 0, orders: 0 };
    cur.gross += val(o.gross, o.currency);
    cur.fee += val(o.fee, o.currency);
    cur.orders += 1;
    byMp.set(o.marketplace, cur);
  }
  const mpFeeSorted = [...byMp.entries()]
    .map(([name, s]) => ({ name, ...s, pct: s.gross > 0 ? (s.fee / s.gross) * 100 : 0 }))
    .filter((m) => m.fee > 0)
    .sort((a, b) => b.pct - a.pct);

  if (mpFeeSorted.length > 0 && mpFeeSorted[0].pct >= 10) {
    const m = mpFeeSorted[0];
    tips.push({
      id: "marketplace-fee",
      severity: "warn",
      title: `${m.name} fees are eating your margin`,
      badge: `${m.pct.toFixed(1)}% avg fee`,
      detail: `You paid ${money(m.fee, base)} in commission across ${m.orders} ${m.name} order(s). Moving eligible repeat clients to direct invoicing or raising prices by ${Math.ceil(m.pct)}% recovers that margin.`,
      actionLabel: "Open Pricing Assistant",
      actionTo: "/smart-tools?tab=pricing",
    });
  }

  // 3. Scope creep / extra revisions
  const overScopeOrders = liveOrders.filter((o) => {
    const revs = extras.orderRevisions.filter((r) => r.orderId === o.id).length;
    const incl = extras.orderScopes[o.id]?.includedRevisions ?? 2;
    return revs > incl;
  });
  if (overScopeOrders.length > 0) {
    tips.push({
      id: "scope-creep",
      severity: "warn",
      title: `${overScopeOrders.length} order(s) crossed revision limits`,
      badge: "Scope creep",
      detail: `Orders like "${overScopeOrders[0].title}" went past included revisions. Send an extra-charge quote from the order drawer so extra hours don't go unpaid.`,
      actionLabel: "Review Orders",
      actionTo: "/orders",
    });
  }

  // 4. Subcontractor margin check
  const subTotal = extras.subcontractorPayouts.reduce((s, sp) => s + val(sp.amount, sp.currency), 0);
  if (subTotal > 0 && totalOrderNet > 0) {
    const subShare = Math.round((subTotal / totalOrderNet) * 100);
    tips.push({
      id: "subcontractor-margin",
      severity: subShare >= 35 ? "warn" : "win",
      title: subShare >= 35 ? "Subcontractor payouts are high" : "Healthy outsourcing margin",
      badge: `${subShare}% of net`,
      detail: `You've allocated ${money(subTotal, base)} (${subShare}% of order net) to subcontractors, keeping ${money(Math.max(0, totalOrderNet - subTotal), base)} as true profit.`,
      actionLabel: "View Orders",
      actionTo: "/orders",
    });
  }

  // 5. Pending unpaid / overdue follow-up
  const unpaid = liveOrders.filter((o) => o.payment !== "paid");
  const unpaidTotal = unpaid.reduce((s, o) => s + val(o.net, o.currency), 0);
  if (unpaid.length > 0 && unpaidTotal > 0) {
    tips.push({
      id: "unpaid-cashflow",
      severity: "opportunity",
      title: `Collect ${money(unpaidTotal, base)} in pending payments`,
      badge: `${unpaid.length} unpaid`,
      detail: `You have ${unpaid.length} order(s) not yet marked paid. Sending a friendly WhatsApp or email reminder today speeds up cashflow.`,
      actionLabel: "Check Orders",
      actionTo: "/orders",
    });
  }

  // 6. Capacity check hint
  const cap = computeWeeklyCapacity(data, extras);
  if (cap.utilizationPct > 100) {
    tips.push({
      id: "overbooked",
      severity: "risk",
      title: "You are overbooked this week",
      badge: `${cap.utilizationPct}% booked`,
      detail: `Active orders need ~${cap.remainingBookedHours.toFixed(1)} hrs, but you have ${cap.availableThisWeek.toFixed(1)} hrs left. Pause new quotes or delegate a task to a subcontractor.`,
      actionLabel: "Open Capacity Planner",
      actionTo: "/smart-tools?tab=capacity",
    });
  }

  // Friendly fallback if workspace is still new
  if (tips.length === 0) {
    tips.push({
      id: "getting-started",
      severity: "opportunity",
      title: "Log more orders to unlock sharper coaching",
      badge: "Starter tip",
      detail: "Add 2–3 orders with clients, marketplaces, and time logs so OrdinaDeck can spot fee leaks, client concentration risks, and pricing opportunities automatically.",
      actionLabel: "Add an Order",
      actionTo: "/orders",
    });
  }

  return tips.slice(0, 4);
}

/* -------------------------------------------------------------------------- */
/* 8. Pricing Assistant                                                       */
/* -------------------------------------------------------------------------- */

export type Complexity = "simple" | "standard" | "complex";

export interface PricingSuggestion {
  budget: number;
  recommended: number;
  premium: number;
  targetNet: number;
  feePct: number;
  effectiveHourlyRate: number;
  similarOrders: Order[];
  reasoning: string;
}

export function suggestProjectPrice(
  params: {
    title: string;
    estimatedHours: number;
    hourlyRate: number;
    complexity: Complexity;
    marketplaceFeePct: number;
    rush: boolean;
  },
  data: Data,
  extras: WorkspaceExtras,
): PricingSuggestion {
  const base = data.settings.currency;
  const val = (amt: number, cur: string) =>
    extras.useConversion ? convertAmount(amt, cur, base, extras.exchangeRates) : cur === base ? amt : 0;

  // Find similar historical orders by shared keywords
  const tokens = params.title
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);

  const similarOrders = data.orders
    .filter((o) => o.delivery !== "cancelled")
    .filter((o) => {
      if (tokens.length === 0) return false;
      const hay = `${o.title} ${o.description}`.toLowerCase();
      return tokens.some((t) => hay.includes(t));
    })
    .slice(0, 4);

  const histAvg =
    similarOrders.length > 0
      ? similarOrders.reduce((s, o) => s + val(o.gross, o.currency), 0) / similarOrders.length
      : 0;

  const mult = params.complexity === "simple" ? 0.9 : params.complexity === "complex" ? 1.35 : 1.0;
  const rushMult = params.rush ? 1.25 : 1.0;

  const rawTimePrice = Math.max(1, params.estimatedHours) * Math.max(1, params.hourlyRate) * mult * rushMult;
  const targetNet = histAvg > 0 ? rawTimePrice * 0.65 + histAvg * 0.35 : rawTimePrice;

  const feeRatio = Math.min(0.5, Math.max(0, params.marketplaceFeePct / 100));
  const grossUp = (net: number) => Math.round((net / (1 - feeRatio)) / 5) * 5 || Math.round(net / (1 - feeRatio));

  const recommended = grossUp(targetNet);
  const budget = grossUp(targetNet * 0.8);
  const premium = grossUp(targetNet * 1.3);

  const reasoning =
    similarOrders.length > 0
      ? `Blends ${params.estimatedHours} hrs × ${money(params.hourlyRate, base)}/hr (${params.complexity}${params.rush ? ", rush +25%" : ""}) with ${similarOrders.length} similar past order(s) averaging ${money(histAvg, base)}, grossed up for a ${params.marketplaceFeePct}% marketplace fee.`
      : `Based on ${params.estimatedHours} hrs × ${money(params.hourlyRate, base)}/hr (${params.complexity}${params.rush ? ", rush +25%" : ""}), grossed up so you keep ${money(targetNet, base)} after the ${params.marketplaceFeePct}% marketplace fee.`;

  return {
    budget,
    recommended,
    premium,
    targetNet,
    feePct: params.marketplaceFeePct,
    effectiveHourlyRate: params.estimatedHours > 0 ? targetNet / params.estimatedHours : params.hourlyRate,
    similarOrders,
    reasoning,
  };
}

/* -------------------------------------------------------------------------- */
/* 9. Capacity Planner                                                        */
/* -------------------------------------------------------------------------- */

export interface CapacitySummary {
  weeklyAvailable: number;
  loggedThisWeek: number;
  remainingBookedHours: number;
  availableThisWeek: number;
  freeHours: number;
  utilizationPct: number;
  activeItems: {
    order: Order;
    estimatedHours: number;
    loggedHours: number;
    remainingHours: number;
    dueSoon: boolean;
  }[];
}

export function computeWeeklyCapacity(data: Data, extras: WorkspaceExtras): CapacitySummary {
  const weeklyAvailable = Math.max(1, extras.weeklyCapacityHours || 40);
  const now = new Date();
  const wkStart = startOfWeek(now, { weekStartsOn: 1 });
  const wkEnd = endOfWeek(now, { weekStartsOn: 1 });
  const weekAhead = addDays(now, 7);

  const loggedThisWeek =
    extras.timeLogs
      .filter((l) => {
        try {
          return isWithinInterval(parseISO(l.createdAt), { start: wkStart, end: wkEnd });
        } catch {
          return false;
        }
      })
      .reduce((s, l) => s + l.seconds, 0) / 3600;

  const activeOrders = data.orders.filter((o) => o.delivery === "active" || o.delivery === "pending");
  const activeItems = activeOrders.map((o) => {
    const est = extras.orderEstimatedHours?.[o.id] ?? 6;
    const logged =
      extras.timeLogs
        .filter((l) => l.entityType === "order" && l.entityId === o.id)
        .reduce((s, l) => s + l.seconds, 0) / 3600;
    const rem = Math.max(0, est - logged);
    let dueSoon = false;
    if (o.dueDate) {
      try {
        dueSoon = parseISO(o.dueDate) <= weekAhead;
      } catch {
        dueSoon = false;
      }
    }
    return { order: o, estimatedHours: est, loggedHours: logged, remainingHours: rem, dueSoon };
  });

  const remainingBookedHours = activeItems.reduce((s, it) => s + it.remainingHours, 0);
  const totalCommitted = loggedThisWeek + remainingBookedHours;
  const availableThisWeek = Math.max(0, weeklyAvailable - loggedThisWeek);
  const freeHours = weeklyAvailable - totalCommitted;
  const utilizationPct = Math.round((totalCommitted / weeklyAvailable) * 100);

  return {
    weeklyAvailable,
    loggedThisWeek,
    remainingBookedHours,
    availableThisWeek,
    freeHours,
    utilizationPct,
    activeItems,
  };
}
