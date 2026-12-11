export type RecType = "order" | "income" | "expense" | "subscription" | "task" | "note" | "client" | "email" | "order_update";
export type Fields = Record<string, string | number | boolean | undefined>;
export interface Proposed {
  id: string; type: RecType; summary: string; fields: Fields; assumed: string[]; missing: string[]; ambiguity?: string;
  status: "pending" | "saved" | "cancelled"; candidates?: { id: string; label: string }[]; existingId?: string;
}
export interface QueryResult { label: string; value: number; kind: "money" | "count"; currency: string }
export interface ChatMsg { id: string; role: "user" | "assistant"; text: string; proposals?: Proposed[]; queries?: QueryResult[]; error?: string; retry?: string; voice?: boolean; ts?: number }
export interface AIResponse { reply: string; records: { type: RecType; summary: string; fields: Fields; missing: string[]; ambiguity?: string }[]; queries: { metric: string; period: string }[] }
