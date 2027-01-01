import { Card } from "@/components/ui/primitives";
import { GradientBars } from "@/components/charts/charts";
import { BrandIcon, brandOf } from "@/components/ui/BrandIcon";
import { money, pctChange } from "@/lib/utils";

export const StatCard = ({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) => (
  <Card spotlight className="p-3 sm:p-4"><p className="text-xs font-semibold text-subtle">{label}</p><p className={"font-display mt-1.5 text-xl sm:text-2xl font-bold tracking-tight " + (tone || "")}>{value}</p>{sub && <p className="mt-1 text-xs text-subtle">{sub}</p>}</Card>
);
export const vsLast = (cur: number, prev: number) => { const c = pctChange(cur, prev); return c === null ? "New this month" : `${c >= 0 ? "+" : "−"}${Math.abs(c).toFixed(1)}% vs last month`; };

export function MonthBars({ data, currency, color, title }: { data: { label: string; value: number }[]; currency: string; color: string; title: string }) {
  if (data.every((d) => !d.value)) return null;
  return (
    <Card className="p-5"><h2 className="font-display mb-4 text-base font-bold">{title}</h2>
      <GradientBars data={data} xKey="label" series={[{ key: "value", name: "Total", color }]} currency={currency} height={208} /></Card>
  );
}
export function BarList({ title, items, currency, empty }: { title: string; items: { name: string; value: number }[]; currency: string; empty: string }) {
  const max = items[0]?.value || 1;
  return (
    <Card className="p-5"><h2 className="font-display mb-4 text-base font-bold">{title}</h2>
      {items.length === 0 ? <p className="py-8 text-center text-xs text-subtle">{empty}</p> : (
        <div className="space-y-3">{items.slice(0, 6).map((p) => (
          <div key={p.name}><div className="flex items-center justify-between gap-2 text-xs"><span className="flex min-w-0 items-center gap-2">{brandOf(p.name) && <BrandIcon name={p.name} size={22} />}<span className="truncate font-medium">{p.name}</span></span><span className="font-bold">{money(p.value, currency)}</span></div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-gradient-to-r from-primary to-[hsl(var(--glow))] transition-[width] duration-1000" style={{ width: `${(p.value / max) * 100}%` }} /></div></div>))}</div>)}
    </Card>
  );
}
export const groupSum = (items: { amount: number }[], key: (x: any) => string) => { // eslint-disable-line
  const m: Record<string, number> = {};
  items.forEach((i) => { const k = key(i) || "Uncategorized"; m[k] = (m[k] || 0) + i.amount; });
  return Object.entries(m).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
};
