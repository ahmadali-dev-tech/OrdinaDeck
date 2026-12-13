/** True when Postgres rejected an order insert because the same retainer period already exists (created on another device). */
export function isRetainerDuplicateError(e: { code?: string; message?: string; details?: string } | null | undefined): boolean {
  if (!e) return false;
  const text = `${e.message ?? ""} ${e.details ?? ""}`;
  return e.code === "23505" && text.includes("orders_retainer_due_uidx");
}
