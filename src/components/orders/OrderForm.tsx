import { useMemo } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { format } from "date-fns";
import { Badge, Button, Input, Segmented } from "@/components/ui/primitives";
import { sel, ta } from "@/components/ui/form";
import { CURRENCIES, calcFee } from "@/lib/fees";
import { cn, money } from "@/lib/utils";
import { useStore } from "@/store/store";
import { useExtras } from "@/lib/workspaceExtras";
import type { Order } from "@/store/types";
import { modalActions } from "@/components/ui/dialog";

export const orderSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(120),
  client: z.string().trim().max(120),
  marketplace: z.string().min(1, "Choose a marketplace"),
  description: z.string().max(2000),
  gross: z.coerce.number({ invalid_type_error: "Enter an amount" }).positive("Must be greater than 0").max(100000000),
  currency: z.string().length(3),
  feePct: z.coerce.number({ invalid_type_error: "Enter a percentage" }).min(0, "Min 0").max(100, "Max 100"),
  orderDate: z.string().min(1, "Required"),
  dueDate: z.string().optional(),
  delivery: z.enum(["pending", "active", "completed", "cancelled"]),
  payment: z.enum(["unpaid", "partial", "paid"]),
  notes: z.string().max(2000),
}).refine((v) => !v.dueDate || v.dueDate >= v.orderDate, { message: "Due date can't be before the order date", path: ["dueDate"] });
export type OrderValues = z.infer<typeof orderSchema>;

const field = "space-y-1.5";
const lbl = "block text-xs font-medium text-subtle";
const Err = ({ m }: { m?: string }) => (m ? <p className="text-xs text-danger" role="alert">{m}</p> : null);

export function OrderForm({ initial, defaultClient, onSubmit, onCancel }: { initial?: Order; defaultClient?: string; onSubmit: (v: OrderValues) => void; onCancel: () => void }) {
  const { data } = useStore();
  const { extras } = useExtras();
  const clientSuggestions = useMemo(() => {
    const map = new Map<string, string>();
    data.orders.forEach((o) => {
      const n = o.client?.trim();
      if (n && !map.has(n.toLowerCase())) map.set(n.toLowerCase(), n);
    });
    data.income.forEach((i) => {
      const n = i.source?.trim();
      if (n && !map.has(n.toLowerCase())) map.set(n.toLowerCase(), n);
    });
    Object.entries(extras.clientProfiles).forEach(([k, p]) => {
      const key = k.trim().toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, p.name?.trim() || key.replace(/\b\w/g, (ch) => ch.toUpperCase()));
      }
    });
    return [...map.values()].sort((a, b) => a.localeCompare(b));
  }, [data.orders, data.income, extras.clientProfiles]);
  const mps = data.settings.marketplaces;
  const preset = (n: string) => mps.find((m) => m.name === n)?.feePct ?? 0;
  const { register, handleSubmit, watch, setValue, formState: { errors, isSubmitting } } = useForm<OrderValues>({
    resolver: zodResolver(orderSchema),
    defaultValues: initial ? { ...initial, dueDate: initial.dueDate ?? "" } : {
      title: "", client: defaultClient ?? "", marketplace: mps[0]?.name ?? "Other", description: "", gross: undefined as unknown as number,
      currency: data.settings.currency, feePct: mps[0]?.feePct ?? 0, orderDate: format(new Date(), "yyyy-MM-dd"), dueDate: "",
      delivery: "active", payment: "unpaid", notes: "",
    },
  });
  const [gross, pct, mp, cur] = watch(["gross", "feePct", "marketplace", "currency"]);
  const g = Number(gross) || 0, p = Number(pct) || 0;
  const { fee, net } = calcFee(g, Math.min(Math.max(p, 0), 100));
  const custom = p !== preset(mp);
  const names = mps.some((m) => m.name === mp) ? mps : [...mps, { name: mp, feePct: 0 }];

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div className={field}><label className={lbl}>Order title *</label><Input {...register("title")} placeholder="e.g. Logo design" autoFocus /><Err m={errors.title?.message} /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className={field}><label className={lbl}>Client name</label><Input list="ordinadeck-client-list" placeholder="Select or type client name" {...register("client")} /><datalist id="ordinadeck-client-list">{clientSuggestions.map((name) => <option key={name} value={name} />)}</datalist></div>
        <div className={field}><label className={lbl}>Marketplace *</label>
          {names.length > 1
            ? <select className={sel} {...register("marketplace", { onChange: (e) => setValue("feePct", preset(e.target.value), { shouldValidate: true }) })}>{names.map((m) => <option key={m.name}>{m.name}</option>)}</select>
            : <Input readOnly tabIndex={-1} {...register("marketplace")} />}<Err m={errors.marketplace?.message} /></div>
      </div>
      <div className={field}><label className={lbl}>Description</label><textarea rows={2} className={ta} {...register("description")} /></div>

      <div className="rounded-lg border bg-muted/40 p-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className={field}><label className={lbl}>Gross amount *</label><Input type="number" step="0.01" inputMode="decimal" {...register("gross")} /><Err m={errors.gross?.message} /></div>
          <div className={field}><label className={lbl}>Currency</label><select className={sel} {...register("currency")}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></div>
          <div className={field}><label className={lbl}>Platform fee % {custom && <Badge tone="warn" className="ml-1">custom</Badge>}</label><Input type="number" step="0.01" {...register("feePct")} /><Err m={errors.feePct?.message} /></div>
        </div>
        <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
          <div><dt className="text-xs text-subtle">Gross</dt><dd className="font-medium">{money(g, cur)}</dd></div>
          <div><dt className="text-xs text-subtle">− Platform fee</dt><dd className="font-medium text-danger">{money(fee, cur)}</dd></div>
          <div><dt className="text-xs text-subtle">= Net earnings</dt><dd className="font-semibold text-success">{money(net, cur)}</dd></div>
        </dl>
        {custom && <button type="button" className="mt-2 text-xs text-primary underline" onClick={() => setValue("feePct", preset(mp))}>Reset to {mp} preset ({preset(mp)}%)</button>}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className={field}><label className={lbl}>Order date *</label><Input type="date" {...register("orderDate")} /><Err m={errors.orderDate?.message} /></div>
        <div className={field}><label className={lbl}>Due date</label><Input type="date" {...register("dueDate")} /><Err m={errors.dueDate?.message} /></div>
        <div className={cn(field, "sm:col-span-2")}><label className={lbl}>Delivery status</label><Segmented id="ord-delivery" size="md" className="w-full [&>button]:flex-1" value={watch("delivery")} onChange={(v) => setValue("delivery", v, { shouldDirty: true })} options={[["pending", "Pending"], ["active", "Active"], ["completed", "Completed"], ["cancelled", "Cancelled"]]} /></div>
        <div className={cn(field, "sm:col-span-2")}><label className={lbl}>Payment status</label><Segmented id="ord-payment" size="md" className="w-full [&>button]:flex-1" value={watch("payment")} onChange={(v) => setValue("payment", v, { shouldDirty: true })} options={[["unpaid", "Unpaid"], ["partial", "Partial"], ["paid", "Paid"]]} /></div>
      </div>
      <p className="text-xs text-subtle">Marking an order <b>paid</b> records its net earnings as income automatically.</p>
      <div className={field}><label className={lbl}>Notes</label><textarea rows={2} className={ta} {...register("notes")} /></div>
      <div className={modalActions}>
        <Button type="button" onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={isSubmitting}>{initial ? "Save changes" : "Create order"}</Button>
      </div>
    </form>
  );
}
