import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge, Card } from "@/components/ui/primitives";
import { cloudEnabled, supabase } from "@/lib/supabase";
import { useStore } from "@/store/store";

export interface Access { allOrders: boolean; allTasks: boolean; orderIds: string[]; taskIds: string[] }
export const noAccess: Access = { allOrders: false, allTasks: false, orderIds: [], taskIds: [] };

export function accessLabel(a: Access) {
  const o = a.allOrders ? "All orders" : a.orderIds.length ? `${a.orderIds.length} order(s)` : "";
  const t = a.allTasks ? "All work tasks" : a.taskIds.length ? `${a.taskIds.length} task(s)` : "";
  return [o, t].filter(Boolean).join(" · ") || "Nothing shared";
}

export function AccessPicker({ value, onChange }: { value: Access; onChange: (a: Access) => void }) {
  const { data } = useStore();
  const group = (label: string, allKey: "allOrders" | "allTasks", idsKey: "orderIds" | "taskIds", items: { id: string; title: string }[]) => (
    <div className="rounded-xl border border-border p-3 text-sm">
      <label className="flex items-center gap-2 font-medium">
        <input type="checkbox" checked={value[allKey]} onChange={(e) => onChange({ ...value, [allKey]: e.target.checked })} />
        {label}
      </label>
      {!value[allKey] && (
        <div className="mt-2 max-h-32 space-y-1 overflow-y-auto">
          {items.length === 0 && <p className="text-xs text-subtle">Nothing to select yet.</p>}
          {items.map((i) => (
            <label key={i.id} className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={value[idsKey].includes(i.id)}
                onChange={(e) => onChange({ ...value, [idsKey]: e.target.checked ? [...value[idsKey], i.id] : value[idsKey].filter((x) => x !== i.id) })}
              />
              {i.title}
            </label>
          ))}
        </div>
      )}
    </div>
  );
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-subtle">What should they see?</p>
      {group("All orders", "allOrders", "orderIds", data.orders)}
      {group("All work tasks", "allTasks", "taskIds", data.tasks)}
    </div>
  );
}

interface Item { id: string; title: string; client?: string; due?: string; done: boolean; amount?: number; currency?: string }
interface Shared { membershipId: string; role: string; workspaceName: string; orders: Item[]; tasks: Item[] }

export function SharedWithMe({ only }: { only?: "order" | "task" }) {
  const [list, setList] = useState<Shared[]>([]);
  const load = useCallback(async () => {
    if (!cloudEnabled || !supabase) return;
    const { data, error } = await supabase.rpc("get_shared_with_me");
    if (!error && data) setList(data as Shared[]);
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function toggle(m: Shared, kind: "order" | "task", item: Item) {
    const { data, error } = await supabase!.rpc("set_shared_item_done", { p_membership: m.membershipId, p_kind: kind, p_id: item.id, p_done: !item.done });
    if (error || !data) toast.error("You don't have permission to update this.");
    await load();
  }

  return (
    <>
      {list.filter((m) => !only || (only === "order" ? m.orders : m.tasks).length > 0).map((m) => (
        <Card key={m.membershipId} className="space-y-2 p-4">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold">{only ? `Shared ${only}s from` : "Shared with me:"} {m.workspaceName}</h2>
            <Badge tone="primary">{m.role}</Badge>
          </div>
          {!only && m.orders.length + m.tasks.length === 0 && <p className="text-xs text-subtle">Nothing has been shared yet.</p>}
          {(only ? [only] : (["order", "task"] as const)).flatMap((kind) =>
            (kind === "order" ? m.orders : m.tasks).map((i) => (
              <label key={i.id} className="flex items-center gap-2 border-t border-border/60 pt-2 text-sm">
                <input type="checkbox" checked={i.done} disabled={m.role === "viewer"} onChange={() => void toggle(m, kind, i)} />
                {!only && <Badge tone="muted">{kind}</Badge>}
                <span className="flex-1">{i.title}{i.client ? ` — ${i.client}` : ""}</span>
                {i.amount != null && <span className="text-xs">{i.currency} {i.amount}</span>}
                {i.due && <span className="text-xs text-subtle">{i.due}</span>}
              </label>
            )),
          )}
        </Card>
      ))}
    </>
  );
}
