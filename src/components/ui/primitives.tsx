import { forwardRef, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const button = cva(
  "inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:opacity-50 disabled:pointer-events-none",
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-fg hover:opacity-90",
        outline: "border bg-surface hover:bg-muted",
        ghost: "hover:bg-muted",
      },
      size: { sm: "h-8 px-3", md: "h-9 px-4", icon: "h-9 w-9" },
    },
    defaultVariants: { variant: "outline", size: "md" },
  }
);
export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof button>>(
  ({ className, variant, size, ...p }, ref) => <button ref={ref} className={cn(button({ variant, size }), className)} {...p} />
);
export const Card = ({ className, ...p }: HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("rounded-lg border bg-surface", className)} {...p} />
);
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input ref={ref} className={cn("h-9 w-full rounded-md border bg-surface px-3 text-sm placeholder:text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40", className)} {...p} />
));
export const Badge = ({ className, tone = "muted", ...p }: HTMLAttributes<HTMLSpanElement> & { tone?: "muted" | "success" | "danger" | "warn" | "primary" }) => (
  <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium capitalize",
    { muted: "bg-muted text-subtle", success: "bg-success/10 text-success", danger: "bg-danger/10 text-danger", warn: "bg-warn/10 text-warn", primary: "bg-primary-soft text-primary" }[tone], className)} {...p} />
);
export const EmptyState = ({ icon: Icon, title, hint }: { icon: React.ElementType; title: string; hint?: string }) => (
  <div className="flex flex-col items-center justify-center gap-1 py-8 text-center">
    <Icon className="h-5 w-5 text-subtle" />
    <p className="text-sm font-medium">{title}</p>
    {hint && <p className="max-w-xs text-xs text-subtle">{hint}</p>}
  </div>
);
