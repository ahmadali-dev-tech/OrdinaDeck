import type { Collection, Data, Settings } from "@/store/types";

export interface ParsedBackup {
  data: Partial<Data>;
  counts: Record<Collection, number>;
  total: number;
}

const COLLECTIONS: Collection[] = ["orders", "income", "expenses", "subscriptions", "tasks", "notes"];

export function parseBackupJson(rawText: string): ParsedBackup {
  const parsed = JSON.parse(rawText);
  const candidate = parsed?.data && typeof parsed.data === "object" ? parsed.data : parsed;
  if (!candidate || typeof candidate !== "object") {
    throw new Error("Invalid backup file format.");
  }

  const counts = {} as Record<Collection, number>;
  let total = 0;
  for (const col of COLLECTIONS) {
    const arr = Array.isArray(candidate[col]) ? candidate[col] : [];
    counts[col] = arr.length;
    total += arr.length;
  }

  if (total === 0 && !candidate.settings) {
    throw new Error("No OrdinaDeck records found in this JSON file.");
  }

  return { data: candidate as Partial<Data>, counts, total };
}

export function importBackupIntoStore(
  backup: ParsedBackup,
  add: <C extends Collection>(c: C, item: Omit<Data[C][number], "id">) => string,
  setSettings: (p: Partial<Settings>) => void
): number {
  let imported = 0;

  if (Array.isArray(backup.data.income)) {
    for (const item of backup.data.income) {
      const { id: _id, ...rest } = item as Data["income"][number];
      add("income", rest as Omit<Data["income"][number], "id">);
      imported++;
    }
  }
  if (Array.isArray(backup.data.expenses)) {
    for (const item of backup.data.expenses) {
      const { id: _id, ...rest } = item as Data["expenses"][number];
      add("expenses", rest as Omit<Data["expenses"][number], "id">);
      imported++;
    }
  }
  if (Array.isArray(backup.data.orders)) {
    for (const item of backup.data.orders) {
      const { id: _id, incomeId: _inc, ...rest } = item as Data["orders"][number];
      add("orders", rest as Omit<Data["orders"][number], "id">);
      imported++;
    }
  }
  if (Array.isArray(backup.data.subscriptions)) {
    for (const item of backup.data.subscriptions) {
      const { id: _id, ...rest } = item as Data["subscriptions"][number];
      add("subscriptions", rest as Omit<Data["subscriptions"][number], "id">);
      imported++;
    }
  }
  if (Array.isArray(backup.data.tasks)) {
    for (const item of backup.data.tasks) {
      const { id: _id, ...rest } = item as Data["tasks"][number];
      add("tasks", rest as Omit<Data["tasks"][number], "id">);
      imported++;
    }
  }
  if (Array.isArray(backup.data.notes)) {
    for (const item of backup.data.notes) {
      const { id: _id, ...rest } = item as Data["notes"][number];
      add("notes", rest as Omit<Data["notes"][number], "id">);
      imported++;
    }
  }
  if (backup.data.settings && typeof backup.data.settings === "object") {
    setSettings(backup.data.settings);
  }

  return imported;
}
