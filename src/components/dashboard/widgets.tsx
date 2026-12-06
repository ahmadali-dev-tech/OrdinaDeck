import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { AnimatedNumber, Card } from "@/components/ui/primitives";
import { Sparkline } from "@/components/charts/charts";
import { cn, money, pctChange } from "@/lib/utils";

export function Stat({ label, value, prev, currency, invert, noCompare, icon: Icon, accent, series }: {
  label: string; value: number; prev: number; currency: string; invert?: boolean; noCompare?: boolean;
  icon?: React.ElementType; accent?: string; series?: number[];
}) {
  const ch = pctChange(value, prev);
  const good = ch === null || ch === 0 ? null : invert ? ch < 0 : ch > 0;
  const Trend = ch === null || ch === 0 ? Minus : ch > 0 ? ArrowUpRight : ArrowDownRight;
  const color = accent ?? "hsl(var(--primary))";
  return (
    <Card spotlight className="group overflow-hidden p-4">
      <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full opacity-20 blur-2xl transition-opacity group-hover:opacity-40" style={{ background: color }} />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-subtle">{label}</p>
          <p className="font-display mt-1.5 truncate text-2xl font-bold tracking-tight"><AnimatedNumber value={value} format={(n) => money(n, currency)} /></p>
        </div>
        {Icon && <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: `color-mix(in srgb, ${color} 16%, transparent)`, color }}><Icon className="h-5 w-5" /></span>}
      </div>
      <div className="mt-3 flex items-end justify-between gap-2">
        {noCompare ? <p className="text-xs text-subtle">Current total</p> : (
          <div className="flex min-w-0 items-center gap-1.5 text-xs">
            <span className={cn("inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold", good === null ? "bg-muted text-subtle" : good ? "bg-success/10 text-success" : "bg-danger/10 text-danger")}>
              <Trend className="h-3.5 w-3.5" />{ch === null ? "New" : `${Math.abs(ch).toFixed(1)}%`}
            </span>
            <span className="truncate text-subtle" title={`Previous: ${money(prev, currency)}`}>vs prev.</span>
          </div>
        )}
        {series && <Sparkline values={series} color={color} />}
      </div>
    </Card>
  );
}
export const Section = ({ title, action, children, className }: { title: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) => (
  <Card className={cn("p-5", className)}>
    <div className="mb-4 flex items-center justify-between gap-2"><h2 className="font-display text-base font-bold">{title}</h2>{action}</div>
    {children}
  </Card>
);
