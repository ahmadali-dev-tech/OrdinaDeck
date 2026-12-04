import type { Task } from "@/store/types";

export type EventTypeOption = { key: string; label: string };

export function taskEventType(task: Pick<Task, "eventType" | "category">): string {
  return task.eventType?.trim() || task.category.trim();
}

export function eventTypeKey(value: string): string {
  return value.trim().toLowerCase();
}

export function getEventTypeOptions(tasks: readonly Pick<Task, "eventType" | "category">[]): EventTypeOption[] {
  const options = new Map<string, EventTypeOption>();
  for (const task of tasks) {
    const label = taskEventType(task);
    const key = eventTypeKey(label);
    if (key && !options.has(key)) options.set(key, { key, label });
  }
  return [...options.values()].sort((a, b) => a.label.localeCompare(b.label));
}
