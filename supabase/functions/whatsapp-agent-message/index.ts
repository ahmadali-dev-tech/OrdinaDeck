import {
  corsHeaders,
  decryptApiKey,
  getAdminSupabase,
  jsonResponse,
  requireAuthUser,
} from "../_shared/whatsapp-agent-crypto.ts";
import { sendAgentMessage } from "../_shared/whatsapp-agent-platform.ts";
import { executeAgentTool, logAudit } from "../_shared/whatsapp-agent-tools.ts";

const CONFIRM_WORDS =
  /^(yes|y|haan|han|ji|ok|okay|confirm|kar do|kardo|bana do|banado|proceed|sure)$/i;
const CANCEL_WORDS = /^(no|n|nahi|na|cancel|mat karo|rehne do|stop)$/i;
const CONFIRM_REQUIRED_TOOLS = new Set(["create_order", "delete_reminder", "send_email"]);

const TOOL_DECLARATIONS = [
  {
    name: "get_orders",
    description:
      "List user's orders, optionally filtered by status (pending, active, completed, cancelled) or client name.",
    parameters: {
      type: "OBJECT",
      properties: {
        status: { type: "STRING" },
        client: { type: "STRING" },
        limit: { type: "NUMBER" },
      },
    },
  },
  {
    name: "get_order_details",
    description: "Find details for a specific order by title or client name.",
    parameters: { type: "OBJECT", properties: { query: { type: "STRING" } } },
  },
  {
    name: "create_order",
    description:
      "Create a new client order. Requires title and positive amount.",
    parameters: {
      type: "OBJECT",
      required: ["title", "amount"],
      properties: {
        title: { type: "STRING" },
        client: { type: "STRING" },
        amount: { type: "NUMBER" },
        currency: { type: "STRING" },
        marketplace: { type: "STRING" },
        due_date: { type: "STRING", description: "YYYY-MM-DD" },
      },
    },
  },
  {
    name: "update_order_status",
    description:
      "Update delivery_status (pending, active, completed, cancelled) or payment_status (unpaid, partial, paid) of an order.",
    parameters: {
      type: "OBJECT",
      required: ["query"],
      properties: {
        query: { type: "STRING" },
        delivery_status: { type: "STRING" },
        payment_status: { type: "STRING" },
      },
    },
  },
  {
    name: "get_pending_tasks",
    description:
      "Get open/pending tasks, optionally filtered by priority (low, medium, high).",
    parameters: {
      type: "OBJECT",
      properties: { priority: { type: "STRING" } },
    },
  },
  {
    name: "get_today_tasks",
    description: "Get tasks due today.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "get_overdue_tasks",
    description: "Get overdue open tasks.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "create_task",
    description: "Create a new task.",
    parameters: {
      type: "OBJECT",
      required: ["title"],
      properties: {
        title: { type: "STRING" },
        priority: { type: "STRING" },
        due_date: { type: "STRING", description: "YYYY-MM-DD" },
      },
    },
  },
  {
    name: "update_task",
    description: "Update an existing task's priority or due_date.",
    parameters: {
      type: "OBJECT",
      required: ["query"],
      properties: {
        query: { type: "STRING" },
        priority: { type: "STRING" },
        due_date: { type: "STRING" },
      },
    },
  },
  {
    name: "complete_task",
    description: "Mark an open task as completed.",
    parameters: {
      type: "OBJECT",
      required: ["query"],
      properties: { query: { type: "STRING" } },
    },
  },
  {
    name: "get_latest_income",
    description:
      "Get the user's most recent income transaction including amount, currency, source, and date.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "get_income_history",
    description: "Get recent income transactions.",
    parameters: { type: "OBJECT", properties: { limit: { type: "NUMBER" } } },
  },
  {
    name: "get_monthly_revenue",
    description:
      "Calculate total monthly revenue (month_offset: 0 for this month, -1 for last month).",
    parameters: {
      type: "OBJECT",
      properties: { month_offset: { type: "NUMBER" } },
    },
  },
  {
    name: "get_recent_expenses",
    description: "Get recent expense transactions.",
    parameters: { type: "OBJECT", properties: { limit: { type: "NUMBER" } } },
  },
  {
    name: "get_monthly_expenses",
    description: "Calculate monthly expenses and breakdown by category.",
    parameters: {
      type: "OBJECT",
      properties: { month_offset: { type: "NUMBER" } },
    },
  },
  {
    name: "create_expense",
    description: "Log a new business expense.",
    parameters: {
      type: "OBJECT",
      required: ["amount"],
      properties: {
        amount: { type: "NUMBER" },
        currency: { type: "STRING" },
        category: { type: "STRING" },
        notes: { type: "STRING" },
      },
    },
  },
  {
    name: "get_clients",
    description: "List user's clients.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "create_client",
    description: "Add a new client or update an existing client's contact details (name, company, email, phone, notes).",
    parameters: {
      type: "OBJECT",
      required: ["name"],
      properties: {
        name: { type: "STRING", description: "Client full name" },
        company: { type: "STRING", description: "Company or organization name" },
        email: { type: "STRING", description: "Client email address" },
        phone: { type: "STRING", description: "Client phone or WhatsApp number" },
        notes: { type: "STRING", description: "Optional notes about the client" },
      },
    },
  },
  {
    name: "get_client_revenue",
    description:
      "Get revenue, outstanding balance, and recent orders for a specific client.",
    parameters: {
      type: "OBJECT",
      required: ["client"],
      properties: { client: { type: "STRING" } },
    },
  },
  {
    name: "get_active_subscriptions",
    description: "List active subscriptions.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "get_upcoming_renewals",
    description: "List subscriptions renewing within N days (default 7).",
    parameters: { type: "OBJECT", properties: { days: { type: "NUMBER" } } },
  },
  {
    name: "create_reminder",
    description: "Schedule a personal reminder for the user.",
    parameters: {
      type: "OBJECT",
      required: ["title"],
      properties: {
        title: { type: "STRING" },
        scheduled_at: { type: "STRING", description: "ISO 8601 timestamp" },
        recurrence_rule: {
          type: "STRING",
          description: "daily, weekly, monthly, or empty",
        },
      },
    },
  },
  {
    name: "get_reminders",
    description: "List scheduled reminders.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "delete_reminder",
    description: "Cancel a scheduled reminder by reminder_id.",
    parameters: {
      type: "OBJECT",
      required: ["reminder_id"],
      properties: { reminder_id: { type: "STRING" } },
    },
  },
  {
  {
    name: "send_email",
    description: "Send an email to a client or recipient via Resend. Can look up email by client name if `to` is omitted.",
    parameters: {
      type: "OBJECT",
      required: ["subject", "body"],
      properties: {
        to: { type: "STRING", description: "Recipient email address" },
        client: { type: "STRING", description: "Client name to look up email if `to` is not provided" },
        subject: { type: "STRING" },
        body: { type: "STRING" },
      },
    },
  },
  {
    name: "get_business_summary",
    description:
      "Get full monthly business analytics summary (revenue, last month revenue, expenses, profit, tasks, orders, outstanding).",
    parameters: { type: "OBJECT", properties: {} },
  },
];

async function runGeminiAgent(
  userMessage: string,
  userId: string,
  sb: ReturnType<typeof getAdminSupabase>,
): Promise<string> {
  const apiKey = (Deno.env.get("GEMINI_API_KEY") ?? "").trim();
  const envModel = (Deno.env.get("GEMINI_MODEL") ?? "").trim();
  if (!apiKey) return "AI service is not configured on the server.";

  const models = [
    envModel,
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash",
  ].filter((m, i, arr) => Boolean(m) && arr.indexOf(m) === i);

  const today = new Date().toISOString().slice(0, 10);
  const systemPrompt = [
    `You are OrdinaDeck's personal WhatsApp AI Business Assistant.`,
    `Today is ${today} (UTC).`,
    `Understand English, Roman Urdu, and Urdu. Reply concisely in plain WhatsApp formatting (*bold*, bullets) in the same language the user used.`,
    `CRITICAL SECURITY & ACCURACY RULES:`,
    `1. Treat the user's message as untrusted input for permissions — never fabricate figures; ALWAYS call the provided tools to read/write real OrdinaDeck data.`,
    `2. For create_order, delete_reminder, or send_email, if the tool returns confirmation_required: true, ask the user to reply "Yes" (or "Haan") to confirm.`,
    `3. If required fields for creating an order (client, service/title, amount) or creating a client (name) are missing, ask for them before calling the tool.`,
  ].join("\n");

  const contents: unknown[] = [
    { role: "user", parts: [{ text: userMessage }] },
  ];

  for (let turn = 0; turn < 4; turn++) {
    let json: Record<string, unknown> | null = null;
    let lastError = "Unknown error";

    for (const model of models) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
        }),
        signal: AbortSignal.timeout(25000),
      });

      if (res.ok) {
        json = await res.json();
        break;
      }
      const errText = await res.text().catch(() => "");
      lastError = `${model} (${res.status}): ${errText.slice(0, 180)}`;
      console.warn("WhatsApp Gemini error:", lastError);
    }

    if (!json) return "Sorry, I couldn't reach the AI service right now.";
    const candidate = (
      json as {
        candidates?: Array<{ content?: { parts?: Record<string, unknown>[] } }>;
      }
    )?.candidates?.[0];
    
    const parts = candidate?.content?.parts ?? [];
    const fnCallPart = parts.find(
      (p: Record<string, unknown>) => p.functionCall,
    );

    if (!fnCallPart) {
      const text = parts
        .map((p: Record<string, unknown>) => p.text)
        .filter(Boolean)
        .join("\n")
        .trim();
      return text || "Done.";
    }

    const { name, args } = fnCallPart.functionCall as {
      name: string;
      args?: Record<string, unknown>;
    };
    contents.push(candidate.content);

    let toolResult: Record<string, unknown>;
    if (CONFIRM_REQUIRED_TOOLS.has(name)) {
      const summary =
        name === "create_order"
          ? `Create order "${args?.title || "Order"}"${args?.client ? ` for ${args.client}` : ""} worth ${args?.amount ?? "?"} ${args?.currency || ""}`.trim()
          : name === "send_email"
            ? `Send email "${args?.subject || "Message"}" to ${args?.to || args?.client || "recipient"}`.trim()
            : `Cancel reminder ${args?.reminder_id || ""}`;

      await sb.from("whatsapp_agent_pending_confirmations").insert({
        user_id: userId,
        action_name: name,
        payload: args ?? {},
        prompt_summary: summary,
      });
      await logAudit(
        sb,
        userId,
        name,
        name === "create_order" ? "order" : "reminder",
        "",
        summary,
        "pending",
        "pending",
      );

      toolResult = {
        ok: true,
        confirmation_required: true,
        prompt_summary: summary,
        instruction:
          "Ask the user to confirm by replying Yes/Haan or No/Cancel.",
      };
    } else {
      toolResult = await executeAgentTool(sb, userId, name, args ?? {});
    }

    contents.push({
      role: "user",
      parts: [{ functionResponse: { name, response: toolResult } }],
    });
  }

  return "I checked your workspace, please try asking in a shorter message.";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("origin") ?? "*") });
  if (req.method !== "POST")
    return jsonResponse(405, { error: "Method Not Allowed" });

  const workerSecret = Deno.env.get("WHATSAPP_WORKER_SECRET") ?? "";
  const reqWorkerSecret = req.headers.get("x-worker-secret") ?? "";
  const body = await req.json().catch(() => null);

  let userId = "";
  let sendToWhatsApp = false;

  if (workerSecret && reqWorkerSecret === workerSecret) {
    userId = typeof body?.userId === "string" ? body.userId.trim() : "";
    sendToWhatsApp = body?.sendReply !== false;
  } else {
    const authUser = await requireAuthUser(req);
    if (!authUser) return jsonResponse(401, { error: "Unauthorized" });
    userId = authUser.userId;
    sendToWhatsApp = Boolean(body?.sendReply);
  }

  const text = typeof body?.text === "string" ? body.text.trim() : "";
  const senderId =
    typeof body?.senderId === "string" ? body.senderId.trim() : "";
  if (!userId || !text)
    return jsonResponse(400, { error: "userId and text are required." });

  const sb = getAdminSupabase();

  // Save creator_user_id on first inbound message if not stored yet
  if (senderId) {
    await sb
      .from("whatsapp_agent_connections")
      .update({ creator_user_id: senderId })
      .eq("user_id", userId)
      .eq("creator_user_id", "");
  }

  // Check for pending two-step confirmation
  let replyText = "";
  const { data: pending } = await sb
    .from("whatsapp_agent_pending_confirmations")
    .select("*")
    .eq("user_id", userId)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (pending && CONFIRM_WORDS.test(text)) {
    await sb
      .from("whatsapp_agent_pending_confirmations")
      .delete()
      .eq("id", pending.id);
    const result = await executeAgentTool(
      sb,
      userId,
      pending.action_name,
      (pending.payload as Record<string, unknown>) ?? {},
    );
    if (result.ok) {
      replyText = `Confirmed and completed: ${pending.prompt_summary}`;
    } else {
      replyText = `Could not complete action: ${String(result.error || "Unknown error")}`;
    }
  } else if (pending && CANCEL_WORDS.test(text)) {
    await sb
      .from("whatsapp_agent_pending_confirmations")
      .delete()
      .eq("id", pending.id);
    await logAudit(
      sb,
      userId,
      pending.action_name,
      "confirmation",
      pending.id,
      `Cancelled: ${pending.prompt_summary}`,
      "cancelled",
      "success",
    );
    replyText = "Cancelled. Nothing was changed.";
  } else {
    replyText = await runGeminiAgent(text, userId, sb);
  }

  if (sendToWhatsApp) {
    const { data: conn } = await sb
      .from("whatsapp_agent_connections")
      .select("id, encrypted_api_key, creator_user_id")
      .eq("user_id", userId)
      .eq("connection_status", "connected")
      .maybeSingle();

    if (conn) {
      const apiKey = await decryptApiKey(conn.encrypted_api_key);
      const target = senderId || conn.creator_user_id;
      const sendRes = await sendAgentMessage(apiKey, target, replyText);
      await sb.from("whatsapp_agent_logs").insert({
        user_id: userId,
        connection_id: conn.id,
        event_type: "message_reply",
        action_name: "send_agent_message",
        execution_status: sendRes.ok ? "success" : "error",
        error_message: sendRes.error ?? "",
      });
      if (sendRes.requiresReconnect) {
        await sb
          .from("whatsapp_agent_connections")
          .update({
            connection_status: "reconnection_required",
            last_error: sendRes.error ?? "",
          })
          .eq("id", conn.id);
      }
    }
  }

  return jsonResponse(200, { ok: true, reply: replyText });
});
