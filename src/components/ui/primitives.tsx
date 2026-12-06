import { forwardRef, useEffect, useRef, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes } from "react";
import { animate, motion, useInView, useReducedMotion } from "framer-motion";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/* shadcn/ui-style variants + Uiverse-style shimmer on the primary button */
const button = cva(
  "inline-flex items-center justify-center gap-2 rounded-md text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg active:scale-[.97] disabled:opacity-50 disabled:pointer-events-none",
  {
    variants: {
      variant: {
        primary: "btn-shine bg-gradient-to-br from-primary to-[hsl(var(--glow))] text-primary-fg shadow-[0_8px_20px_-8px_hsl(var(--primary)/.7)] hover:-translate-y-px hover:shadow-glow",
        outline: "border bg-surface shadow-sm hover:border-primary/40 hover:bg-primary-soft hover:text-primary",
        ghost: "hover:bg-primary-soft hover:text-primary",
        soft: "bg-primary-soft text-primary hover:bg-primary/15",
        accent: "btn-shine bg-gradient-to-br from-accent to-[hsl(24_95%_55%)] text-[hsl(200_62%_9%)] shadow-[0_8px_20px_-8px_hsl(var(--accent)/.8)] hover:-translate-y-px",
      },
      size: { sm: "h-8 px-3", md: "h-10 px-4", icon: "h-9 w-9" },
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
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input ref={ref} className={cn("h-10 w-full rounded-md border bg-surface/80 px-3 text-sm shadow-sm transition-all placeholder:text-subtle focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15", className)} {...p} />
));
export const Badge = ({ className, tone = "muted", ...p }: HTMLAttributes<HTMLSpanElement> & { tone?: "muted" | "success" | "danger" | "warn" | "primary" }) => (
  <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize before:h-1.5 before:w-1.5 before:rounded-full before:bg-current before:content-['']",
    { muted: "bg-muted text-subtle", success: "bg-success/10 text-success", danger: "bg-danger/10 text-danger", warn: "bg-warn/15 text-warn", primary: "bg-primary-soft text-primary" }[tone], className)} {...p} />
);
export const EmptyState = ({ icon: Icon, title, hint }: { icon: React.ElementType; title: string; hint?: string }) => (
  <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
    <span className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-soft text-primary">
      <span className="absolute inset-0 animate-pulseRing rounded-2xl" />
      <Icon className="h-6 w-6" />
    </span>
    <p className="font-display text-sm font-semibold">{title}</p>
    {hint && <p className="max-w-xs text-xs text-subtle">{hint}</p>}
  </div>
);

/** Sliding-pill segmented control (replaces plain tab buttons). */
export function Segmented<T extends string>({ value, onChange, options, id, className }: { value: T; onChange: (v: T) => void; options: [T, string][]; id: string; className?: string }) {
  return (
    <div role="tablist" className={cn("inline-flex max-w-full flex-wrap gap-0.5 rounded-xl border bg-surface/80 p-1 shadow-sm", className)}>
      {options.map(([v, label]) => (
        <button key={v} role="tab" aria-selected={v === value} onClick={() => onChange(v)}
          className={cn("relative rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors", v === value ? "text-primary-fg" : "text-subtle hover:text-fg")}>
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
