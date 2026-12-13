import { addMonths, addWeeks, addYears, format, parseISO } from "date-fns";
import type { Cycle, Order } from "@/store/types";
import type { Retainer } from "./workspaceExtras";

export const advanceCycle = (iso: string, c: Cycle): string =>
  format(
    {
      weekly: addWeeks,
      monthly: addMonths,
      quarterly: (d: Date, n: number) => addMonths(d, 3 * n),
      yearly: addYears,
    }[c](parseISO(iso), 1),
    "yyyy-MM-dd",
  );

export interface DueRetainerItem {
  dueDate: string;
  procKey: string;
}

export function collectDueRetainerOrders(
  retainer: Retainer,
  existingOrders: Pick<Order, "notes" | "dueDate" | "delivery">[],
  processedMap: Record<string, string>,
  today: string,
  maxCatchUp = 24,
): { toCreate: DueRetainerItem[]; nextDate: string } {
  if (retainer.status !== "active" || !retainer.autoCreateOrder || retainer.nextDate > today) {
    return { toCreate: [], nextDate: retainer.nextDate };
  }

  const toCreate: DueRetainerItem[] = [];
  let cursor = retainer.nextDate;
  let guard = 0;

  while (cursor <= today && guard < maxCatchUp) {
    const procKey = `${retainer.id}:${cursor}`;
    const alreadyExists =
      processedMap[procKey] === "1" ||
      existingOrders.some(
        (o) =>
          o.delivery !== "cancelled" &&
          o.notes?.includes(`Retainer ID: ${retainer.id}`) &&
          o.dueDate === cursor,
      );

    if (!alreadyExists) {
      toCreate.push({ dueDate: cursor, procKey });
    }
    cursor = advanceCycle(cursor, retainer.cycle);
    guard++;
  }

  return { toCreate, nextDate: cursor };
}
