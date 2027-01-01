import { askAI, buildContext } from "@/ai/api";
import { parseMessageToDraft, type ParsedMessageDraft } from "@/lib/smartAI";
import type { Data } from "@/store/types";

export interface ExtractResult {
  draft: ParsedMessageDraft;
  usedAI: boolean;
  /** Something the AI wants the user to double-check. */
  note?: string;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Reads a message with the AI (handles Urdu, Roman Urdu and Hinglish), falling back to the built-in rules. */
export async function extractDraft(text: string, settings: Data["settings"], source: "text" | "voice"): Promise<ExtractResult> {
  const rules = parseMessageToDraft(text, settings);
  // The AI endpoint accepts at most 4000 characters per message.
  if (text.length > 3900) return { draft: rules, usedAI: false, note: "This message is too long for AI reading, so check every field." };
  try {
    const marketplaces = settings.marketplaces.map((m) => m.name);
    const res = await askAI(
      [{ role: "user", content: `Turn this client message into one order or task for me to review. Do not send or update anything.\n\n${text}` }],
      buildContext(settings.currency, marketplaces, source),
    );
    const found = res.records.filter((r) => r.type === "order" || r.type === "task");
    const rec = found[0];
    if (!rec) return { draft: rules, usedAI: false };
    const f = rec.fields;
    const amount = Number(f.amount) || rules.amount;
    // The AI has no "lead" type, so an enquiry with no price stays a lead.
    const intent = rules.intent === "lead" && !amount ? "lead" : rec.type === "task" ? "task" : "order";
    const draft: ParsedMessageDraft = {
      ...rules,
      intent,
      title: str(f.title) || rules.title,
      client: str(f.client) || rules.client,
      amount,
      currency: str(f.currency) || rules.currency,
      marketplace: str(f.marketplace) || rules.marketplace,
      dueDate: str(f.dueDate) || str(f.due) || rules.dueDate,
      priority: (str(f.priority) as ParsedMessageDraft["priority"]) || rules.priority,
      notes: str(f.description) || rules.notes,
    };
    const note = [rec.ambiguity, found.length > 1 ? `The message mentions ${found.length} jobs. Only the first is shown.` : ""].filter(Boolean).join(" ");
    return { draft, usedAI: true, note: note || undefined };
  } catch {
    return { draft: rules, usedAI: false };
  }
}
