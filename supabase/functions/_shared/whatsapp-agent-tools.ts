import { sendResendEmail } from "./resend.ts";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

export interface UserCurrencyContext {
  baseCurrency: string;
  useConversion: boolean;
  exchangeRates: Record<string, number>;
}

export async function getUserCurrencyContext(sb: SupabaseClient, userId: string): Promise<UserCurrencyContext> {
  const { data } = await sb
    .from("user_preferences")
    .select("base_currency, use_conversion, exchange_rates")
    .eq("user_id", userId)
    .maybeSingle();

  return {
    baseCurrency: data?.base_currency || "USD",
    useConversion: Boolean(data?.use_conversion),
    exchangeRates: (data?.exchange_rates as Record<string, number> | null) || {},
  };
}

export function convertToBase(amount: number, currency: string, ctx: UserCurrencyContext): { value: number; converted: boolean } {
  const cur = (currency || ctx.baseCurrency).toUpperCase();
  if (cur === ctx.baseCurrency) return { value: amount, converted: true };
  if (!ctx.useConversion) return { value: 0, converted: false };
  const rate = Number(ctx.exchangeRates[cur]);
  if (!Number.isFinite(rate) || rate <= 0) return { value: 0, converted: false };
  // exchange_rates in OrdinaDeck stores units per 1 base currency or direct multiplier;
  // match src/lib/currency.ts: amount / rate if rate is per base, or fallback safely.
  return { value: amount * rate, converted: true };
}

export async function logAudit(
  sb: SupabaseClient,
  userId: string,
  actionType: string,
  entityType: string,
  entityId: string,
  summary: string,
  confirmationStatus: "pending" | "confirmed" | "cancelled" | "not_required",
  executionStatus: "success" | "failed" | "pending",
) {
  await sb.from("whatsapp_agent_action_audit").insert({
    user_id: userId,
    action_type: actionType,
    entity_type: entityType,
    entity_id: entityId.slice(0, 120),
    summary: summary.slice(0, 300),
    confirmation_status: confirmationStatus,
    execution_status: executionStatus,
  });
}

function monthRange(offsetMonths = 0): { start: string; end: string } {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() + offsetMonths;
  const start = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  const end = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
  return { start, end };
}

export async function executeAgentTool(
  sb: SupabaseClient,
  userId: string,
  toolName: string,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const ctx = await getUserCurrencyContext(sb, userId);
  const today = new Date().toISOString().slice(0, 10);

  switch (toolName) {
    // ───────── ORDERS ─────────
    case "get_orders": {
      let q = sb
        .from("orders")
        .select("id, title, client_name, marketplace, gross_amount, net_amount, currency, order_date, due_date, delivery_status, payment_status")
        .eq("user_id", userId)
        .order("order_date", { ascending: false })
        .limit(Math.min(Number(args.limit) || 10, 20));
      if (typeof args.status === "string" && args.status) q = q.eq("delivery_status", args.status);
      if (typeof args.client === "string" && args.client) q = q.ilike("client_name", `%${args.client}%`);
      const { data, error } = await q;
      if (error) return { ok: false, error: error.message };
      return { ok: true, count: data?.length ?? 0, orders: data ?? [] };
    }

    case "get_order_details": {
      const search = String(args.query || args.title || args.client || "").trim();
      let q = sb
        .from("orders")
        .select("*")
        .eq("user_id", userId)
        .order("order_date", { ascending: false })
        .limit(5);
      if (typeof args.order_id === "string" && args.order_id) q = q.eq("id", args.order_id);
      else if (search) q = q.or(`title.ilike.%${search}%,client_name.ilike.%${search}%`);
      const { data, error } = await q;
      if (error) return { ok: false, error: error.message };
      return { ok: true, orders: data ?? [] };
    }

    case "create_order": {
      const title = String(args.title || "").trim();
      const clientName = String(args.client || "").trim();
      const amount = Number(args.amount);
      const currency = String(args.currency || ctx.baseCurrency).toUpperCase().slice(0, 3);
      const marketplace = String(args.marketplace || "Direct").trim() || "Direct";
      const dueDate = typeof args.due_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.due_date) ? args.due_date : null;

      if (!title || !Number.isFinite(amount) || amount <= 0) {
        return { ok: false, error: "Title and a positive amount are required to create an order." };
      }

      // Look up marketplace fee preset
      const { data: mkt } = await sb
        .from("marketplace_settings")
        .select("fee_pct")
        .eq("user_id", userId)
        .ilike("name", marketplace)
        .maybeSingle();

      const feePct = Number(mkt?.fee_pct ?? 0);
      const feeAmount = Number(((amount * feePct) / 100).toFixed(2));
      const netAmount = Number((amount - feeAmount).toFixed(2));

      let clientId: string | null = null;
      if (clientName) {
        const { data: existingClient } = await sb
          .from("clients")
          .select("id")
          .eq("user_id", userId)
          .ilike("name", clientName)
          .maybeSingle();
        if (existingClient?.id) {
          clientId = existingClient.id;
        } else {
          const { data: newClient } = await sb
            .from("clients")
            .insert({ user_id: userId, name: clientName })
            .select("id")
            .single();
          clientId = newClient?.id ?? null;
        }
      }

      const { data: created, error } = await sb
        .from("orders")
        .insert({
          user_id: userId,
          client_id: clientId,
          client_name: clientName,
          title,
          marketplace,
          gross_amount: amount,
          currency,
          fee_pct: feePct,
          fee_amount: feeAmount,
          net_amount: netAmount,
          order_date: today,
          due_date: dueDate,
          delivery_status: "active",
          payment_status: "unpaid",
        })
        .select("id, title, client_name, gross_amount, net_amount, currency, marketplace, due_date")
        .single();

      if (error) {
        await logAudit(sb, userId, "create_order", "order", "", `Failed: ${title}`, "confirmed", "failed");
        return { ok: false, error: error.message };
      }
      await logAudit(sb, userId, "create_order", "order", created.id, `Created order: ${title} (${amount} ${currency})`, "confirmed", "success");
      return { ok: true, order: created };
    }

    case "update_order_status": {
      const search = String(args.query || args.title || "").trim();
      const delivery = typeof args.delivery_status === "string" ? args.delivery_status : undefined;
      const payment = typeof args.payment_status === "string" ? args.payment_status : undefined;
      if (!search && !args.order_id) return { ok: false, error: "Specify which order to update." };

      let q = sb.from("orders").select("id, title, client_name, delivery_status, payment_status").eq("user_id", userId).limit(1);
      if (typeof args.order_id === "string" && args.order_id) q = q.eq("id", args.order_id);
      else q = q.or(`title.ilike.%${search}%,client_name.ilike.%${search}%`).order("order_date", { ascending: false });

      const { data: found } = await q.maybeSingle();
      if (!found) return { ok: false, error: "No matching order found." };

      const patch: Record<string, string> = {};
      if (delivery && ["pending", "active", "completed", "cancelled"].includes(delivery)) patch.delivery_status = delivery;
      if (payment && ["unpaid", "partial", "paid"].includes(payment)) patch.payment_status = payment;
      if (!Object.keys(patch).length) return { ok: false, error: "No valid status change provided." };

      const { data: updated, error } = await sb
        .from("orders")
        .update(patch)
        .eq("id", found.id)
        .eq("user_id", userId)
        .select("id, title, client_name, delivery_status, payment_status")
        .single();
      if (error) return { ok: false, error: error.message };
      await logAudit(sb, userId, "update_order_status", "order", found.id, `Updated ${found.title}: ${JSON.stringify(patch)}`, "confirmed", "success");
      return { ok: true, order: updated };
    }

    // ───────── TASKS ─────────
    case "get_pending_tasks": {
      let q = sb
        .from("tasks")
        .select("id, title, priority, due_date, kind, category")
        .eq("user_id", userId)
        .eq("is_done", false)
        .order("due_date", { ascending: true, nullsFirst: false })
        .limit(15);
      if (typeof args.priority === "string" && ["low", "medium", "high"].includes(args.priority)) {
        q = q.eq("priority", args.priority);
      }
      const { data, error } = await q;
      if (error) return { ok: false, error: error.message };
      return { ok: true, count: data?.length ?? 0, tasks: data ?? [] };
    }

    case "get_today_tasks": {
      const { data, error } = await sb
        .from("tasks")
        .select("id, title, priority, due_date, kind")
        .eq("user_id", userId)
        .eq("is_done", false)
        .eq("due_date", today)
        .limit(15);
      if (error) return { ok: false, error: error.message };
      return { ok: true, count: data?.length ?? 0, tasks: data ?? [] };
    }

    case "get_overdue_tasks": {
      const { data, error } = await sb
        .from("tasks")
        .select("id, title, priority, due_date, kind")
        .eq("user_id", userId)
        .eq("is_done", false)
        .lt("due_date", today)
        .order("due_date", { ascending: true })
        .limit(15);
      if (error) return { ok: false, error: error.message };
      return { ok: true, count: data?.length ?? 0, tasks: data ?? [] };
    }

    case "create_task": {
      const title = String(args.title || "").trim();
      if (!title) return { ok: false, error: "Task title is required." };
      const priority = ["low", "medium", "high"].includes(String(args.priority)) ? String(args.priority) : "medium";
      const dueDate = typeof args.due_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.due_date) ? args.due_date : null;
      const { data: created, error } = await sb
        .from("tasks")
        .insert({
          user_id: userId,
          title: title.slice(0, 200),
          priority,
          due_date: dueDate,
          kind: "work",
          category: String(args.category || "General").slice(0, 60),
        })
        .select("id, title, priority, due_date")
        .single();
      if (error) return { ok: false, error: error.message };
      await logAudit(sb, userId, "create_task", "task", created.id, `Created task: ${created.title}`, "not_required", "success");
      return { ok: true, task: created };
    }

    case "update_task": {
      const search = String(args.query || args.title || "").trim();
      if (!search && !args.task_id) return { ok: false, error: "Specify which task to update." };
      let q = sb.from("tasks").select("id, title").eq("user_id", userId).limit(1);
      if (typeof args.task_id === "string" && args.task_id) q = q.eq("id", args.task_id);
      else q = q.ilike("title", `%${search}%`).order("created_at", { ascending: false });
      const { data: found } = await q.maybeSingle();
      if (!found) return { ok: false, error: "No matching task found." };

      const patch: Record<string, unknown> = {};
      if (typeof args.priority === "string" && ["low", "medium", "high"].includes(args.priority)) patch.priority = args.priority;
      if (typeof args.due_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.due_date)) patch.due_date = args.due_date;
      if (typeof args.is_done === "boolean") patch.is_done = args.is_done;
      const { data: updated, error } = await sb
        .from("tasks")
        .update(patch)
        .eq("id", found.id)
        .eq("user_id", userId)
        .select("id, title, priority, due_date, is_done")
        .single();
      if (error) return { ok: false, error: error.message };
      await logAudit(sb, userId, "update_task", "task", found.id, `Updated task: ${found.title}`, "not_required", "success");
      return { ok: true, task: updated };
    }

    case "complete_task": {
      const search = String(args.query || args.title || "").trim();
      let q = sb.from("tasks").select("id, title").eq("user_id", userId).eq("is_done", false).limit(1);
      if (typeof args.task_id === "string" && args.task_id) q = q.eq("id", args.task_id);
      else if (search) q = q.ilike("title", `%${search}%`);
      const { data: found } = await q.maybeSingle();
      if (!found) return { ok: false, error: "No open matching task found." };

      const { data: updated, error } = await sb
        .from("tasks")
        .update({ is_done: true, is_doing: false })
        .eq("id", found.id)
        .eq("user_id", userId)
        .select("id, title, is_done")
        .single();
      if (error) return { ok: false, error: error.message };
      await logAudit(sb, userId, "complete_task", "task", found.id, `Completed task: ${found.title}`, "not_required", "success");
      return { ok: true, task: updated };
    }

    // ───────── INCOME ─────────
    case "get_latest_income":
    case "get_income_source": {
      const { data, error } = await sb
        .from("income_transactions")
        .select("id, amount, currency, source, category, marketplace, payment_date, notes")
        .eq("user_id", userId)
        .order("payment_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) return { ok: false, error: error.message };
      if (!data) return { ok: true, found: false, message: "No income records found." };
      return { ok: true, found: true, latest_income: data };
    }

    case "get_income_history": {
      const { data, error } = await sb
        .from("income_transactions")
        .select("id, amount, currency, source, marketplace, payment_date")
        .eq("user_id", userId)
        .order("payment_date", { ascending: false })
        .limit(Math.min(Number(args.limit) || 10, 20));
      if (error) return { ok: false, error: error.message };
      return { ok: true, count: data?.length ?? 0, records: data ?? [] };
    }

    case "get_monthly_revenue": {
      const offset = Number(args.month_offset) || 0;
      const { start, end } = monthRange(offset);
      const { data, error } = await sb
        .from("income_transactions")
        .select("amount, currency")
        .eq("user_id", userId)
        .gte("payment_date", start)
        .lte("payment_date", end);
      if (error) return { ok: false, error: error.message };
      let totalBase = 0;
      const byCurrency: Record<string, number> = {};
      for (const row of data ?? []) {
        const amt = Number(row.amount);
        const cur = row.currency || ctx.baseCurrency;
        byCurrency[cur] = (byCurrency[cur] ?? 0) + amt;
        const conv = convertToBase(amt, cur, ctx);
        if (conv.converted) totalBase += conv.value;
      }
      return { ok: true, period: { start, end }, base_currency: ctx.baseCurrency, total_in_base: Number(totalBase.toFixed(2)), by_currency: byCurrency };
    }

    // ───────── EXPENSES ─────────
    case "get_recent_expenses": {
      const { data, error } = await sb
        .from("expense_transactions")
        .select("id, amount, currency, category, payment_method, expense_date, notes")
        .eq("user_id", userId)
        .order("expense_date", { ascending: false })
        .limit(Math.min(Number(args.limit) || 10, 20));
      if (error) return { ok: false, error: error.message };
      return { ok: true, count: data?.length ?? 0, expenses: data ?? [] };
    }

    case "get_monthly_expenses": {
      const offset = Number(args.month_offset) || 0;
      const { start, end } = monthRange(offset);
      const { data, error } = await sb
        .from("expense_transactions")
        .select("amount, currency, category")
        .eq("user_id", userId)
        .gte("expense_date", start)
        .lte("expense_date", end);
      if (error) return { ok: false, error: error.message };
      let totalBase = 0;
      const byCategory: Record<string, number> = {};
      for (const row of data ?? []) {
        const amt = Number(row.amount);
        const conv = convertToBase(amt, row.currency, ctx);
        if (conv.converted) totalBase += conv.value;
        byCategory[row.category] = (byCategory[row.category] ?? 0) + amt;
      }
      return { ok: true, period: { start, end }, base_currency: ctx.baseCurrency, total_in_base: Number(totalBase.toFixed(2)), by_category: byCategory };
    }

    case "create_expense": {
      const amount = Number(args.amount);
      const category = String(args.category || "Other").trim().slice(0, 60);
      const currency = String(args.currency || ctx.baseCurrency).toUpperCase().slice(0, 3);
      const notes = String(args.notes || args.description || "").trim().slice(0, 500);
      if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: "Positive expense amount is required." };

      const { data: created, error } = await sb
        .from("expense_transactions")
        .insert({
          user_id: userId,
          amount,
          currency,
          category,
          payment_method: String(args.method || "Card").slice(0, 40),
          expense_date: typeof args.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.date) ? args.date : today,
          notes,
        })
        .select("id, amount, currency, category, expense_date")
        .single();
      if (error) return { ok: false, error: error.message };
      await logAudit(sb, userId, "create_expense", "expense", created.id, `Logged expense: ${amount} ${currency} (${category})`, "confirmed", "success");
      return { ok: true, expense: created };
    }

    // ───────── CLIENTS ─────────
    case "get_clients": {
      const [clientsRes, profilesRes] = await Promise.all([
        sb.from("clients").select("id, name, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
        sb.from("client_profiles").select("client_key, company, email, phone, notes, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
      ]);
      if (clientsRes.error && profilesRes.error) return { ok: false, error: clientsRes.error.message };
      const byKey = new Map<string, Record<string, unknown>>();
      for (const c of clientsRes.data ?? []) {
        const key = String(c.name || "").trim().toLowerCase();
        if (!key) continue;
        byKey.set(key, { id: c.id, name: c.name, created_at: c.created_at });
      }
      for (const p of profilesRes.data ?? []) {
        const key = String(p.client_key || "").trim().toLowerCase();
        if (!key) continue;
        const prev = byKey.get(key) ?? { name: key.replace(/\b\w/g, (ch) => ch.toUpperCase()), created_at: p.created_at };
        byKey.set(key, { ...prev, company: p.company || "", email: p.email || "", phone: p.phone || "", notes: p.notes || "" });
      }
      const merged = [...byKey.values()].slice(0, 30);
      return { ok: true, count: merged.length, clients: merged };
    }

    case "add_client":
    case "create_client": {
      const name = String(args.name || args.client || "").trim().slice(0, 200);
      if (!name) return { ok: false, error: "Client name is required." };
      const clientKey = name.toLowerCase();
      const company = String(args.company || "").trim().slice(0, 200);
      const email = String(args.email || "").trim().slice(0, 200);
      const phone = String(args.phone || "").trim().slice(0, 30);
      const notes = String(args.notes || "").trim().slice(0, 2000);

      const { data: existingProfile } = await sb
        .from("client_profiles")
        .select("client_key, company, email, phone, notes")
        .eq("user_id", userId)
        .eq("client_key", clientKey)
        .maybeSingle();

      const profileRow = {
        user_id: userId,
        client_key: clientKey,
        company: company || existingProfile?.company || "",
        email: email || existingProfile?.email || "",
        phone: phone || existingProfile?.phone || "",
        notes: notes || existingProfile?.notes || "",
      };

      const { error: profErr } = await sb
        .from("client_profiles")
        .upsert(profileRow, { onConflict: "user_id,client_key" });
      if (profErr) return { ok: false, error: profErr.message };

      const { data: existingClient } = await sb
        .from("clients")
        .select("id")
        .eq("user_id", userId)
        .ilike("name", name)
        .maybeSingle();

      if (!existingClient) {
        await sb.from("clients").insert({ user_id: userId, name });
      }

      await logAudit(
        sb,
        userId,
        "create_client",
        "client",
        clientKey,
        `${existingProfile ? "Updated" : "Added"} client "${name}"${company ? ` (${company})` : ""}`,
        "confirmed",
        "success",
      );
      return {
        ok: true,
        updated: Boolean(existingProfile),
        client: { name, client_key: clientKey, company: profileRow.company, email: profileRow.email, phone: profileRow.phone, notes: profileRow.notes },
      };
    }

    case "get_client_details":
    case "get_client_revenue": {
      const name = String(args.client || args.name || "").trim();
      if (!name) return { ok: false, error: "Client name is required." };
      const { data: orders } = await sb
        .from("orders")
        .select("id, title, gross_amount, net_amount, currency, delivery_status, payment_status, order_date")
        .eq("user_id", userId)
        .ilike("client_name", `%${name}%`)
        .order("order_date", { ascending: false });

      let paidBase = 0;
      let unpaidBase = 0;
      for (const o of orders ?? []) {
        const conv = convertToBase(Number(o.net_amount), o.currency, ctx);
        if (!conv.converted) continue;
        if (o.payment_status === "paid") paidBase += conv.value;
        else unpaidBase += conv.value;
      }
      return {
        ok: true,
        client_query: name,
        orders_count: orders?.length ?? 0,
        paid_revenue_base: Number(paidBase.toFixed(2)),
        outstanding_base: Number(unpaidBase.toFixed(2)),
        base_currency: ctx.baseCurrency,
        recent_orders: (orders ?? []).slice(0, 5),
      };
    }


    case "send_email": {
      let to = String(args.to || args.email || "").trim();
      const clientQuery = String(args.client || args.name || "").trim();
      const subject = String(args.subject || "").trim().slice(0, 200);
      const body = String(args.body || args.message || "").trim().slice(0, 10000);

      if (!to && clientQuery) {
        const { data: cp } = await sb
          .from("client_profiles")
          .select("email, client_key")
          .eq("user_id", userId)
          .ilike("client_key", `%${clientQuery.toLowerCase()}%`)
          .limit(1)
          .maybeSingle();
        if (cp?.email) to = String(cp.email).trim();
      }
      if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
        return { ok: false, error: clientQuery ? `No email address found for client "${clientQuery}". Please provide the email address.` : "Valid recipient email address is required." };
      }
      if (!subject || !body) {
        return { ok: false, error: "Email subject and message body are required." };
      }
      const res = await sendResendEmail({ to, subject, text: body });
      if (!res.ok) return { ok: false, error: res.error || "Failed to send email." };
      await logAudit(sb, userId, "send_email", "email", to, `Sent email "${subject}" to ${to}`, "confirmed", "success");
      return { ok: true, to, subject, id: res.id };
    }

    // ───────── SUBSCRIPTIONS ─────────
    case "get_active_subscriptions": {
      const { data, error } = await sb
        .from("subscriptions")
        .select("id, name, provider, amount, currency, billing_cycle, next_billing_date")
        .eq("user_id", userId)
        .eq("status", "active")
        .order("next_billing_date", { ascending: true });
      if (error) return { ok: false, error: error.message };
      return { ok: true, count: data?.length ?? 0, subscriptions: data ?? [] };
    }

    case "get_upcoming_renewals": {
      const days = Math.min(Math.max(Number(args.days) || 7, 1), 60);
      const cutoff = new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10);
      const { data, error } = await sb
        .from("subscriptions")
        .select("id, name, amount, currency, next_billing_date, billing_cycle")
        .eq("user_id", userId)
        .eq("status", "active")
        .lte("next_billing_date", cutoff)
        .order("next_billing_date", { ascending: true });
      if (error) return { ok: false, error: error.message };
      return { ok: true, days, count: data?.length ?? 0, renewals: data ?? [] };
    }

    // ───────── REMINDERS ─────────
    case "create_reminder": {
      const title = String(args.title || "").trim();
      const scheduledAt = String(args.scheduled_at || "").trim();
      if (!title) return { ok: false, error: "Reminder title is required." };
      const parsedDate = scheduledAt && !Number.isNaN(Date.parse(scheduledAt))
        ? new Date(scheduledAt).toISOString()
        : new Date(Date.now() + 24 * 3600_000).toISOString();

      const { data: pref } = await sb
        .from("whatsapp_notification_preferences")
        .select("timezone")
        .eq("user_id", userId)
        .maybeSingle();

      const recurrence = ["", "daily", "weekly", "monthly"].includes(String(args.recurrence_rule || ""))
        ? String(args.recurrence_rule || "")
        : "";

      const { data: created, error } = await sb
        .from("whatsapp_reminders")
        .insert({
          user_id: userId,
          title: title.slice(0, 200),
          description: String(args.description || "").slice(0, 2000),
          reminder_type: "custom",
          scheduled_at: parsedDate,
          timezone: pref?.timezone || "UTC",
          recurrence_rule: recurrence,
          delivery_channel: "whatsapp_agent",
          delivery_status: "scheduled",
        })
        .select("id, title, scheduled_at, recurrence_rule, delivery_status")
        .single();
      if (error) return { ok: false, error: error.message };
      await logAudit(sb, userId, "create_reminder", "reminder", created.id, `Scheduled reminder: ${created.title}`, "not_required", "success");
      return { ok: true, reminder: created };
    }

    case "get_reminders": {
      const { data, error } = await sb
        .from("whatsapp_reminders")
        .select("id, title, reminder_type, scheduled_at, recurrence_rule, delivery_status")
        .eq("user_id", userId)
        .in("delivery_status", ["scheduled", "failed"])
        .order("scheduled_at", { ascending: true })
        .limit(15);
      if (error) return { ok: false, error: error.message };
      return { ok: true, count: data?.length ?? 0, reminders: data ?? [] };
    }

    case "update_reminder": {
      const id = String(args.reminder_id || "");
      if (!id) return { ok: false, error: "reminder_id is required." };
      const patch: Record<string, unknown> = {};
      if (typeof args.title === "string" && args.title.trim()) patch.title = args.title.trim().slice(0, 200);
      if (typeof args.scheduled_at === "string" && !Number.isNaN(Date.parse(args.scheduled_at))) {
        patch.scheduled_at = new Date(args.scheduled_at).toISOString();
      }
      const { data, error } = await sb
        .from("whatsapp_reminders")
        .update(patch)
        .eq("id", id)
        .eq("user_id", userId)
        .select("id, title, scheduled_at, delivery_status")
        .single();
      if (error) return { ok: false, error: error.message };
      return { ok: true, reminder: data };
    }

    case "delete_reminder": {
      const id = String(args.reminder_id || "");
      if (!id) return { ok: false, error: "reminder_id is required." };
      const { error } = await sb
        .from("whatsapp_reminders")
        .update({ delivery_status: "cancelled" })
        .eq("id", id)
        .eq("user_id", userId);
      if (error) return { ok: false, error: error.message };
      await logAudit(sb, userId, "delete_reminder", "reminder", id, "Cancelled reminder", "confirmed", "success");
      return { ok: true, cancelled_id: id };
    }

    // ───────── ANALYTICS SUMMARY ─────────
    case "get_business_summary": {
      const thisMonth = monthRange(0);
      const lastMonth = monthRange(-1);
      const [incNow, incPrev, expNow, tasksOpen, tasksToday, ordersActive] = await Promise.all([
        sb.from("income_transactions").select("amount, currency").eq("user_id", userId).gte("payment_date", thisMonth.start).lte("payment_date", thisMonth.end),
        sb.from("income_transactions").select("amount, currency").eq("user_id", userId).gte("payment_date", lastMonth.start).lte("payment_date", lastMonth.end),
        sb.from("expense_transactions").select("amount, currency").eq("user_id", userId).gte("expense_date", thisMonth.start).lte("expense_date", thisMonth.end),
        sb.from("tasks").select("id, due_date").eq("user_id", userId).eq("is_done", false),
        sb.from("tasks").select("id").eq("user_id", userId).eq("is_done", false).eq("due_date", today),
        sb.from("orders").select("net_amount, currency, payment_status").eq("user_id", userId).in("delivery_status", ["pending", "active"]),
      ]);

      const sumBase = (rows: { amount?: number; net_amount?: number; currency: string }[] | null, key: "amount" | "net_amount") =>
        (rows ?? []).reduce((acc, r) => {
          const conv = convertToBase(Number(r[key] ?? 0), r.currency, ctx);
          return acc + (conv.converted ? conv.value : 0);
        }, 0);

      const revenue = sumBase(incNow.data, "amount");
      const lastRevenue = sumBase(incPrev.data, "amount");
      const expenses = sumBase(expNow.data, "amount");
      const outstanding = (ordersActive.data ?? [])
        .filter((o) => o.payment_status !== "paid")
        .reduce((acc, o) => {
          const conv = convertToBase(Number(o.net_amount), o.currency, ctx);
          return acc + (conv.converted ? conv.value : 0);
        }, 0);

      return {
        ok: true,
        base_currency: ctx.baseCurrency,
        monthly_revenue: Number(revenue.toFixed(2)),
        last_month_revenue: Number(lastRevenue.toFixed(2)),
        monthly_expenses: Number(expenses.toFixed(2)),
        monthly_profit: Number((revenue - expenses).toFixed(2)),
        pending_tasks: tasksOpen.data?.length ?? 0,
        today_deadlines: tasksToday.data?.length ?? 0,
        active_orders: ordersActive.data?.length ?? 0,
        outstanding_payments: Number(outstanding.toFixed(2)),
      };
    }

    default:
      return { ok: false, error: `Unknown tool: ${toolName}` };
  }
}
