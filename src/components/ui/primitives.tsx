import { forwardRef, useEffect, useRef, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { Check } from "lucide-react";
import { animate, motion, useInView, useReducedMotion } from "framer-motion";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/* shadcn/ui-style variants + Uiverse-style shimmer on the primary button */
const button = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg active:scale-[.97] disabled:opacity-50 disabled:pointer-events-none",
  {
    variants: {
      variant: {
        primary: "btn-shine bg-gradient-to-br from-primary to-[hsl(var(--glow))] text-primary-fg shadow-[0_8px_20px_-8px_hsl(var(--primary)/.7)] hover:-translate-y-px hover:shadow-glow",
        outline: "border bg-surface shadow-sm hover:border-primary/40 hover:bg-primary-soft hover:text-primary",
        ghost: "hover:bg-primary-soft hover:text-primary",
        soft: "bg-primary-soft text-primary hover:bg-primary/15",
        accent: "btn-shine bg-gradient-to-br from-accent to-[hsl(24_95%_55%)] text-[hsl(200_62%_9%)] shadow-[0_8px_20px_-8px_hsl(var(--accent)/.8)] hover:-translate-y-px",
      },
      size: { sm: "h-9 px-3.5", md: "h-10 px-4", icon: "h-9 w-9 shrink-0 px-0", iconSm: "h-8 w-8 shrink-0 rounded-lg px-0" },
    },
    defaultVariants: { variant: "outline", size: "md" },
  }
);
export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof button>>(
  ({ className, variant, size, ...p }, ref) => <button ref={ref} className={cn(button({ variant, size }), className)} {...p} />
);

/** Card with optional cursor-follow spotlight (21st.dev style). */
export const Card = ({ className, spotlight, onMouseMove, ...p }: HTMLAttributes<HTMLDivElement> & { spotlight?: boolean }) => (
  <div
    className={cn("rounded-2xl border bg-surface shadow-card", spotlight && "spot transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lift", className)}
    onMouseMove={(e) => {
      if (spotlight) {
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
        e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
      }
      onMouseMove?.(e);
    }}
    {...p}
  />
);
/* One shared look for every text control. Height tiers: h-10 (forms, default) and h-9 (toolbars / filters — pass `h-9` in className). */
export const ctl = "h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm text-fg shadow-sm transition-all placeholder:text-subtle focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-60 read-only:bg-muted/50";
export const ctlSelect = `${ctl} ctl-select cursor-pointer appearance-none pr-9`;
export const ctlArea = `${ctl} h-auto min-h-[5rem] resize-y py-2.5 leading-relaxed`;
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input ref={ref} className={cn(ctl, className)} {...p} />
));
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...p }, ref) => (
  <select ref={ref} className={cn(ctlSelect, className)} {...p} />
));
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => (
  <textarea ref={ref} className={cn(ctlArea, className)} {...p} />
));

/** Custom accessible checkbox: real <input> (works with react-hook-form `register`) drawn as a rounded box with a crisp check. */
export const Checkbox = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "size"> & { label?: ReactNode; labelClassName?: string }>(
  ({ className, label, labelClassName, disabled, ...p }, ref) => {
    const box = (
      <span className={cn("relative inline-flex h-[18px] w-[18px] shrink-0", className)}>
        <input ref={ref} type="checkbox" disabled={disabled} {...p}
          className="peer absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-md border border-border bg-surface shadow-sm transition-all hover:border-primary/60 checked:border-primary checked:bg-primary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-50" />
        <Check strokeWidth={3.5} aria-hidden className="pointer-events-none absolute inset-0 m-auto h-3 w-3 scale-50 text-primary-fg opacity-0 transition-all duration-150 peer-checked:scale-100 peer-checked:opacity-100" />
      </span>
    );
    if (label === undefined) return box;
    return (
      <label className={cn("inline-flex items-center gap-2.5 text-sm", disabled ? "cursor-not-allowed opacity-70" : "cursor-pointer", labelClassName)}>
        {box}<span className="min-w-0">{label}</span>
      </label>
    );
  }
);
Checkbox.displayName = "Checkbox";
export const Badge = ({ className, tone = "muted", ...p }: HTMLAttributes<HTMLSpanElement> & { tone?: "muted" | "success" | "danger" | "warn" | "primary" }) => (
  <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize before:h-1.5 before:w-1.5 before:rounded-full before:bg-current before:content-['']",
    { muted: "bg-muted text-subtle", success: "bg-success/10 text-success", danger: "bg-danger/10 text-danger", warn: "bg-warn/15 text-warn", primary: "bg-primary-soft text-primary" }[tone], className)} {...p} />
);
export const EmptyState = ({ icon: Icon, title, hint, action }: { icon: React.ElementType; title: string; hint?: string; action?: { label: string; onClick: () => void } }) => (
  <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
    <span className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-soft text-primary">
      <span className="absolute inset-0 animate-pulseRing rounded-2xl" />
      <Icon className="h-6 w-6" />
    </span>
    <p className="font-display text-sm font-semibold">{title}</p>
    {hint && <p className="max-w-xs text-xs text-subtle">{hint}</p>}
    {action && <button type="button" onClick={action.onClick} className="mt-2 min-h-10 rounded-xl bg-primary-soft px-4 text-sm font-semibold text-primary hover:underline">{action.label}</button>}
  </div>
);

/** Sliding-pill segmented control (replaces plain tab buttons). */
export function Segmented<T extends string>({ value, onChange, options, id, className, size, disabled }: { value: T; onChange: (v: T) => void; options: [T, string][]; id: string; className?: string; size?: "md" | "sm"; disabled?: boolean }) {
  const fixed = size === "md" ? "h-10 flex-nowrap items-stretch overflow-x-auto no-scrollbar" : size === "sm" ? "h-9 flex-nowrap items-stretch overflow-x-auto no-scrollbar" : "flex-wrap";
  return (
    <div role="tablist" className={cn("inline-flex max-w-full gap-0.5 rounded-xl border bg-surface p-1 shadow-sm", fixed, disabled && "pointer-events-none opacity-60", className)}>
      {options.map(([v, label]) => (
        <button key={v} type="button" role="tab" aria-selected={v === value} disabled={disabled} onClick={() => onChange(v)}
          className={cn("relative flex items-center justify-center whitespace-nowrap rounded-lg px-3 text-xs font-semibold capitalize transition-colors", size ? "" : "py-1.5", v === value ? "text-primary-fg" : "text-subtle hover:text-fg")}>
          {v === value && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-lg bg-gradient-to-br from-primary to-[hsl(var(--glow))] shadow-md" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
          <span className="relative z-10">{label}</span>
        </button>
      ))}
    </div>
  );
}

/** Count-up number, plays once when scrolled into view. */
export function AnimatedNumber({ value, format }: { value: number; format: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!ref.current) return;
    if (reduce || !inView) { ref.current.textContent = format(value); return; }
    const c = animate(0, value, { duration: 1.1, ease: [0.2, 0.8, 0.2, 1], onUpdate: (n) => { if (ref.current) ref.current.textContent = format(n); } });
    return () => c.stop();
  }, [value, inView, reduce]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span ref={ref}>{format(value)}</span>;
}


export function PageHeader({ title, description, action, className }: { title: string; description?: string; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-3", className)}>
      <div className="min-w-0">
        <h1 className="truncate text-xl font-bold tracking-tight text-fg sm:text-2xl">{title}</h1>
        {description && <p className="mt-0.5 text-sm text-subtle">{description}</p>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}
