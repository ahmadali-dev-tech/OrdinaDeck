import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui/primitives";
import { money, pctChange } from "@/lib/utils";

export const StatCard = ({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) => (
  <Card className="p-4"><p className="text-xs font-medium text-subtle">{label}</p><p className={"mt-1 text-xl font-semibold tracking-tight " + (tone || "")}>{value}</p>{sub && <p className="mt-1 text-xs text-subtle">{sub}</p>}</Card>
);
export const vsLast = (cur: number, prev: number) => { const c = pctChange(cur, prev); return c === null ? "New this month" : `${c >= 0 ? "+" : "−"}${Math.abs(c).toFixed(1)}% vs last month`; };

export function MonthBars({ data, currency, color, title }: { data: { label: string; value: number }[]; currency: string; color: string; title: string }) {
  return (
    <Card className="p-4"><h2 className="mb-3 text-sm font-semibold">{title}</h2>
      <div className="h-52"><ResponsiveContainer><BarChart data={data}>
        <CartesianGrid vertical={false} stroke="hsl(var(--border))" /><XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} /><YAxis tickLine={false} axisLine={false} fontSize={11} width={44} />
        <Tooltip cursor={false} contentStyle={{ background: "hsl(var(--surface))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }} formatter={(v: number) => money(v, currency)} />
        <Bar dataKey="value" name="Total" fill={color} radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
  );
}
export function BarList({ title, items, currency, empty }: { title: string; items: { name: string; value: number }[]; currency: string; empty: string }) {
  const max = items[0]?.value || 1;
  return (
    <Card className="p-4"><h2 className="mb-3 text-sm font-semibold">{title}</h2>
      {items.length === 0 ? <p className="py-8 text-center text-xs text-subtle">{empty}</p> : (
        <div className="space-y-3">{items.slice(0, 6).map((p) => (
          <div key={p.name}><div className="flex justify-between text-xs"><span>{p.name}</span><span className="font-medium">{money(p.value, currency)}</span></div>
            <div className="mt-1 h-1.5 rounded bg-muted"><div className="h-full rounded bg-primary" style={{ width: `${(p.value / max) * 100}%` }} /></div></div>))}</div>)}
    </Card>
  );
}
export const groupSum = (items: { amount: number }[], key: (x: any) => string) => { // eslint-disable-line
  const m: Record<string, number> = {};
  items.forEach((i) => { const k = key(i) || "Uncategorized"; m[k] = (m[k] || 0) + i.amount; });
  return Object.entries(m).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
};
