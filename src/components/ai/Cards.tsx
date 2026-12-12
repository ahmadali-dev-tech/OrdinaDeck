import { useEffect } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Check, X } from "lucide-react";
import { Badge, Button, Card, Checkbox, Input, ctl, ctlArea, ctlSelect } from "@/components/ui/primitives";
import { META, SPECS, selectOptions, validate } from "@/ai/records";
import type { Fields, Proposed, QueryResult } from "@/ai/types";
import { cn, money } from "@/lib/utils";
import type { Data } from "@/store/types";

/*
 * These cards render inside the always-dark Assistant canvas (`bg-[#060b16] text-white`).
 * Everything here sets its own surface / text / border / placeholder colours from the theme tokens
 * (`bg-surface`, `text-fg`, `text-subtle`, `border-border`) so it never inherits the canvas' white text,
 * and `color-scheme` is pinned to the active theme so native date pickers and option lists stay readable.
 */
const scheme = "[color-scheme:light] dark:[color-scheme:dark]";
const field = cn(scheme, "h-9 bg-surface text-fg placeholder:text-subtle border-border");

export function QueryCard({ q }: { q: QueryResult }) {
  return (
    <Card className="border-border bg-surface px-4 py-3 text-fg">
      <p className="text-xs font-medium text-subtle">{q.label}</p>
      <p className="mt-0.5 text-xl font-semibold text-fg">{q.kind === "money" ? money(q.value, q.currency) : q.value}</p>
    </Card>
  );
}

type Opt = { value: string; label: string };

/** Select-type field: pills for 2–4 short options, plain text when there is only one, a styled dropdown otherwise. */
function ChoiceField({ id, value, options, disabled, invalid, assumed, pills, onChange }: {
  id: string; value: string; options: Opt[]; disabled: boolean; invalid: boolean; assumed: boolean; pills: boolean; onChange: (v: string) => void;
}) {
  const only = options.length === 1 ? options[0] : null;
  useEffect(() => { if (only && !disabled && value !== only.value) onChange(only.value); }, [only?.value, disabled]); // eslint-disable-line react-hooks/exhaustive-deps
  const ring = invalid ? "border-danger" : assumed ? "border-warn" : "border-border";
  if (only) return <Input id={id} readOnly tabIndex={-1} value={only.label} className={cn(field, ring)} />;
  if (pills) {
    return (
      <div id={id} role="radiogroup" aria-invalid={invalid} className={cn("flex min-h-9 flex-wrap gap-1 rounded-xl border bg-surface p-1 shadow-sm", ring)}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <button key={o.value || "none"} type="button" role="radio" aria-checked={on} disabled={disabled} onClick={() => onChange(o.value)}
              className={cn("h-7 rounded-lg px-2.5 text-xs font-semibold capitalize transition-colors disabled:cursor-not-allowed",
                on ? "bg-primary text-primary-fg shadow-sm" : "text-subtle hover:bg-primary-soft hover:text-primary disabled:hover:bg-transparent disabled:hover:text-subtle")}>{o.label}</button>
          );
        })}
      </div>
    );
  }
  return (
    <select id={id} disabled={disabled} aria-invalid={invalid} value={value} onChange={(e) => onChange(e.target.value)} className={cn(ctlSelect, field, ring)}>
      {!value && <option value="">Select…</option>}
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function ProposalCard({ p, data, onChange, onConfirm, onCancel }: { p: Proposed; data: Data; onChange: (f: Fields) => void; onConfirm: () => void; onCancel: () => void }) {
  const errors = validate(p, data), valid = Object.keys(errors).length === 0, meta = META[p.type], done = p.status !== "pending";
  const set = (k: string, v: string | number | boolean) => onChange({ ...p.fields, [k]: v });
  return (
    <Card className={cn("overflow-hidden border-border bg-surface text-fg", p.status === "saved" && "border-success/40", p.status === "cancelled" && "opacity-60")}>
      <div className="flex items-start justify-between gap-2 border-b border-border bg-muted/40 px-4 py-2.5">
        <div className="min-w-0"><Badge tone="primary">{meta.label}</Badge>{p.existingId && <Badge tone="warn" className="ml-1">updates existing</Badge>}<p className="mt-1 text-sm text-fg">{p.summary}</p></div>
        {p.status === "saved" && <Link to={meta.to} className="flex items-center gap-1 whitespace-nowrap text-xs font-medium text-success"><Check className="h-3.5 w-3.5" />Saved · view</Link>}
        {p.status === "cancelled" && <span className="text-xs text-subtle">Cancelled</span>}
      </div>
      {(p.ambiguity || p.missing.length > 0) && !done && (
        <div className="flex gap-2 border-b border-border bg-warn/10 px-4 py-2 text-xs text-fg"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" />
          <div>{p.ambiguity && <p>{p.ambiguity}</p>}{p.missing.length > 0 && <p>Not provided: {p.missing.join(", ")}</p>}</div></div>)}
      <div className="grid gap-3 p-4 sm:grid-cols-2">
        {SPECS[p.type].map((s) => {
          const v = p.fields[s.key], e = errors[s.key], assumed = p.assumed.includes(s.key), id = `${p.id}-${s.key}`;
          if (s.kind === "checkbox") return <div key={s.key} className="sm:col-span-2"><Checkbox disabled={done} checked={!!v} onChange={(ev) => set(s.key, ev.target.checked)} label={s.label} labelClassName="text-fg" /></div>;
          const common = { id, disabled: done, "aria-invalid": !!e };
          const opts = s.kind === "select" ? selectOptions(p, s, data) : [];
          return (
            <div key={s.key} className={cn("space-y-1.5", s.kind === "textarea" && "sm:col-span-2")}>
              <label htmlFor={id} className="flex items-center gap-1 text-xs font-medium text-subtle">{s.label}{s.required && " *"}{assumed && !done && <span className="font-normal text-warn">assumed, check</span>}</label>
              {s.kind === "select"
                ? <ChoiceField id={id} value={String(v ?? "")} options={opts} disabled={done} invalid={!!e} assumed={assumed && !e}
                    pills={opts.length > 1 && opts.length <= 4 && s.key !== "targetId" && s.key !== "currency" && s.key !== "marketplace"}
                    onChange={(nv) => set(s.key, nv)} />
                : s.kind === "textarea"
                  ? <textarea {...common} rows={3} className={cn(ctlArea, scheme, "bg-surface text-fg placeholder:text-subtle", e ? "border-danger" : assumed ? "border-warn" : "border-border")} value={String(v ?? "")} onChange={(ev) => set(s.key, ev.target.value)} />
                  : <input {...common} className={cn(ctl, field, e ? "border-danger" : assumed ? "border-warn" : "border-border")}
                      type={s.kind === "number" ? "number" : s.kind === "date" ? "date" : s.kind === "datetime" ? "datetime-local" : "text"} step={s.kind === "number" ? "0.01" : undefined}
                      value={String(v ?? "")} onChange={(ev) => set(s.key, s.kind === "number" && ev.target.value !== "" ? Number(ev.target.value) : ev.target.value)} />}
              {e && <p className="text-xs text-danger" role="alert">{e}</p>}
            </div>);
        })}
      </div>
      {!done && <div className="flex justify-end gap-2 border-t border-border px-4 py-3"><Button size="sm" onClick={onCancel}><X className="h-3.5 w-3.5" />Cancel</Button><Button size="sm" variant="primary" disabled={!valid} onClick={onConfirm}><Check className="h-3.5 w-3.5" />Confirm</Button></div>}
    </Card>
  );
}
