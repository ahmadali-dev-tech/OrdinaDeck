import { scanFileBeforeUpload } from "@/lib/fileSecurity";
import { toast } from "sonner";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Cycle } from "@/store/types";
import { uid } from "./utils";
import { defaultRatesForBase } from "./currency";
import { cloudEnabled, supabase } from "./supabase";
import { useAuth } from "@/auth/AuthProvider";

export interface ClientProfile {
  name?: string;
  email?: string;
  company?: string;
  phone?: string;
  notes?: string;
}

export interface TimeLog {
  id: string;
  entityType: "order" | "task";
  entityId: string;
  label: string;
  seconds: number;
  createdAt: string;
}

export interface ActiveTimer {
  entityType: "order" | "task";
  entityId: string;
  label: string;
  startedAt: number;
}

export interface Retainer {
  id: string;
  source: string;
  amount: number;
  currency: string;
  cycle: Cycle;
  nextDate: string;
  category: string;
  marketplace: string;
  status: "active" | "paused";
  autoCreateOrder?: boolean;
}

export interface OrderPayment {
  id: string;
  orderId: string;
  label: string;
  amount: number;
  paidDate: string;
  createdAt: string;
}

export type QuoteStatus = "draft" | "sent" | "accepted" | "declined" | "converted";

export interface Quote {
  id: string;
  title: string;
  client: string;
  marketplace: string;
  scope: string;
  gross: number;
  currency: string;
  feePct: number;
  validUntil?: string;
  status: QuoteStatus;
  notes: string;
  orderId?: string;
  shareToken?: string;
  acceptedAt?: string;
  createdAt: string;
}

export interface AttachmentItem {
  id: string;
  entityType: "order" | "expense" | "note";
  entityId: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  storagePath: string;
  localDataUrl?: string;
  createdAt: string;
}

export type LeadStage = "inquiry" | "quote_sent" | "won" | "lost";

export interface Lead {
  id: string;
  title: string;
  client: string;
  email?: string;
  phone?: string;
  source: string;
  estimatedValue: number;
  currency: string;
  stage: LeadStage;
  notes: string;
  quoteId?: string;
  createdAt: string;
  updatedAt: string;
}

export type ContractStatus = "draft" | "sent" | "signed";

export interface Contract {
  id: string;
  title: string;
  client: string;
  templateName: string;
  orderId?: string;
  quoteId?: string;
  scope: string;
  paymentTerms: string;
  includedRevisions: number;
  totalAmount: number;
  currency: string;
  body: string;
  status: ContractStatus;
  shareToken?: string;
  signedByName?: string;
  signedByEmail?: string;
  signedSignatureData?: string;
  signedAt?: string;
  createdAt: string;
}

export interface OrderRevision {
  id: string;
  orderId: string;
  summary: string;
  requestedBy: string;
  status: "open" | "done";
  isExtra: boolean;
  resolution?: "complimentary" | "courtesy_sent" | "quoted";
  quoteId?: string;
  createdAt: string;
}

export interface OrderScope {
  includedRevisions: number;
  extraRevisionFee: number;
}

export interface Testimonial {
  id: string;
  orderId?: string;
  client: string;
  clientEmail?: string;
  company?: string;
  projectTitle: string;
  rating: number;
  quote: string;
  sourcePlatform?: string;
  sourceUrl?: string;
  approved: boolean;
  createdAt: string;
}

export interface PortfolioSettings {
  headline: string;
  bio: string;
  publicEnabled: boolean;
}

export interface SubcontractorPayout {
  id: string;
  orderId: string;
  subcontractorName: string;
  role?: string;
  amount: number;
  currency: string;
  status: "pending" | "paid";
  paidDate?: string;
  notes: string;
  createdAt: string;
}

export type TeamRole = "owner" | "partner" | "assistant" | "viewer";
export type TeamMemberStatus = "invited" | "active" | "disabled";

export type TeamScopeType = "workspace" | "order" | "task";

export interface TeamMember {
  id: string;
  ownerId?: string;
  email: string;
  name: string;
  role: TeamRole;
  status: TeamMemberStatus;
  scopeType?: TeamScopeType;
  scopeId?: string;
  scopeLabel?: string;
  inviteToken: string;
  invitedAt: string;
  createdAt: string;
}

export type BookingStatus = "pending" | "confirmed" | "completed" | "cancelled";

export interface BookingSettings {
  enabled: boolean;
  headline: string;
  bio: string;
  durationMin: 15 | 30 | 45 | 60;
  startHour: number;
  endHour: number;
  workingDays: number[]; // 0=Sun..6=Sat
  timezone: string;
  meetingLocation: string;
}

export interface Booking {
  id: string;
  bookingType: string;
  clientName: string;
  clientEmail: string;
  company?: string;
  notes: string;
  slotDate: string; // YYYY-MM-DD
  slotTime: string; // HH:MM
  durationMin: number;
  status: BookingStatus;
  createdAt: string;
}

export interface WorkspaceExtras {
  taxRatePct: number;
  useConversion: boolean;
  exchangeRates: Record<string, number>;
  withdrawalFeePct: number;
  withdrawalFixedFee: number;
  fxSpreadPct: number;
  monthlyRevenueGoal: number;
  monthlyHoursGoal: number;
  whatsappPhone: string;
  telegramChatId: string;
  telegramEnabled: boolean;
  whatsappTaskReminders: boolean;
  whatsappRenewalAlerts: boolean;
  whatsappWeeklyDigest: boolean;
  emailNotificationsEnabled: boolean;
  notificationEmail: string;
  emailTaskReminders: boolean;
  emailRenewalAlerts: boolean;
  emailWeeklyDigest: boolean;
  avatarUrl: string;
  clientProfiles: Record<string, ClientProfile>;
  timeLogs: TimeLog[];
  activeTimer: ActiveTimer | null;
  retainers: Retainer[];
  orderPayments: OrderPayment[];
  quotes: Quote[];
  attachments: AttachmentItem[];
  leads: Lead[];
  contracts: Contract[];
  orderRevisions: OrderRevision[];
  orderScopes: Record<string, OrderScope>;
  testimonials: Testimonial[];
  portfolioSettings: PortfolioSettings;
  subcontractorPayouts: SubcontractorPayout[];
  weeklyCapacityHours: number;
  orderEstimatedHours: Record<string, number>;
  teamMembers: TeamMember[];
  bookingSettings: BookingSettings;
  bookings: Booking[];
}

const AUTO_RET_KEY = "ordinadeck:auto-retainers:v1";
function getAutoRetainerMap(): Record<string, boolean> {
  try { return JSON.parse(localStorage.getItem(AUTO_RET_KEY) || "{}"); } catch { return {}; }
}
function setAutoRetainerFlag(id: string, val: boolean) {
  try {
    const map = getAutoRetainerMap();
    if (val) map[id] = true; else delete map[id];
    localStorage.setItem(AUTO_RET_KEY, JSON.stringify(map));
  } catch {}
}

const storageKey = (userId: string | null) =>
  userId ? `ordinadeck:extras:v1:${userId}` : "ordinadeck:extras:v1";

const DEFAULT_EXTRAS: WorkspaceExtras = {
  taxRatePct: 0,
  useConversion: true,
  exchangeRates: defaultRatesForBase("USD"),
  withdrawalFeePct: 0,
  withdrawalFixedFee: 0,
  fxSpreadPct: 0,
  monthlyRevenueGoal: 0,
  monthlyHoursGoal: 0,
  whatsappPhone: "",
  telegramChatId: "",
  telegramEnabled: true,
  whatsappTaskReminders: true,
  whatsappRenewalAlerts: true,
  whatsappWeeklyDigest: false,
  emailNotificationsEnabled: false,
  notificationEmail: "",
  emailTaskReminders: true,
  emailRenewalAlerts: true,
  emailWeeklyDigest: false,
  avatarUrl: "",
  clientProfiles: {},
  timeLogs: [],
  activeTimer: null,
  retainers: [],
  orderPayments: [],
  quotes: [],
  attachments: [],
  leads: [],
  contracts: [],
  orderRevisions: [],
  orderScopes: {},
  testimonials: [],
  portfolioSettings: {
    headline: "Client Reviews & Selected Work",
    bio: "Verified feedback from clients we have worked with.",
    publicEnabled: true,
  },
  subcontractorPayouts: [],
  weeklyCapacityHours: 40,
  orderEstimatedHours: {},
  teamMembers: [],
  bookingSettings: {
    enabled: true,
    headline: "Book a Discovery Call",
    bio: "Pick a time slot that works for you to discuss your project scope and timeline.",
    durationMin: 30,
    startHour: 10,
    endHour: 18,
    workingDays: [1, 2, 3, 4, 5],
    timezone: "UTC",
    meetingLocation: "Google Meet / Zoom link will be sent after confirmation",
  },
  bookings: [],
};

function loadExtras(userId: string | null): WorkspaceExtras {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey(userId)) || "{}");
    return {
      ...DEFAULT_EXTRAS,
      ...raw,
      exchangeRates: { ...DEFAULT_EXTRAS.exchangeRates, ...(raw.exchangeRates || {}) },
      clientProfiles: raw.clientProfiles || {},
      timeLogs: Array.isArray(raw.timeLogs) ? raw.timeLogs : [],
      retainers: Array.isArray(raw.retainers) ? raw.retainers : [],
      orderPayments: Array.isArray(raw.orderPayments) ? raw.orderPayments : [],
      quotes: Array.isArray(raw.quotes) ? raw.quotes : [],
      attachments: Array.isArray(raw.attachments) ? raw.attachments : [],
      leads: Array.isArray(raw.leads) ? raw.leads : [],
      contracts: Array.isArray(raw.contracts) ? raw.contracts : [],
      orderRevisions: Array.isArray(raw.orderRevisions) ? raw.orderRevisions : [],
      orderScopes: raw.orderScopes && typeof raw.orderScopes === "object" ? raw.orderScopes : {},
      testimonials: Array.isArray(raw.testimonials) ? raw.testimonials : [],
      portfolioSettings: {
        ...DEFAULT_EXTRAS.portfolioSettings,
        ...(raw.portfolioSettings || {}),
      },
      subcontractorPayouts: Array.isArray(raw.subcontractorPayouts) ? raw.subcontractorPayouts : [],
      weeklyCapacityHours: typeof raw.weeklyCapacityHours === "number" && raw.weeklyCapacityHours > 0 ? raw.weeklyCapacityHours : 40,
      orderEstimatedHours: raw.orderEstimatedHours && typeof raw.orderEstimatedHours === "object" ? raw.orderEstimatedHours : {},
      teamMembers: Array.isArray(raw.teamMembers) ? raw.teamMembers : [],
      bookingSettings: {
        ...DEFAULT_EXTRAS.bookingSettings,
        ...(raw.bookingSettings || {}),
        workingDays: Array.isArray(raw.bookingSettings?.workingDays) ? raw.bookingSettings.workingDays : DEFAULT_EXTRAS.bookingSettings.workingDays,
      },
      bookings: Array.isArray(raw.bookings) ? raw.bookings : [],
      activeTimer: raw.activeTimer || null,
    };
  } catch {
    return DEFAULT_EXTRAS;
  }
}

interface ExtrasCtx {
  extras: WorkspaceExtras;
  setTaxRate: (pct: number) => void;
  setUseConversion: (v: boolean) => void;
  setExchangeRate: (currency: string, rateToBase: number) => void;
  setBankDeductions: (patch: { withdrawalFeePct?: number; withdrawalFixedFee?: number; fxSpreadPct?: number }) => void;
  resetRates: (baseCurrency: string) => void;
  setGoals: (revenueGoal: number, hoursGoal: number) => void;
  setWhatsAppSettings: (patch: { whatsappPhone?: string; telegramChatId?: string; telegramEnabled?: boolean; whatsappTaskReminders?: boolean; whatsappRenewalAlerts?: boolean; whatsappWeeklyDigest?: boolean }) => void;
  setEmailSettings: (patch: { emailNotificationsEnabled?: boolean; notificationEmail?: string; emailTaskReminders?: boolean; emailRenewalAlerts?: boolean; emailWeeklyDigest?: boolean }) => void;
  setAvatarUrl: (url: string) => void;
  updateClientProfile: (clientKey: string, profile: ClientProfile) => void;
  removeClientProfile: (clientKey: string) => void;
  startTimer: (entityType: "order" | "task", entityId: string, label: string) => void;
  stopTimer: () => TimeLog | null;
  addTimeLog: (entityType: "order" | "task", entityId: string, label: string, seconds: number) => void;
  removeTimeLog: (id: string) => void;
  addRetainer: (r: Omit<Retainer, "id">) => void;
  updateRetainer: (id: string, patch: Partial<Retainer>) => void;
  removeRetainer: (id: string) => void;
  addOrderPayment: (p: Omit<OrderPayment, "id" | "createdAt">) => OrderPayment;
  removeOrderPayment: (id: string) => void;
  addQuote: (q: Omit<Quote, "id" | "createdAt">) => Quote;
  updateQuote: (id: string, patch: Partial<Quote>) => void;
  removeQuote: (id: string) => void;
  uploadAttachment: (entityType: "order" | "expense" | "note", entityId: string, file: File) => Promise<AttachmentItem>;
  openAttachment: (att: AttachmentItem) => Promise<string | null>;
  removeAttachment: (att: AttachmentItem) => Promise<void>;
  addLead: (l: Omit<Lead, "id" | "createdAt" | "updatedAt">) => Lead;
  updateLead: (id: string, patch: Partial<Lead>) => void;
  removeLead: (id: string) => void;
  addContract: (c: Omit<Contract, "id" | "createdAt">) => Contract;
  updateContract: (id: string, patch: Partial<Contract>) => void;
  removeContract: (id: string) => void;
  addOrderRevision: (r: Omit<OrderRevision, "id" | "createdAt">) => OrderRevision;
  updateOrderRevision: (id: string, patch: Partial<OrderRevision>) => void;
  removeOrderRevision: (id: string) => void;
  setOrderScope: (orderId: string, scope: OrderScope) => void;
  addTestimonial: (t: Omit<Testimonial, "id" | "createdAt">) => Testimonial;
  updateTestimonial: (id: string, patch: Partial<Testimonial>) => void;
  removeTestimonial: (id: string) => void;
  setPortfolioSettings: (patch: Partial<PortfolioSettings>) => void;
  addSubcontractorPayout: (sp: Omit<SubcontractorPayout, "id" | "createdAt">) => SubcontractorPayout;
  updateSubcontractorPayout: (id: string, patch: Partial<SubcontractorPayout>) => void;
  removeSubcontractorPayout: (id: string) => void;
  setWeeklyCapacityHours: (hours: number) => void;
  setOrderEstimatedHours: (orderId: string, hours: number) => void;
  addTeamMember: (m: Omit<TeamMember, "id" | "inviteToken" | "invitedAt" | "createdAt">) => TeamMember;
  updateTeamMember: (id: string, patch: Partial<TeamMember>) => void;
  removeTeamMember: (id: string) => void;
  setBookingSettings: (patch: Partial<BookingSettings>) => void;
  addBooking: (b: Omit<Booking, "id" | "createdAt">) => Booking;
  updateBooking: (id: string, patch: Partial<Booking>) => void;
  removeBooking: (id: string) => void;
}

const Ctx = createContext<ExtrasCtx>(null!);
export const useExtras = () => useContext(Ctx);

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });

export function ExtrasProvider({ children }: { children: ReactNode }) {
  const { userId } = useAuth();
  const [extras, setExtras] = useState<WorkspaceExtras>(() => loadExtras(userId));
  const extrasRef = useRef(extras);
  extrasRef.current = extras;
  const uidRef = useRef(userId);
  uidRef.current = userId;

  useEffect(() => {
    setExtras(loadExtras(userId));
  }, [userId]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey(userId), JSON.stringify(extras));
    } catch (e) {
      console.error("Failed to persist workspace extras", e);
    }
  }, [extras, userId]);

  useEffect(() => {
    if (!cloudEnabled || !supabase || !userId) return;
    const sb = supabase;
    let live = true;
    void (async () => {
      try {
        const [prefsRes, clientsRes, logsRes, retainersRes, paymentsRes, quotesRes, attachRes] = await Promise.all([
          sb.from("user_preferences").select("tax_rate_pct, use_conversion, exchange_rates, monthly_revenue_goal, monthly_hours_goal, whatsapp_phone, telegram_chat_id, telegram_enabled, whatsapp_task_reminders, whatsapp_renewal_alerts, whatsapp_weekly_digest").eq("user_id", userId).maybeSingle(),
          sb.from("client_profiles").select("client_key, email, company, phone, notes"),
          sb.from("time_logs").select("id, entity_type, entity_id, label, seconds, created_at").order("created_at", { ascending: false }),
          sb.from("retainers").select("id, source, amount, currency, billing_cycle, next_date, category, marketplace, status, auto_create_order").order("next_date"),
          sb.from("order_payments").select("id, order_id, label, amount, paid_date, created_at").order("paid_date", { ascending: false }),
          sb.from("quotes").select("id, title, client_name, marketplace, scope, gross_amount, currency, fee_pct, valid_until, status, notes, order_id, share_token, accepted_at, created_at").order("created_at", { ascending: false }),
          sb.from("attachments").select("id, entity_type, entity_id, file_name, file_size, mime_type, storage_path, created_at").order("created_at", { ascending: false }),
        ]);
        if (!live) return;

        const next: WorkspaceExtras = { ...extrasRef.current };

        if (!prefsRes.error && prefsRes.data) {
          if (prefsRes.data.tax_rate_pct !== undefined && prefsRes.data.tax_rate_pct !== null) next.taxRatePct = Number(prefsRes.data.tax_rate_pct);
          if (prefsRes.data.use_conversion !== undefined && prefsRes.data.use_conversion !== null) next.useConversion = !!prefsRes.data.use_conversion;
          if (prefsRes.data.exchange_rates && typeof prefsRes.data.exchange_rates === "object" && Object.keys(prefsRes.data.exchange_rates).length > 0) {
            next.exchangeRates = { ...DEFAULT_EXTRAS.exchangeRates, ...(prefsRes.data.exchange_rates as Record<string, number>) };
          }
          if (prefsRes.data.monthly_revenue_goal !== undefined && prefsRes.data.monthly_revenue_goal !== null) next.monthlyRevenueGoal = Number(prefsRes.data.monthly_revenue_goal);
          if (prefsRes.data.monthly_hours_goal !== undefined && prefsRes.data.monthly_hours_goal !== null) next.monthlyHoursGoal = Number(prefsRes.data.monthly_hours_goal);
          if (prefsRes.data.whatsapp_phone !== undefined && prefsRes.data.whatsapp_phone !== null) next.whatsappPhone = String(prefsRes.data.whatsapp_phone);
          if (prefsRes.data.telegram_chat_id !== undefined && prefsRes.data.telegram_chat_id !== null) next.telegramChatId = String(prefsRes.data.telegram_chat_id);
          if (prefsRes.data.telegram_enabled !== undefined && prefsRes.data.telegram_enabled !== null) next.telegramEnabled = !!prefsRes.data.telegram_enabled;
          if (prefsRes.data.whatsapp_task_reminders !== undefined && prefsRes.data.whatsapp_task_reminders !== null) next.whatsappTaskReminders = !!prefsRes.data.whatsapp_task_reminders;
          if (prefsRes.data.whatsapp_renewal_alerts !== undefined && prefsRes.data.whatsapp_renewal_alerts !== null) next.whatsappRenewalAlerts = !!prefsRes.data.whatsapp_renewal_alerts;
          if (prefsRes.data.whatsapp_weekly_digest !== undefined && prefsRes.data.whatsapp_weekly_digest !== null) next.whatsappWeeklyDigest = !!prefsRes.data.whatsapp_weekly_digest;
        }

        if (!clientsRes.error && clientsRes.data) {
          const profiles: Record<string, ClientProfile> = {};
          for (const row of clientsRes.data) {
            const key = String(row.client_key);
            const existingName = extrasRef.current.clientProfiles[key]?.name;
            profiles[key] = {
              ...(existingName ? { name: existingName } : {}),
              email: (row.email as string) || "",
              company: (row.company as string) || "",
              phone: (row.phone as string) || "",
              notes: (row.notes as string) || "",
            };
          }
          next.clientProfiles = profiles;
        }

        if (!logsRes.error && logsRes.data) {
          next.timeLogs = logsRes.data.map((r) => ({
            id: String(r.id), entityType: r.entity_type as "order" | "task", entityId: String(r.entity_id),
            label: String(r.label ?? ""), seconds: Number(r.seconds), createdAt: String(r.created_at),
          }));
        }

        if (!retainersRes.error && retainersRes.data) {
          // DB column exists: treat DB as sole source of truth so toggling off on one device syncs everywhere.
          next.retainers = retainersRes.data.map((r) => ({
            id: String(r.id), source: String(r.source), amount: Number(r.amount), currency: String(r.currency),
            cycle: r.billing_cycle as Cycle, nextDate: String(r.next_date), category: String(r.category),
            marketplace: String(r.marketplace), status: r.status as "active" | "paused",
            autoCreateOrder: Boolean((r as { auto_create_order?: boolean }).auto_create_order),
          }));
        } else if (retainersRes.error) {
          // Graceful fallback if DB migration for auto_create_order has not been applied yet.
          const fallbackRet = await sb
            .from("retainers")
            .select("id, source, amount, currency, billing_cycle, next_date, category, marketplace, status")
            .order("next_date");
          if (live && !fallbackRet.error && fallbackRet.data) {
            const autoMap = getAutoRetainerMap();
            next.retainers = fallbackRet.data.map((r) => ({
              id: String(r.id), source: String(r.source), amount: Number(r.amount), currency: String(r.currency),
              cycle: r.billing_cycle as Cycle, nextDate: String(r.next_date), category: String(r.category),
              marketplace: String(r.marketplace), status: r.status as "active" | "paused",
              autoCreateOrder: !!autoMap[String(r.id)],
            }));
          }
        }

        if (!paymentsRes.error && paymentsRes.data) {
          next.orderPayments = paymentsRes.data.map((r) => ({
            id: String(r.id), orderId: String(r.order_id), label: String(r.label),
            amount: Number(r.amount), paidDate: String(r.paid_date), createdAt: String(r.created_at),
          }));
        }

        if (!quotesRes.error && quotesRes.data) {
          next.quotes = quotesRes.data.map((r) => ({
            id: String(r.id), title: String(r.title), client: String(r.client_name ?? ""),
            marketplace: String(r.marketplace ?? "Direct"), scope: String(r.scope ?? ""),
            gross: Number(r.gross_amount), currency: String(r.currency), feePct: Number(r.fee_pct ?? 0),
            validUntil: r.valid_until ? String(r.valid_until) : undefined,
            status: r.status as QuoteStatus, notes: String(r.notes ?? ""),
            orderId: r.order_id ? String(r.order_id) : undefined,
            shareToken: (r as { share_token?: string | null }).share_token ? String((r as { share_token?: string | null }).share_token) : undefined,
            acceptedAt: (r as { accepted_at?: string | null }).accepted_at ? String((r as { accepted_at?: string | null }).accepted_at) : undefined,
            createdAt: String(r.created_at),
          }));
        } else if (quotesRes.error) {
          const fallbackQuotes = await sb
            .from("quotes")
            .select("id, title, client_name, marketplace, scope, gross_amount, currency, fee_pct, valid_until, status, notes, order_id, created_at")
            .order("created_at", { ascending: false });
          if (live && !fallbackQuotes.error && fallbackQuotes.data) {
            next.quotes = fallbackQuotes.data.map((r) => ({
              id: String(r.id), title: String(r.title), client: String(r.client_name ?? ""),
              marketplace: String(r.marketplace ?? "Direct"), scope: String(r.scope ?? ""),
              gross: Number(r.gross_amount), currency: String(r.currency), feePct: Number(r.fee_pct ?? 0),
              validUntil: r.valid_until ? String(r.valid_until) : undefined,
              status: r.status as QuoteStatus, notes: String(r.notes ?? ""),
              orderId: r.order_id ? String(r.order_id) : undefined, createdAt: String(r.created_at),
            }));
          }
        }

        if (!attachRes.error && attachRes.data) {
          next.attachments = attachRes.data.map((r) => ({
            id: String(r.id), entityType: r.entity_type as "order" | "expense" | "note",
            entityId: String(r.entity_id), fileName: String(r.file_name),
            fileSize: Number(r.file_size ?? 0), mimeType: String(r.mime_type ?? "application/octet-stream"),
            storagePath: String(r.storage_path), createdAt: String(r.created_at),
          }));
        }

        try {
          const avRes = await sb.from("user_preferences").select("avatar_url").eq("user_id", userId).maybeSingle();
          if (!avRes.error && avRes.data && typeof avRes.data.avatar_url === "string" && avRes.data.avatar_url) {
            next.avatarUrl = avRes.data.avatar_url;
          }
        } catch {
          // avatar_url column optional until migration is applied
        }

        try {
          const emRes = await sb.from("user_preferences").select("email_notifications_enabled, notification_email, email_task_reminders, email_renewal_alerts, email_weekly_digest").eq("user_id", userId).maybeSingle();
          if (!emRes.error && emRes.data) {
            if (emRes.data.email_notifications_enabled !== undefined && emRes.data.email_notifications_enabled !== null) next.emailNotificationsEnabled = !!emRes.data.email_notifications_enabled;
            if (emRes.data.notification_email !== undefined && emRes.data.notification_email !== null) next.notificationEmail = String(emRes.data.notification_email);
            if (emRes.data.email_task_reminders !== undefined && emRes.data.email_task_reminders !== null) next.emailTaskReminders = !!emRes.data.email_task_reminders;
            if (emRes.data.email_renewal_alerts !== undefined && emRes.data.email_renewal_alerts !== null) next.emailRenewalAlerts = !!emRes.data.email_renewal_alerts;
            if (emRes.data.email_weekly_digest !== undefined && emRes.data.email_weekly_digest !== null) next.emailWeeklyDigest = !!emRes.data.email_weekly_digest;
          }
        } catch {
          // email preference columns optional until migration is applied
        }

        // Hydrate Leads, Contracts, Revisions, Scopes, Testimonials, Subcontractor Payouts (optional until migrations applied)
        try {
          const [leadsRes, contractsRes, revsRes, scopesRes, testRes, subsRes, capRes, teamRes, bSetRes, bListRes] = await Promise.all([
            sb.from("leads").select("id, title, client_name, email, phone, source, estimated_value, currency, stage, notes, quote_id, created_at, updated_at").order("created_at", { ascending: false }),
            sb.from("contracts").select("id, title, client_name, template_name, order_id, quote_id, scope, payment_terms, included_revisions, total_amount, currency, body, status, share_token, signed_by_name, signed_by_email, signed_signature_data, signed_at, created_at").order("created_at", { ascending: false }),
            sb.from("order_revisions").select("id, order_id, summary, requested_by, status, is_extra, quote_id, created_at").order("created_at", { ascending: false }),
            sb.from("order_scopes").select("order_id, included_revisions, extra_revision_fee, estimated_hours"),
            sb.from("testimonials").select("id, order_id, client_name, client_email, company, project_title, rating, quote, source_platform, source_url, approved, created_at").order("created_at", { ascending: false }),
            sb.from("subcontractor_payouts").select("id, order_id, subcontractor_name, role, amount, currency, status, paid_date, notes, created_at").order("created_at", { ascending: false }),
            sb.from("user_preferences").select("weekly_capacity_hours, portfolio_headline, portfolio_bio, portfolio_public_enabled").eq("user_id", userId).maybeSingle(),
            sb.from("team_members").select("id, user_id, email, name, role, status, scope_type, scope_id, scope_label, invite_token, invited_at, created_at").order("created_at", { ascending: false }),
            sb.from("booking_settings").select("enabled, headline, bio, duration_min, start_hour, end_hour, working_days, timezone, meeting_location").eq("user_id", userId).maybeSingle(),
            sb.from("bookings").select("id, booking_type, client_name, client_email, company, notes, slot_date, slot_time, duration_min, status, created_at").order("slot_date", { ascending: true }).order("slot_time", { ascending: true }),
          ]);

          if (live) {
            if (!leadsRes.error && leadsRes.data) {
              next.leads = leadsRes.data.map((r) => ({
                id: String(r.id), title: String(r.title), client: String(r.client_name ?? ""),
                email: r.email ? String(r.email) : undefined, phone: r.phone ? String(r.phone) : undefined,
                source: String(r.source ?? "Direct"), estimatedValue: Number(r.estimated_value ?? 0),
                currency: String(r.currency ?? "USD"), stage: (r.stage as LeadStage) ?? "inquiry",
                notes: String(r.notes ?? ""), quoteId: r.quote_id ? String(r.quote_id) : undefined,
                createdAt: String(r.created_at), updatedAt: String(r.updated_at ?? r.created_at),
              }));
            }
            if (!contractsRes.error && contractsRes.data) {
              next.contracts = contractsRes.data.map((r) => ({
                id: String(r.id), title: String(r.title), client: String(r.client_name ?? ""),
                templateName: String(r.template_name ?? "Freelance Service Agreement"),
                orderId: r.order_id ? String(r.order_id) : undefined, quoteId: r.quote_id ? String(r.quote_id) : undefined,
                scope: String(r.scope ?? ""), paymentTerms: String(r.payment_terms ?? ""),
                includedRevisions: Number(r.included_revisions ?? 2), totalAmount: Number(r.total_amount ?? 0),
                currency: String(r.currency ?? "USD"), body: String(r.body ?? ""),
                status: (r.status as ContractStatus) ?? "draft",
                shareToken: r.share_token ? String(r.share_token) : undefined,
                signedByName: r.signed_by_name ? String(r.signed_by_name) : undefined,
                signedByEmail: r.signed_by_email ? String(r.signed_by_email) : undefined,
                signedSignatureData: r.signed_signature_data ? String(r.signed_signature_data) : undefined,
                signedAt: r.signed_at ? String(r.signed_at) : undefined,
                createdAt: String(r.created_at),
              }));
            }
            if (!revsRes.error && revsRes.data) {
              next.orderRevisions = revsRes.data.map((r) => ({
                id: String(r.id), orderId: String(r.order_id), summary: String(r.summary),
                requestedBy: String(r.requested_by ?? "Client"), status: (r.status as "open" | "done") ?? "open",
                isExtra: !!r.is_extra, quoteId: r.quote_id ? String(r.quote_id) : undefined,
                createdAt: String(r.created_at),
              }));
            }
            if (!scopesRes.error && scopesRes.data) {
              const scopeMap: Record<string, OrderScope> = {};
              const estMap: Record<string, number> = { ...next.orderEstimatedHours };
              for (const r of scopesRes.data) {
                const oid = String(r.order_id);
                scopeMap[oid] = {
                  includedRevisions: Number(r.included_revisions ?? 2),
                  extraRevisionFee: Number(r.extra_revision_fee ?? 25),
                };
                if ((r as { estimated_hours?: number | null }).estimated_hours !== undefined && (r as { estimated_hours?: number | null }).estimated_hours !== null) {
                  estMap[oid] = Number((r as { estimated_hours?: number }).estimated_hours);
                }
              }
              next.orderScopes = scopeMap;
              next.orderEstimatedHours = estMap;
            }
            if (!testRes.error && testRes.data) {
              next.testimonials = testRes.data.map((r) => ({
                id: String(r.id), orderId: r.order_id ? String(r.order_id) : undefined,
                client: String(r.client_name),
                clientEmail: r.client_email ? String(r.client_email) : undefined,
                company: r.company ? String(r.company) : undefined,
                projectTitle: String(r.project_title ?? "Client Project"), rating: Number(r.rating ?? 5),
                quote: String(r.quote ?? ""),
                sourcePlatform: r.source_platform ? String(r.source_platform) : undefined,
                sourceUrl: r.source_url ? String(r.source_url) : undefined,
                approved: !!r.approved, createdAt: String(r.created_at),
              }));
            } else if (testRes.error) {
              const fbTest = await sb.from("testimonials").select("id, order_id, client_name, company, project_title, rating, quote, approved, created_at").order("created_at", { ascending: false });
              if (!fbTest.error && fbTest.data) {
                next.testimonials = fbTest.data.map((r) => ({
                  id: String(r.id), orderId: r.order_id ? String(r.order_id) : undefined,
                  client: String(r.client_name), company: r.company ? String(r.company) : undefined,
                  projectTitle: String(r.project_title ?? "Client Project"), rating: Number(r.rating ?? 5),
                  quote: String(r.quote ?? ""), approved: !!r.approved, createdAt: String(r.created_at),
                }));
              }
            }
            if (!subsRes.error && subsRes.data) {
              next.subcontractorPayouts = subsRes.data.map((r) => ({
                id: String(r.id), orderId: String(r.order_id), subcontractorName: String(r.subcontractor_name),
                role: r.role ? String(r.role) : undefined, amount: Number(r.amount ?? 0),
                currency: String(r.currency ?? "USD"), status: (r.status as "pending" | "paid") ?? "pending",
                paidDate: r.paid_date ? String(r.paid_date) : undefined, notes: String(r.notes ?? ""),
                createdAt: String(r.created_at),
              }));
            }
            if (!capRes.error && capRes.data) {
              if (capRes.data.weekly_capacity_hours !== undefined && capRes.data.weekly_capacity_hours !== null) {
                next.weeklyCapacityHours = Number(capRes.data.weekly_capacity_hours);
              }
              next.portfolioSettings = {
                headline: String(capRes.data.portfolio_headline ?? next.portfolioSettings.headline),
                bio: String(capRes.data.portfolio_bio ?? next.portfolioSettings.bio),
                publicEnabled: capRes.data.portfolio_public_enabled !== undefined ? !!capRes.data.portfolio_public_enabled : next.portfolioSettings.publicEnabled,
              };
            }
            if (!teamRes.error && teamRes.data) {
              next.teamMembers = teamRes.data.map((r) => ({
                id: String(r.id),
                ownerId: r.user_id ? String(r.user_id) : undefined,
                email: String(r.email),
                name: String(r.name ?? ""),
                role: (r.role as TeamRole) ?? "assistant",
                status: (r.status as TeamMemberStatus) ?? "invited",
                scopeType: (r.scope_type as TeamScopeType) ?? "workspace",
                scopeId: r.scope_id ? String(r.scope_id) : undefined,
                scopeLabel: r.scope_label ? String(r.scope_label) : "Full workspace",
                inviteToken: String(r.invite_token ?? ""),
                invitedAt: String(r.invited_at ?? r.created_at),
                createdAt: String(r.created_at),
              }));
            }
            if (!bSetRes.error && bSetRes.data) {
              const bs = bSetRes.data;
              next.bookingSettings = {
                enabled: bs.enabled !== undefined ? !!bs.enabled : next.bookingSettings.enabled,
                headline: String(bs.headline ?? next.bookingSettings.headline),
                bio: String(bs.bio ?? next.bookingSettings.bio),
                durationMin: ([15, 30, 45, 60].includes(Number(bs.duration_min)) ? Number(bs.duration_min) : 30) as 15 | 30 | 45 | 60,
                startHour: typeof bs.start_hour === "number" ? bs.start_hour : next.bookingSettings.startHour,
                endHour: typeof bs.end_hour === "number" ? bs.end_hour : next.bookingSettings.endHour,
                workingDays: Array.isArray(bs.working_days) ? bs.working_days.map(Number) : next.bookingSettings.workingDays,
                timezone: String(bs.timezone ?? next.bookingSettings.timezone),
                meetingLocation: String(bs.meeting_location ?? next.bookingSettings.meetingLocation),
              };
            }
            if (!bListRes.error && bListRes.data) {
              next.bookings = bListRes.data.map((r) => ({
                id: String(r.id),
                bookingType: String(r.booking_type ?? "Discovery Call"),
                clientName: String(r.client_name),
                clientEmail: String(r.client_email),
                company: r.company ? String(r.company) : undefined,
                notes: String(r.notes ?? ""),
                slotDate: String(r.slot_date),
                slotTime: String(r.slot_time),
                durationMin: Number(r.duration_min ?? 30),
                status: (r.status as BookingStatus) ?? "pending",
                createdAt: String(r.created_at),
              }));
            }
          }
        } catch {
          // Optional feature tables until migrations are applied
        }

        setExtras(next);
      } catch (e) {
        console.warn("Workspace extras cloud hydration skipped:", e);
      }
    })();
    const quoteCh = sb
      .channel(`quotes-live-${userId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "quotes", filter: `user_id=eq.${userId}` },
        (payload) => {
          const r = payload.new as Record<string, unknown> | undefined;
          if (!r?.id) return;
          setExtras((s) => ({
            ...s,
            quotes: s.quotes.map((q) =>
              q.id === String(r.id)
                ? {
                    ...q,
                    status: (r.status as QuoteStatus) ?? q.status,
                    orderId: r.order_id ? String(r.order_id) : q.orderId,
                    acceptedAt: r.accepted_at ? String(r.accepted_at) : q.acceptedAt,
                    shareToken: r.share_token ? String(r.share_token) : q.shareToken,
                  }
                : q,
            ),
          }));
        },
      )
      .subscribe();

    return () => {
      live = false;
      void sb.removeChannel(quoteCh);
    };
  }, [userId]);

  const syncPrefs = (patch: Record<string, unknown>) => {
    const uid_ = uidRef.current;
    if (!cloudEnabled || !supabase || !uid_) return;
    void supabase.from("user_preferences").upsert({ user_id: uid_, ...patch }).then(({ error }) => {
      if (error) console.warn("Sync extras preferences failed:", error.message);
    });
  };

  const insertTimeLogCloud = (log: TimeLog) => {
    const uid_ = uidRef.current;
    if (!cloudEnabled || !supabase || !uid_) return;
    void supabase.from("time_logs").insert({
      id: log.id, user_id: uid_, entity_type: log.entityType, entity_id: log.entityId,
      label: log.label, seconds: log.seconds, created_at: log.createdAt,
    }).then(({ error }) => { if (error) console.warn("Sync time log failed:", error.message); });
  };

  const value = useMemo<ExtrasCtx>(
    () => ({
      extras,
      setTaxRate: (pct) => {
        const clean = Math.min(80, Math.max(0, Number(pct) || 0));
        setExtras((s) => ({ ...s, taxRatePct: clean }));
        syncPrefs({ tax_rate_pct: clean });
      },
      setUseConversion: (v) => {
        setExtras((s) => ({ ...s, useConversion: v }));
        syncPrefs({ use_conversion: v });
      },
      setBankDeductions: (patch) => {
        setExtras((s) => ({
          ...s,
          ...(patch.withdrawalFeePct !== undefined ? { withdrawalFeePct: Math.max(0, Math.min(100, Number(patch.withdrawalFeePct) || 0)) } : {}),
          ...(patch.withdrawalFixedFee !== undefined ? { withdrawalFixedFee: Math.max(0, Number(patch.withdrawalFixedFee) || 0) } : {}),
          ...(patch.fxSpreadPct !== undefined ? { fxSpreadPct: Math.max(0, Math.min(50, Number(patch.fxSpreadPct) || 0)) } : {}),
        }));
      },
      setExchangeRate: (currency, rateToBase) => {
        const nextRates = { ...extrasRef.current.exchangeRates, [currency]: rateToBase };
        setExtras((s) => ({ ...s, exchangeRates: nextRates }));
        syncPrefs({ exchange_rates: nextRates });
      },
      resetRates: (baseCurrency) => {
        const nextRates = defaultRatesForBase(baseCurrency);
        setExtras((s) => ({ ...s, exchangeRates: nextRates }));
        syncPrefs({ exchange_rates: nextRates });
      },
      setGoals: (revenueGoal, hoursGoal) => {
        const rev = Math.max(0, Number(revenueGoal) || 0);
        const hrs = Math.max(0, Number(hoursGoal) || 0);
        setExtras((s) => ({ ...s, monthlyRevenueGoal: rev, monthlyHoursGoal: hrs }));
        syncPrefs({ monthly_revenue_goal: rev, monthly_hours_goal: hrs });
      },
      setAvatarUrl: (url) => {
        setExtras((s) => ({ ...s, avatarUrl: url }));
        syncPrefs({ avatar_url: url });
      },
      setWhatsAppSettings: (patch) => {
        setExtras((s) => ({ ...s, ...patch }));
        const row: Record<string, unknown> = {};
        if (patch.whatsappPhone !== undefined) row.whatsapp_phone = patch.whatsappPhone.trim();
        if (patch.telegramChatId !== undefined) row.telegram_chat_id = patch.telegramChatId.trim();
        if (patch.telegramEnabled !== undefined) row.telegram_enabled = patch.telegramEnabled;
        if (patch.whatsappTaskReminders !== undefined) row.whatsapp_task_reminders = patch.whatsappTaskReminders;
        if (patch.whatsappRenewalAlerts !== undefined) row.whatsapp_renewal_alerts = patch.whatsappRenewalAlerts;
        if (patch.whatsappWeeklyDigest !== undefined) row.whatsapp_weekly_digest = patch.whatsappWeeklyDigest;
        if (Object.keys(row).length) syncPrefs(row);
      },
      setEmailSettings: (patch) => {
        setExtras((s) => ({ ...s, ...patch }));
        const row: Record<string, unknown> = {};
        if (patch.emailNotificationsEnabled !== undefined) row.email_notifications_enabled = patch.emailNotificationsEnabled;
        if (patch.notificationEmail !== undefined) row.notification_email = patch.notificationEmail.trim();
        if (patch.emailTaskReminders !== undefined) row.email_task_reminders = patch.emailTaskReminders;
        if (patch.emailRenewalAlerts !== undefined) row.email_renewal_alerts = patch.emailRenewalAlerts;
        if (patch.emailWeeklyDigest !== undefined) row.email_weekly_digest = patch.emailWeeklyDigest;
        if (Object.keys(row).length) syncPrefs(row);
      },
      updateClientProfile: (clientKey, profile) => {
        const merged = { ...(extrasRef.current.clientProfiles[clientKey] || {}), ...profile };
        setExtras((s) => ({ ...s, clientProfiles: { ...s.clientProfiles, [clientKey]: merged } }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("client_profiles").upsert(
            { user_id: uid_, client_key: clientKey, email: merged.email ?? "", company: merged.company ?? "", phone: merged.phone ?? "", notes: merged.notes ?? "" },
            { onConflict: "user_id,client_key" }
          ).then(({ error }) => { if (error) console.warn("Sync client profile failed:", error.message); });
        }
      },
      removeClientProfile: (clientKey) => {
        setExtras((s) => {
          const next = { ...s.clientProfiles };
          delete next[clientKey];
          return { ...s, clientProfiles: next };
        });
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("client_profiles").delete().eq("user_id", uid_).eq("client_key", clientKey).then(({ error }) => {
            if (error) console.warn("Delete client profile failed:", error.message);
          });
        }
      },
      startTimer: (entityType, entityId, label) => {
        let autoLogged: TimeLog | null = null;
        setExtras((s) => {
          const logs = [...s.timeLogs];
          if (s.activeTimer) {
            const elapsed = Math.max(1, Math.round((Date.now() - s.activeTimer.startedAt) / 1000));
            autoLogged = { id: uid(), entityType: s.activeTimer.entityType, entityId: s.activeTimer.entityId, label: s.activeTimer.label, seconds: elapsed, createdAt: new Date().toISOString() };
            logs.unshift(autoLogged);
          }
          return { ...s, timeLogs: logs, activeTimer: { entityType, entityId, label, startedAt: Date.now() } };
        });
        if (autoLogged) insertTimeLogCloud(autoLogged);
      },
      stopTimer: () => {
        const cur = extrasRef.current.activeTimer;
        if (!cur) return null;
        const elapsed = Math.max(1, Math.round((Date.now() - cur.startedAt) / 1000));
        const created: TimeLog = { id: uid(), entityType: cur.entityType, entityId: cur.entityId, label: cur.label, seconds: elapsed, createdAt: new Date().toISOString() };
        setExtras((s) => ({ ...s, timeLogs: [created, ...s.timeLogs], activeTimer: null }));
        insertTimeLogCloud(created);
        return created;
      },
      addTimeLog: (entityType, entityId, label, seconds) => {
        const created: TimeLog = { id: uid(), entityType, entityId, label, seconds: Math.max(1, Math.round(seconds)), createdAt: new Date().toISOString() };
        setExtras((s) => ({ ...s, timeLogs: [created, ...s.timeLogs] }));
        insertTimeLogCloud(created);
      },
      removeTimeLog: (id) => {
        setExtras((s) => ({ ...s, timeLogs: s.timeLogs.filter((l) => l.id !== id) }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("time_logs").delete().eq("id", id).eq("user_id", uid_).then(({ error }) => { if (error) console.warn("Delete time log failed:", error.message); });
        }
      },
      addRetainer: (r) => {
        const created: Retainer = { ...r, id: uid() };
        if (created.autoCreateOrder) setAutoRetainerFlag(created.id, true);
        setExtras((s) => ({ ...s, retainers: [created, ...s.retainers] }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("retainers").insert({
            id: created.id, user_id: uid_, source: created.source, amount: created.amount, currency: created.currency,
            billing_cycle: created.cycle, next_date: created.nextDate, category: created.category, marketplace: created.marketplace, status: created.status,
            auto_create_order: !!created.autoCreateOrder,
          }).then(({ error }) => { if (error) console.warn("Insert retainer failed:", error.message); });
        }
      },
      updateRetainer: (id, patch) => {
        if (patch.autoCreateOrder !== undefined) setAutoRetainerFlag(id, !!patch.autoCreateOrder);
        setExtras((s) => ({ ...s, retainers: s.retainers.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          const row: Record<string, unknown> = {};
          if (patch.source !== undefined) row.source = patch.source;
          if (patch.amount !== undefined) row.amount = patch.amount;
          if (patch.currency !== undefined) row.currency = patch.currency;
          if (patch.cycle !== undefined) row.billing_cycle = patch.cycle;
          if (patch.nextDate !== undefined) row.next_date = patch.nextDate;
          if (patch.category !== undefined) row.category = patch.category;
          if (patch.marketplace !== undefined) row.marketplace = patch.marketplace;
          if (patch.status !== undefined) row.status = patch.status;
          if (patch.autoCreateOrder !== undefined) row.auto_create_order = !!patch.autoCreateOrder;
          if (Object.keys(row).length) {
            void supabase.from("retainers").update(row).eq("id", id).eq("user_id", uid_).then(({ error }) => { if (error) console.warn("Update retainer failed:", error.message); });
          }
        }
      },
      removeRetainer: (id) => {
        setAutoRetainerFlag(id, false);
        setExtras((s) => ({ ...s, retainers: s.retainers.filter((r) => r.id !== id) }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("retainers").delete().eq("id", id).eq("user_id", uid_).then(({ error }) => { if (error) console.warn("Delete retainer failed:", error.message); });
        }
      },
      addOrderPayment: (p) => {
        const created: OrderPayment = { ...p, id: uid(), createdAt: new Date().toISOString() };
        setExtras((s) => ({ ...s, orderPayments: [created, ...s.orderPayments] }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("order_payments").insert({
            id: created.id, user_id: uid_, order_id: created.orderId, label: created.label,
            amount: created.amount, paid_date: created.paidDate, created_at: created.createdAt,
          }).then(({ error }) => { if (error) console.warn("Insert order payment failed:", error.message); });
        }
        return created;
      },
      removeOrderPayment: (id) => {
        setExtras((s) => ({ ...s, orderPayments: s.orderPayments.filter((x) => x.id !== id) }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("order_payments").delete().eq("id", id).eq("user_id", uid_).then(({ error }) => { if (error) console.warn("Delete order payment failed:", error.message); });
        }
      },
      addQuote: (q) => {
        const token = typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID().replace(/-/g, "")
          : `${uid()}${uid()}`;
        const created: Quote = { ...q, id: uid(), shareToken: q.shareToken || token, createdAt: new Date().toISOString() };
        setExtras((s) => ({ ...s, quotes: [created, ...s.quotes] }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("quotes").insert({
            id: created.id, user_id: uid_, title: created.title, client_name: created.client,
            marketplace: created.marketplace, scope: created.scope, gross_amount: created.gross,
            currency: created.currency, fee_pct: created.feePct, valid_until: created.validUntil || null,
            status: created.status, notes: created.notes, order_id: created.orderId || null,
            share_token: created.shareToken, created_at: created.createdAt,
          }).then(({ error }) => { if (error) console.warn("Insert quote failed:", error.message); });
        }
        return created;
      },
      updateQuote: (id, patch) => {
        setExtras((s) => ({ ...s, quotes: s.quotes.map((q) => (q.id === id ? { ...q, ...patch } : q)) }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          const row: Record<string, unknown> = {};
          if (patch.title !== undefined) row.title = patch.title;
          if (patch.client !== undefined) row.client_name = patch.client;
          if ("clientEmail" in patch) row.client_email = patch.clientEmail || null;
          if (patch.marketplace !== undefined) row.marketplace = patch.marketplace;
          if (patch.scope !== undefined) row.scope = patch.scope;
          if (patch.gross !== undefined) row.gross_amount = patch.gross;
          if (patch.currency !== undefined) row.currency = patch.currency;
          if (patch.feePct !== undefined) row.fee_pct = patch.feePct;
          if ("validUntil" in patch) row.valid_until = patch.validUntil || null;
          if (patch.status !== undefined) row.status = patch.status;
          if (patch.notes !== undefined) row.notes = patch.notes;
          if ("orderId" in patch) row.order_id = patch.orderId || null;
          if (Object.keys(row).length) {
            void supabase.from("quotes").update(row).eq("id", id).eq("user_id", uid_).then(({ error }) => { if (error) console.warn("Update quote failed:", error.message); });
          }
        }
      },
      removeQuote: (id) => {
        setExtras((s) => ({ ...s, quotes: s.quotes.filter((q) => q.id !== id) }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("quotes").delete().eq("id", id).eq("user_id", uid_).then(({ error }) => { if (error) console.warn("Delete quote failed:", error.message); });
        }
      },
      uploadAttachment: async (entityType, entityId, file) => {
        const scan = await scanFileBeforeUpload(file);
        if (!scan.safe) {
          toast.error(scan.reason || "File blocked by security scan.");
          throw new Error(scan.reason || "File blocked by security scan.");
        }
        const id = uid();
        const uid_ = uidRef.current;
        const safeName = scan.safeName;
        const storagePath = uid_ ? `${uid_}/${entityType}/${entityId}/${id}-${safeName}` : `local/${entityType}/${entityId}/${id}-${safeName}`;
        let localDataUrl: string | undefined;

        if (cloudEnabled && supabase && uid_) {
          const { error: upErr } = await supabase.storage.from("attachments").upload(storagePath, file, { upsert: false });
          if (upErr) throw new Error(upErr.message);
          const { error: dbErr } = await supabase.from("attachments").insert({
            id, user_id: uid_, entity_type: entityType, entity_id: entityId,
            file_name: file.name, file_size: file.size, mime_type: file.type || "application/octet-stream",
            storage_path: storagePath,
          });
          if (dbErr) throw new Error(dbErr.message);
        } else {
          if (file.size > 1_500_000) throw new Error("Local mode attachments must be under 1.5 MB");
          localDataUrl = await readAsDataUrl(file);
        }

        const item: AttachmentItem = {
          id, entityType, entityId, fileName: file.name, fileSize: file.size,
          mimeType: file.type || "application/octet-stream", storagePath, localDataUrl,
          createdAt: new Date().toISOString(),
        };
        setExtras((s) => ({ ...s, attachments: [item, ...s.attachments] }));
        return item;
      },
      openAttachment: async (att) => {
        if (att.localDataUrl) return att.localDataUrl;
        if (cloudEnabled && supabase) {
          const { data, error } = await supabase.storage.from("attachments").createSignedUrl(att.storagePath, 300);
          if (error) throw new Error(error.message);
          return data.signedUrl;
        }
        return null;
      },
      removeAttachment: async (att) => {
        setExtras((s) => ({ ...s, attachments: s.attachments.filter((x) => x.id !== att.id) }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          await supabase.storage.from("attachments").remove([att.storagePath]);
          await supabase.from("attachments").delete().eq("id", att.id).eq("user_id", uid_);
        }
      },
      addLead: (l) => {
        const now = new Date().toISOString();
        const created: Lead = { ...l, id: uid(), createdAt: now, updatedAt: now };
        setExtras((s) => ({ ...s, leads: [created, ...s.leads] }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("leads").insert({
            id: created.id, user_id: uid_, title: created.title, client_name: created.client,
            email: created.email || null, phone: created.phone || null, source: created.source,
            estimated_value: created.estimatedValue, currency: created.currency, stage: created.stage,
            notes: created.notes, quote_id: created.quoteId || null, created_at: now, updated_at: now,
          }).then(({ error }) => { if (error) console.warn("Sync lead insert failed:", error.message); });
        }
        return created;
      },
      updateLead: (id, patch) => {
        const now = new Date().toISOString();
        setExtras((s) => ({
          ...s,
          leads: s.leads.map((l) => (l.id === id ? { ...l, ...patch, updatedAt: now } : l)),
        }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          const row: Record<string, unknown> = { updated_at: now };
          if (patch.title !== undefined) row.title = patch.title;
          if (patch.client !== undefined) row.client_name = patch.client;
          if ("email" in patch) row.email = patch.email || null;
          if ("phone" in patch) row.phone = patch.phone || null;
          if (patch.source !== undefined) row.source = patch.source;
          if (patch.estimatedValue !== undefined) row.estimated_value = patch.estimatedValue;
          if (patch.currency !== undefined) row.currency = patch.currency;
          if (patch.stage !== undefined) row.stage = patch.stage;
          if (patch.notes !== undefined) row.notes = patch.notes;
          if ("quoteId" in patch) row.quote_id = patch.quoteId || null;
          void supabase.from("leads").update(row).eq("id", id).eq("user_id", uid_).then(({ error }) => { if (error) console.warn("Sync lead update failed:", error.message); });
        }
      },
      removeLead: (id) => {
        setExtras((s) => ({ ...s, leads: s.leads.filter((l) => l.id !== id) }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("leads").delete().eq("id", id).eq("user_id", uid_).then(({ error }) => { if (error) console.warn("Sync lead delete failed:", error.message); });
        }
      },
      addContract: (c) => {
        const token = typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID().replace(/-/g, "")
          : `${uid()}${uid()}`;
        const created: Contract = { ...c, id: uid(), shareToken: c.shareToken || token, createdAt: new Date().toISOString() };
        setExtras((s) => ({ ...s, contracts: [created, ...s.contracts] }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("contracts").insert({
            id: created.id, user_id: uid_, title: created.title, client_name: created.client,
            template_name: created.templateName, order_id: created.orderId || null, quote_id: created.quoteId || null,
            scope: created.scope, payment_terms: created.paymentTerms, included_revisions: created.includedRevisions,
            total_amount: created.totalAmount, currency: created.currency, body: created.body,
            status: created.status, share_token: created.shareToken, created_at: created.createdAt,
          }).then(({ error }) => { if (error) console.warn("Sync contract insert failed:", error.message); });
        }
        return created;
      },
      updateContract: (id, patch) => {
        setExtras((s) => ({
          ...s,
          contracts: s.contracts.map((c) => (c.id === id ? { ...c, ...patch } : c)),
        }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          const row: Record<string, unknown> = {};
          if (patch.title !== undefined) row.title = patch.title;
          if (patch.client !== undefined) row.client_name = patch.client;
          if (patch.templateName !== undefined) row.template_name = patch.templateName;
          if ("orderId" in patch) row.order_id = patch.orderId || null;
          if ("quoteId" in patch) row.quote_id = patch.quoteId || null;
          if (patch.scope !== undefined) row.scope = patch.scope;
          if (patch.paymentTerms !== undefined) row.payment_terms = patch.paymentTerms;
          if (patch.includedRevisions !== undefined) row.included_revisions = patch.includedRevisions;
          if (patch.totalAmount !== undefined) row.total_amount = patch.totalAmount;
          if (patch.currency !== undefined) row.currency = patch.currency;
          if (patch.body !== undefined) row.body = patch.body;
          if (patch.status !== undefined) row.status = patch.status;
          if (Object.keys(row).length) {
            void supabase.from("contracts").update(row).eq("id", id).eq("user_id", uid_).then(({ error }) => { if (error) console.warn("Sync contract update failed:", error.message); });
          }
        }
      },
      removeContract: (id) => {
        setExtras((s) => ({ ...s, contracts: s.contracts.filter((c) => c.id !== id) }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("contracts").delete().eq("id", id).eq("user_id", uid_).then(({ error }) => { if (error) console.warn("Sync contract delete failed:", error.message); });
        }
      },
      addOrderRevision: (r) => {
        const created: OrderRevision = { ...r, id: uid(), createdAt: new Date().toISOString() };
        setExtras((s) => ({ ...s, orderRevisions: [created, ...s.orderRevisions] }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("order_revisions").insert({
            id: created.id, user_id: uid_, order_id: created.orderId, summary: created.summary,
            requested_by: created.requestedBy, status: created.status, is_extra: created.isExtra,
            quote_id: created.quoteId || null, created_at: created.createdAt,
          }).then(({ error }) => { if (error) console.warn("Sync revision insert failed:", error.message); });
        }
        return created;
      },
      updateOrderRevision: (id, patch) => {
        setExtras((s) => ({
          ...s,
          orderRevisions: s.orderRevisions.map((r) => (r.id === id ? { ...r, ...patch } : r)),
        }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          const row: Record<string, unknown> = {};
          if (patch.summary !== undefined) row.summary = patch.summary;
          if (patch.status !== undefined) row.status = patch.status;
          if (patch.isExtra !== undefined) row.is_extra = patch.isExtra;
          if ("quoteId" in patch) row.quote_id = patch.quoteId || null;
          if (Object.keys(row).length) {
            void supabase.from("order_revisions").update(row).eq("id", id).eq("user_id", uid_).then(({ error }) => { if (error) console.warn("Sync revision update failed:", error.message); });
          }
        }
      },
      removeOrderRevision: (id) => {
        setExtras((s) => ({ ...s, orderRevisions: s.orderRevisions.filter((r) => r.id !== id) }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("order_revisions").delete().eq("id", id).eq("user_id", uid_).then(({ error }) => { if (error) console.warn("Sync revision delete failed:", error.message); });
        }
      },
      setOrderScope: (orderId, scope) => {
        const clean = {
          includedRevisions: Math.max(0, Math.floor(Number(scope.includedRevisions) || 0)),
          extraRevisionFee: Math.max(0, Number(scope.extraRevisionFee) || 0),
        };
        setExtras((s) => ({
          ...s,
          orderScopes: { ...s.orderScopes, [orderId]: clean },
        }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("order_scopes").upsert(
            {
              user_id: uid_, order_id: orderId,
              included_revisions: clean.includedRevisions,
              extra_revision_fee: clean.extraRevisionFee,
              estimated_hours: extrasRef.current.orderEstimatedHours[orderId] ?? 6,
            },
            { onConflict: "user_id,order_id" },
          ).then(({ error }) => { if (error) console.warn("Sync order scope failed:", error.message); });
        }
      },
      addTestimonial: (t) => {
        const created: Testimonial = { ...t, id: uid(), createdAt: new Date().toISOString() };
        setExtras((s) => ({ ...s, testimonials: [created, ...s.testimonials] }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("testimonials").insert({
            id: created.id, user_id: uid_, order_id: created.orderId || null,
            client_name: created.client, client_email: created.clientEmail || null, company: created.company || null,
            project_title: created.projectTitle, rating: created.rating,
            quote: created.quote, source_platform: created.sourcePlatform || null, source_url: created.sourceUrl || null, approved: created.approved, created_at: created.createdAt,
          }).then(({ error }) => { if (error) console.warn("Sync testimonial insert failed:", error.message); });
        }
        return created;
      },
      updateTestimonial: (id, patch) => {
        const prev = extrasRef.current.testimonials.find((t) => t.id === id);
        setExtras((s) => ({
          ...s,
          testimonials: s.testimonials.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          const row: Record<string, unknown> = {};
          if (patch.client !== undefined) row.client_name = patch.client;
          if ("company" in patch) row.company = patch.company || null;
          if (patch.projectTitle !== undefined) row.project_title = patch.projectTitle;
          if (patch.rating !== undefined) row.rating = patch.rating;
          if (patch.quote !== undefined) row.quote = patch.quote;
          if ("sourcePlatform" in patch) row.source_platform = patch.sourcePlatform || null;
          if ("sourceUrl" in patch) row.source_url = patch.sourceUrl || null;
          if (patch.approved !== undefined) row.approved = patch.approved;
          if (Object.keys(row).length) {
            void supabase.from("testimonials").update(row).eq("id", id).eq("user_id", uid_).then(({ error }) => {
              if (error) {
                if (prev) setExtras((s) => ({ ...s, testimonials: s.testimonials.map((t) => (t.id === id ? prev : t)) }));
                toast.error(`Failed to update review: ${error.message}`);
              }
            });
          }
        }
      },
      removeTestimonial: (id) => {
        const target = extrasRef.current.testimonials.find((t) => t.id === id);
        setExtras((s) => ({ ...s, testimonials: s.testimonials.filter((t) => t.id !== id) }));
        // Clean any stale localStorage ghost copies and allow re-review locally if deleted
        try {
          const cleanKey = (key: string) => {
            const rawStr = localStorage.getItem(key);
            if (!rawStr) return;
            const raw = JSON.parse(rawStr);
            if (Array.isArray(raw.testimonials)) {
              raw.testimonials = raw.testimonials.filter((t: { id?: string; orderId?: string }) =>
                t.id !== id && !(target?.orderId && t.orderId === target.orderId),
              );
              localStorage.setItem(key, JSON.stringify(raw));
            }
          };
          cleanKey("ordinadeck:extras:v1");
          if (target?.orderId) {
            const reviewed = JSON.parse(localStorage.getItem("ordinadeck:reviewed-orders:v1") || "[]");
            if (Array.isArray(reviewed)) {
              localStorage.setItem(
                "ordinadeck:reviewed-orders:v1",
                JSON.stringify(reviewed.filter((x: string) => x !== target.orderId)),
              );
            }
          }
        } catch {
          // ignore
        }
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("testimonials").delete().eq("id", id).eq("user_id", uid_).then(({ error }) => {
            if (error) {
              console.warn("Sync testimonial delete failed:", error.message);
              if (target) setExtras((s) => ({ ...s, testimonials: [target, ...s.testimonials] }));
              toast.error(`Could not delete review from cloud: ${error.message}`);
            }
          });
        }
      },
      setPortfolioSettings: (patch) => {
        setExtras((s) => ({
          ...s,
          portfolioSettings: { ...s.portfolioSettings, ...patch },
        }));
        const row: Record<string, unknown> = {};
        if (patch.headline !== undefined) row.portfolio_headline = patch.headline;
        if (patch.bio !== undefined) row.portfolio_bio = patch.bio;
        if (patch.publicEnabled !== undefined) row.portfolio_public_enabled = patch.publicEnabled;
        if (Object.keys(row).length) syncPrefs(row);
      },
      addSubcontractorPayout: (sp) => {
        const created: SubcontractorPayout = { ...sp, id: uid(), createdAt: new Date().toISOString() };
        setExtras((s) => ({ ...s, subcontractorPayouts: [created, ...s.subcontractorPayouts] }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("subcontractor_payouts").insert({
            id: created.id, user_id: uid_, order_id: created.orderId, subcontractor_name: created.subcontractorName,
            role: created.role || null, amount: created.amount, currency: created.currency,
            status: created.status, paid_date: created.paidDate || null, notes: created.notes,
            created_at: created.createdAt,
          }).then(({ error }) => { if (error) console.warn("Sync subcontractor insert failed:", error.message); });
        }
        return created;
      },
      updateSubcontractorPayout: (id, patch) => {
        setExtras((s) => ({
          ...s,
          subcontractorPayouts: s.subcontractorPayouts.map((sp) => (sp.id === id ? { ...sp, ...patch } : sp)),
        }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          const row: Record<string, unknown> = {};
          if (patch.subcontractorName !== undefined) row.subcontractor_name = patch.subcontractorName;
          if ("role" in patch) row.role = patch.role || null;
          if (patch.amount !== undefined) row.amount = patch.amount;
          if (patch.currency !== undefined) row.currency = patch.currency;
          if (patch.status !== undefined) row.status = patch.status;
          if ("paidDate" in patch) row.paid_date = patch.paidDate || null;
          if (patch.notes !== undefined) row.notes = patch.notes;
          if (Object.keys(row).length) {
            void supabase.from("subcontractor_payouts").update(row).eq("id", id).eq("user_id", uid_).then(({ error }) => { if (error) console.warn("Sync subcontractor update failed:", error.message); });
          }
        }
      },
      removeSubcontractorPayout: (id) => {
        setExtras((s) => ({ ...s, subcontractorPayouts: s.subcontractorPayouts.filter((sp) => sp.id !== id) }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("subcontractor_payouts").delete().eq("id", id).eq("user_id", uid_).then(({ error }) => { if (error) console.warn("Sync subcontractor delete failed:", error.message); });
        }
      },
      setWeeklyCapacityHours: (hours) => {
        const clean = Math.min(120, Math.max(1, Number(hours) || 40));
        setExtras((s) => ({ ...s, weeklyCapacityHours: clean }));
        syncPrefs({ weekly_capacity_hours: clean });
      },
      setOrderEstimatedHours: (orderId, hours) => {
        const clean = Math.max(0, Number(hours) || 0);
        setExtras((s) => ({
          ...s,
          orderEstimatedHours: { ...s.orderEstimatedHours, [orderId]: clean },
        }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          const existing = extrasRef.current.orderScopes[orderId] ?? { includedRevisions: 2, extraRevisionFee: 25 };
          void supabase.from("order_scopes").upsert(
            {
              user_id: uid_, order_id: orderId,
              included_revisions: existing.includedRevisions,
              extra_revision_fee: existing.extraRevisionFee,
              estimated_hours: clean,
            },
            { onConflict: "user_id,order_id" },
          ).then(({ error }) => { if (error) console.warn("Sync estimated hours failed:", error.message); });
        }
      },
      addTeamMember: (m) => {
        const now = new Date().toISOString();
        const uid_ = uidRef.current;
        const created: TeamMember = {
          ...m,
          id: uid(),
          ownerId: uid_ ?? undefined,
          email: m.email.trim().toLowerCase(),
          name: m.name.trim(),
          scopeType: m.scopeType ?? "workspace",
          scopeId: m.scopeId || undefined,
          scopeLabel: m.scopeLabel || "Full workspace",
          inviteToken: (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().replace(/-/g, "") : uid() + uid()),
          invitedAt: now,
          createdAt: now,
        };
        setExtras((s) => ({ ...s, teamMembers: [created, ...s.teamMembers] }));
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("team_members").insert({
            id: created.id, user_id: uid_, email: created.email, name: created.name,
            role: created.role, status: created.status,
            scope_type: created.scopeType, scope_id: created.scopeId || null, scope_label: created.scopeLabel || "Full workspace",
            invite_token: created.inviteToken,
            invited_at: created.invitedAt, created_at: created.createdAt,
          }).then(({ error }) => {
            if (error) {
              console.warn("Sync team member insert failed:", error.message);
              setExtras((s) => ({ ...s, teamMembers: s.teamMembers.filter((tm) => tm.id !== created.id) }));
              toast.error(`Invite not saved to Supabase: ${error.message}`);
            }
          });
        }
        return created;
      },
      updateTeamMember: (id, patch) => {
        const prev = extrasRef.current.teamMembers.find((m) => m.id === id);
        setExtras((s) => ({
          ...s,
          teamMembers: s.teamMembers.map((m) => (m.id === id ? { ...m, ...patch } : m)),
        }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          const row: Record<string, unknown> = {};
          if (patch.name !== undefined) row.name = patch.name;
          if (patch.email !== undefined) row.email = patch.email.trim().toLowerCase();
          if (patch.role !== undefined) row.role = patch.role;
          if (patch.status !== undefined) row.status = patch.status;
          if (Object.keys(row).length) {
            void supabase.from("team_members").update(row).eq("id", id).eq("user_id", uid_).then(({ error }) => {
              if (error) {
                if (prev) setExtras((s) => ({ ...s, teamMembers: s.teamMembers.map((m) => (m.id === id ? prev : m)) }));
                toast.error(`Failed to update member: ${error.message}`);
              }
            });
          }
        }
      },
      removeTeamMember: (id) => {
        const prev = extrasRef.current.teamMembers.find((m) => m.id === id);
        setExtras((s) => ({ ...s, teamMembers: s.teamMembers.filter((m) => m.id !== id) }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("team_members").delete().eq("id", id).eq("user_id", uid_).then(({ error }) => {
            if (error) {
              if (prev) setExtras((s) => ({ ...s, teamMembers: [prev, ...s.teamMembers] }));
              toast.error(`Failed to remove member: ${error.message}`);
            }
          });
        }
      },
      setBookingSettings: (patch) => {
        const merged = { ...extrasRef.current.bookingSettings, ...patch };
        setExtras((s) => ({ ...s, bookingSettings: { ...s.bookingSettings, ...patch } }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("booking_settings").upsert({
            user_id: uid_,
            enabled: merged.enabled,
            headline: merged.headline,
            bio: merged.bio,
            duration_min: merged.durationMin,
            start_hour: merged.startHour,
            end_hour: merged.endHour,
            working_days: merged.workingDays,
            timezone: merged.timezone,
            meeting_location: merged.meetingLocation,
          }, { onConflict: "user_id" }).then(({ error }) => { if (error) console.warn("Sync booking settings failed:", error.message); });
        }
      },
      addBooking: (b) => {
        const created: Booking = { ...b, id: uid(), createdAt: new Date().toISOString() };
        setExtras((s) => ({ ...s, bookings: [created, ...s.bookings] }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("bookings").insert({
            id: created.id, user_id: uid_, booking_type: created.bookingType,
            client_name: created.clientName, client_email: created.clientEmail.trim().toLowerCase(),
            company: created.company || null, notes: created.notes,
            slot_date: created.slotDate, slot_time: created.slotTime,
            duration_min: created.durationMin, status: created.status, created_at: created.createdAt,
          }).then(({ error }) => { if (error) console.warn("Sync booking insert failed:", error.message); });
        }
        return created;
      },
      updateBooking: (id, patch) => {
        const prev = extrasRef.current.bookings.find((b) => b.id === id);
        setExtras((s) => ({
          ...s,
          bookings: s.bookings.map((b) => (b.id === id ? { ...b, ...patch } : b)),
        }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          const row: Record<string, unknown> = {};
          if (patch.status !== undefined) row.status = patch.status;
          if (patch.notes !== undefined) row.notes = patch.notes;
          if (Object.keys(row).length) {
            void supabase.from("bookings").update(row).eq("id", id).eq("user_id", uid_).then(({ error }) => {
              if (error) {
                if (prev) setExtras((s) => ({ ...s, bookings: s.bookings.map((b) => (b.id === id ? prev : b)) }));
                toast.error(`Failed to update booking: ${error.message}`);
              }
            });
          }
        }
      },
      removeBooking: (id) => {
        const prev = extrasRef.current.bookings.find((b) => b.id === id);
        setExtras((s) => ({ ...s, bookings: s.bookings.filter((b) => b.id !== id) }));
        const uid_ = uidRef.current;
        if (cloudEnabled && supabase && uid_) {
          void supabase.from("bookings").delete().eq("id", id).eq("user_id", uid_).then(({ error }) => {
            if (error) {
              if (prev) setExtras((s) => ({ ...s, bookings: [prev, ...s.bookings] }));
              toast.error(`Failed to delete booking: ${error.message}`);
            }
          });
        }
      },
    }),
    [extras]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${m.toString().padStart(2, "0")}m`;
  if (m > 0) return `${m}m ${sec.toString().padStart(2, "0")}s`;
  return `${sec}s`;
}
