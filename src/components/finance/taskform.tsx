import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button, Input, Segmented } from "@/components/ui/primitives";
import { Field } from "@/components/ui/form";
import { useStore } from "@/store/store";
import type { Task } from "@/store/types";
import { getEventTypeOptions } from "@/lib/eventTypes";
import { modalActions } from "@/components/ui/dialog";

const schema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  kind: z.enum(["personal", "work"]), priority: z.enum(["low", "medium", "high"]),
  category: z.string().trim().min(1, "Required").max(60),
  eventType: z.string().trim().min(1, "Required").max(60),
  due: z.string().optional(), reminder: z.string().optional(),
});
export type TaskValues = z.infer<typeof schema>;

export function TaskForm({ initial, onSubmit, onCancel }: { initial?: Task; onSubmit: (v: TaskValues) => void; onCancel: () => void }) {
  const { data } = useStore();
  const { register, handleSubmit, watch, setValue, formState: { errors } } = useForm<TaskValues>({ resolver: zodResolver(schema),
    defaultValues: initial ? { ...initial, eventType: initial.eventType ?? initial.category, due: initial.due ?? "", reminder: initial.reminder ?? "" } : { title: "", kind: "work", priority: "medium", category: "General", eventType: "General", due: "", reminder: "" } });
  const eventTypes = getEventTypeOptions(data.tasks);
  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <Field label="Task *" error={errors.title?.message}><Input autoFocus {...register("title")} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Type"><Segmented id="task-kind" size="md" className="w-full [&>button]:flex-1" value={watch("kind")} onChange={(v) => setValue("kind", v, { shouldDirty: true })} options={[["work", "Work"], ["personal", "Personal"]]} /></Field>
        <Field label="Priority"><Segmented id="task-prio" size="md" className="w-full [&>button]:flex-1" value={watch("priority")} onChange={(v) => setValue("priority", v, { shouldDirty: true })} options={[["low", "Low"], ["medium", "Medium"], ["high", "High"]]} /></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Category *" error={errors.category?.message}><Input list="task-cats" {...register("category")} /></Field>
        <Field label="Event type *" error={errors.eventType?.message}><Input list="task-event-types" {...register("eventType")} /></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Due date"><Input type="date" {...register("due")} /></Field>
        <Field label="Reminder"><Input type="datetime-local" {...register("reminder")} /></Field></div>
      <datalist id="task-cats">{[...new Set(["General", "Client", "Billing", "Admin", "Home", ...data.tasks.map((t) => t.category)])].map((c) => <option key={c} value={c} />)}</datalist>
      <datalist id="task-event-types">{eventTypes.map((type) => <option key={type.key} value={type.label} />)}</datalist>
      <div className={modalActions}><Button type="button" onClick={onCancel}>Cancel</Button><Button type="submit" variant="primary">{initial ? "Save changes" : "Add task"}</Button></div>
    </form>
  );
}
