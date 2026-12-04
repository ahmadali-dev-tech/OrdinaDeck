export type Delivery = "pending" | "active" | "completed" | "cancelled";
export type Payment = "unpaid" | "partial" | "paid";
export interface Order {
  id: string; title: string; client: string; marketplace: string; description: string;
  gross: number; currency: string; feePct: number; fee: number; net: number;
  orderDate: string; dueDate?: string; delivery: Delivery; payment: Payment; notes: string; incomeId?: string;
}
export interface Income { id: string; amount: number; currency: string; source: string; category: string; marketplace: string; date: string; notes: string }
export interface Expense { id: string; amount: number; currency: string; category: string; method: string; date: string; notes: string; recurring: boolean; cycle?: Cycle }
export type Cycle = "weekly" | "monthly" | "quarterly" | "yearly";
export interface Subscription { id: string; name: string; provider: string; amount: number; currency: string; cycle: Cycle; nextBilling: string; status: "active" | "cancelled"; category: string; reminderDays?: number }
export interface Task { id: string; title: string; kind: "personal" | "work"; due?: string; priority: "low" | "medium" | "high"; category: string; eventType?: string; done: boolean; doing?: boolean; reminder?: string; reminded?: boolean; createdAt: string }
export interface Note { id: string; title: string; body: string; pinned: boolean; category: string; createdAt: string; updatedAt: string }
export interface Marketplace { name: string; feePct: number }
export interface Settings { name: string; currency: string; dark: boolean; marketplaces: Marketplace[]; voiceLang: string }
export interface Data {
  orders: Order[]; income: Income[]; expenses: Expense[]; subscriptions: Subscription[];
  tasks: Task[]; notes: Note[]; settings: Settings;
}
export type Collection = Exclude<keyof Data, "settings">;
