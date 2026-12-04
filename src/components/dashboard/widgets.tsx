import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { cn, money, pctChange } from "@/lib/utils";

export function Stat({ label, value, prev, currency, invert, noCompare }: { label: string; value: number; prev: number; currency: string; invert?: boolean; noCompare?: boolean }) {
  const ch = pctChange(value, prev);
  const good = ch === null || ch === 0 ? null : invert ? ch < 0 : ch > 0;
  const Icon = ch === null || ch === 0 ? Minus : ch > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <Card className="p-4">
      <p className="text-xs font-medium text-subtle">{label}</p>
      <p className="mt-1 text-xl font-semibold tracking-tight">{money(value, currency)}</p>
      {noCompare ? <p className="mt-2 text-xs text-subtle">Current total</p> : (
        <div className="mt-2 flex items-center gap-1.5 text-xs">
          <span className={cn("inline-flex items-center gap-0.5 font-medium", good === null ? "text-subtle" : good ? "text-success" : "text-danger")}>
            <Icon className="h-3.5 w-3.5" />{ch === null ? "New" : `${Math.abs(ch).toFixed(1)}%`}
          </span>
          <span className="text-subtle">vs {money(prev, currency)} previous</span>
        </div>
      )}
    </Card>
  );
}
export const Section = ({ title, action, children, className }: { title: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) => (
  <Card className={cn("p-4", className)}>
    <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold">{title}</h2>{action}</div>
    {children}
  </Card>
);
