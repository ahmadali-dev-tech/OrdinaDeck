import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { format } from "date-fns";
import { Button, Checkbox, Input, Segmented } from "@/components/ui/primitives";
import { Field, sel, ta } from "@/components/ui/form";
import { CURRENCIES } from "@/lib/fees";
import { useStore } from "@/store/store";
import type { Expense, Income, Subscription } from "@/store/types";
import { modalActions } from "@/components/ui/dialog";

const today = () => format(new Date(), "yyyy-MM-dd");
const amount = z.coerce.number({ invalid_type_error: "Enter an amount" }).positive("Must be greater than 0").max(100000000);
const notes = z.string().max(2000);
const cycle = z.enum(["weekly", "monthly", "quarterly", "yearly"]);

export const INCOME_CATS = ["Freelance", "Orders", "Consulting", "Retainer", "Other"];
export const EXPENSE_CATS = ["Software", "Equipment", "Internet", "Marketing", "Taxes", "Travel", "Office", "Subscriptions", "Other"];
export const SUB_CATS = ["Software", "Design", "Hosting", "Productivity", "Entertainment", "Other"];
export const METHODS = ["Card", "Bank transfer", "Cash", "PayPal", "Other"];

function Cats({ id, base, used }: { id: string; base: string[]; used: string[] }) {
  return <datalist id={id}>{[...new Set([...base, ...used])].map((c) => <option key={c} value={c} />)}</datalist>;
}
function Actions({ editing, onCancel, busy }: { editing: boolean; onCancel: () => void; busy: boolean }) {
  return <div className={modalActions}><Button type="button" onClick={onCancel}>Cancel</Button><Button type="submit" variant="primary" disabled={busy}>{editing ? "Save changes" : "Add"}</Button></div>;
}

const incomeSchema = z.object({ amount, currency: z.string().length(3), source: z.string().trim().max(120), category: z.string().trim().min(1, "Choose a category").max(60), marketplace: z.string().max(60), date: z.string().min(1, "Required"), notes });
export type IncomeValues = z.infer<typeof incomeSchema>;
export function IncomeForm({ initial, onSubmit, onCancel }: { initial?: Income; onSubmit: (v: IncomeValues) => void; onCancel: () => void }) {
  const { data } = useStore();
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<IncomeValues>({ resolver: zodResolver(incomeSchema),
    defaultValues: initial ?? { amount: undefined as unknown as number, currency: data.settings.currency, source: "", category: "Freelance", marketplace: "Direct", date: today(), notes: "" } });
  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2"><Field label="Amount *" error={errors.amount?.message}><Input type="number" step="0.01" inputMode="decimal" autoFocus {...register("amount")} /></Field></div>
        <Field label="Currency"><select className={sel} {...register("currency")}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></Field></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Source / client"><Input {...register("source")} placeholder="e.g. Acme Co" /></Field>
        {(() => { const opts = [...new Set([...data.settings.marketplaces.map((m) => m.name), initial?.marketplace || "Direct"])]; return <Field label="Marketplace">{opts.length > 1 ? <select className={sel} {...register("marketplace")}>{opts.map((m) => <option key={m}>{m}</option>)}</select> : <Input readOnly tabIndex={-1} {...register("marketplace")} />}</Field>; })()}
        <Field label="Category *" error={errors.category?.message}><Input list="inc-cats" {...register("category")} /></Field>
        <Field label="Payment date *" error={errors.date?.message}><Input type="date" {...register("date")} /></Field></div>
      <Field label="Notes"><textarea rows={2} className={ta} {...register("notes")} /></Field>
      <Cats id="inc-cats" base={INCOME_CATS} used={data.income.map((i) => i.category)} />
      <Actions editing={!!initial} onCancel={onCancel} busy={isSubmitting} />
    </form>
  );
}

const expenseSchema = z.object({ amount, currency: z.string().length(3), category: z.string().trim().min(1, "Choose a category").max(60), method: z.string().min(1), date: z.string().min(1, "Required"), notes, recurring: z.boolean(), cycle });
export type ExpenseValues = z.infer<typeof expenseSchema>;
export function ExpenseForm({ initial, onSubmit, onCancel }: { initial?: Expense; onSubmit: (v: ExpenseValues) => void; onCancel: () => void }) {
  const { data } = useStore();
  const { register, handleSubmit, watch, setValue, formState: { errors, isSubmitting } } = useForm<ExpenseValues>({ resolver: zodResolver(expenseSchema),
    defaultValues: initial ? { ...initial, cycle: initial.cycle ?? "monthly" } : { amount: undefined as unknown as number, currency: data.settings.currency, category: "Software", method: "Card", date: today(), notes: "", recurring: false, cycle: "monthly" } });
  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2"><Field label="Amount *" error={errors.amount?.message}><Input type="number" step="0.01" inputMode="decimal" autoFocus {...register("amount")} /></Field></div>
        <Field label="Currency"><select className={sel} {...register("currency")}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></Field></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Category *" error={errors.category?.message}><Input list="exp-cats" {...register("category")} /></Field>
        <Field label="Payment method"><select className={sel} {...register("method")}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></Field>
        <Field label="Date *" error={errors.date?.message}><Input type="date" {...register("date")} /></Field></div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/30 p-3">
        <Checkbox label="Recurring expense" {...register("recurring")} />
        {watch("recurring") && <Segmented id="exp-cycle" size="sm" value={watch("cycle")} onChange={(v) => setValue("cycle", v, { shouldDirty: true })} options={[["weekly", "Weekly"], ["monthly", "Monthly"], ["quarterly", "Quarterly"], ["yearly", "Yearly"]]} />}
      </div>
      <Field label="Notes"><textarea rows={2} className={ta} {...register("notes")} /></Field>
      <Cats id="exp-cats" base={EXPENSE_CATS} used={data.expenses.map((i) => i.category)} />
      <Actions editing={!!initial} onCancel={onCancel} busy={isSubmitting} />
    </form>
  );
}

const subSchema = z.object({ name: z.string().trim().min(1, "Service name is required").max(80), provider: z.string().trim().max(80), amount, currency: z.string().length(3), cycle,
  nextBilling: z.string().min(1, "Required"), status: z.enum(["active", "cancelled"]), category: z.string().trim().min(1, "Choose a category").max(60),
  reminderDays: z.coerce.number({ invalid_type_error: "Enter days" }).int().min(0).max(60) });
export type SubValues = z.infer<typeof subSchema>;
export function SubscriptionForm({ initial, onSubmit, onCancel }: { initial?: Subscription; onSubmit: (v: SubValues) => void; onCancel: () => void }) {
  const { data } = useStore();
  const { register, handleSubmit, watch, setValue, formState: { errors, isSubmitting } } = useForm<SubValues>({ resolver: zodResolver(subSchema),
    defaultValues: initial ? { ...initial, reminderDays: initial.reminderDays ?? 3 } : { name: "", provider: "", amount: undefined as unknown as number, currency: data.settings.currency, cycle: "monthly", nextBilling: today(), status: "active", category: "Software", reminderDays: 3 } });
  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Service name *" error={errors.name?.message}><Input autoFocus placeholder="e.g. Figma" {...register("name")} /></Field>
        <Field label="Provider"><Input {...register("provider")} /></Field></div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Amount *" error={errors.amount?.message}><Input type="number" step="0.01" inputMode="decimal" {...register("amount")} /></Field>
        <Field label="Currency"><select className={sel} {...register("currency")}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <div className="sm:col-span-3"><Field label="Billing cycle"><Segmented id="sub-cycle" size="md" className="w-full [&>button]:flex-1" value={watch("cycle")} onChange={(v) => setValue("cycle", v, { shouldDirty: true })} options={[["weekly", "Weekly"], ["monthly", "Monthly"], ["quarterly", "Quarterly"], ["yearly", "Yearly"]]} /></Field></div></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Next billing date *" error={errors.nextBilling?.message}><Input type="date" {...register("nextBilling")} /></Field>
        <Field label="Remind me (days before)" error={errors.reminderDays?.message}><Input type="number" min={0} max={60} {...register("reminderDays")} /></Field>
        <Field label="Category *" error={errors.category?.message}><Input list="sub-cats" {...register("category")} /></Field>
        <Field label="Renewal status"><Segmented id="sub-status" size="md" className="w-full [&>button]:flex-1" value={watch("status")} onChange={(v) => setValue("status", v, { shouldDirty: true })} options={[["active", "Active"], ["cancelled", "Cancelled"]]} /></Field></div>
      <Cats id="sub-cats" base={SUB_CATS} used={data.subscriptions.map((i) => i.category)} />
      <Actions editing={!!initial} onCancel={onCancel} busy={isSubmitting} />
    </form>
  );
}
