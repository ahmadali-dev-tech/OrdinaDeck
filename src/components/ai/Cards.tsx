import { Link } from "react-router-dom";
import { AlertTriangle, Check, X } from "lucide-react";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { sel } from "@/components/ui/form";
import { META, SPECS, selectOptions, validate } from "@/ai/records";
import type { Fields, Proposed, QueryResult } from "@/ai/types";
import { cn, money } from "@/lib/utils";
import type { Data } from "@/store/types";

const inp = "h-8 w-full rounded-md border bg-surface px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";

export function QueryCard({ q }: { q: QueryResult }) {
  return (
    <Card className="border-white/10 bg-white/[.06] px-4 py-3 text-white">
      <p className="text-xs text-slate-300">{q.label}</p>
      <p className="text-xl font-semibold">{q.kind === "money" ? money(q.value, q.currency) : q.value}</p>
    </Card>
  );
}

export function ProposalCard({ p, data, onChange, onConfirm, onCancel }: { p: Proposed; data: Data; onChange: (f: Fields) => void; onConfirm: () => void; onCancel: () => void }) {
  const errors = validate(p, data), valid = Object.keys(errors).length === 0, meta = META[p.type], done = p.status !== "pending";
  const set = (k: string, v: string | number | boolean) => onChange({ ...p.fields, [k]: v });
  return (
    <Card className={cn("overflow-hidden", p.status === "saved" && "border-success/40", p.status === "cancelled" && "opacity-60")}>
      <div className="flex items-start justify-between gap-2 border-b bg-muted/40 px-4 py-2.5">
        <div className="min-w-0"><Badge tone="primary">{meta.label}</Badge>{p.existingId && <Badge tone="warn" className="ml-1">updates existing</Badge>}<p className="mt-1 text-sm">{p.summary}</p></div>
        {p.status === "saved" && <Link to={meta.to} className="flex items-center gap-1 whitespace-nowrap text-xs font-medium text-success"><Check className="h-3.5 w-3.5" />Saved · view</Link>}
        {p.status === "cancelled" && <span className="text-xs text-subtle">Cancelled</span>}
      </div>
      {(p.ambiguity || p.missing.length > 0) && !done && (
        <div className="flex gap-2 border-b bg-warn/10 px-4 py-2 text-xs"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" />
          <div>{p.ambiguity && <p>{p.ambiguity}</p>}{p.missing.length > 0 && <p>Not provided: {p.missing.join(", ")}</p>}</div></div>)}
      <div className="grid gap-3 p-4 sm:grid-cols-2">
        {SPECS[p.type].map((s) => {
          const v = p.fields[s.key], e = errors[s.key], assumed = p.assumed.includes(s.key), id = `${p.id}-${s.key}`;
          if (s.kind === "checkbox") return <label key={s.key} className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" disabled={done} checked={!!v} onChange={(ev) => set(s.key, ev.target.checked)} className="h-4 w-4" />{s.label}</label>;
          const common = { id, disabled: done, "aria-invalid": !!e, className: cn(inp, e && "border-danger", assumed && !e && "border-warn") };
          return (
            <div key={s.key} className={cn("space-y-1", s.kind === "textarea" && "sm:col-span-2")}>
              <label htmlFor={id} className="flex items-center gap-1 text-xs font-medium text-subtle">{s.label}{s.required && " *"}{assumed && !done && <span className="font-normal text-warn">assumed, check</span>}</label>
              {s.kind === "select" ? <select {...common} className={cn(sel, "h-8 px-2", e && "border-danger", assumed && !e && "border-warn")} value={String(v ?? "")} onChange={(ev) => set(s.key, ev.target.value)}>
                  {!v && <option value="">Select…</option>}{selectOptions(p, s, data).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                : s.kind === "textarea" ? <textarea {...common} rows={3} className={cn(common.className, "h-auto py-1.5")} value={String(v ?? "")} onChange={(ev) => set(s.key, ev.target.value)} />
                : <input {...common} type={s.kind === "number" ? "number" : s.kind === "date" ? "date" : s.kind === "datetime" ? "datetime-local" : "text"} step={s.kind === "number" ? "0.01" : undefined}
                    value={String(v ?? "")} onChange={(ev) => set(s.key, s.kind === "number" && ev.target.value !== "" ? Number(ev.target.value) : ev.target.value)} />}
              {e && <p className="text-xs text-danger" role="alert">{e}</p>}
            </div>);
        })}
      </div>
      {!done && <div className="flex justify-end gap-2 border-t px-4 py-2.5"><Button size="sm" onClick={onCancel}><X className="h-3.5 w-3.5" />Cancel</Button><Button size="sm" variant="primary" disabled={!valid} onClick={onConfirm}><Check className="h-3.5 w-3.5" />Confirm</Button></div>}
    </Card>
  );
}
