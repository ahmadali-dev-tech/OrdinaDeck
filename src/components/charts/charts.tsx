import { useId } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipProps } from "recharts";
import { cn, money } from "@/lib/utils";

export const PALETTE = ["hsl(var(--primary))", "hsl(var(--accent))", "hsl(var(--success))", "hsl(200 90% 55%)", "hsl(var(--danger))", "hsl(var(--subtle))"];
const axis = { tickLine: false, axisLine: false, fontSize: 11, stroke: "hsl(var(--subtle))" } as const;

/** Glass tooltip shared by all charts. */
export function ChartTip({ active, payload, label, currency, unit }: TooltipProps<number, string> & { currency?: string; unit?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="glass min-w-[140px] rounded-xl px-3 py-2 text-xs shadow-lift">
      {label != null && <p className="mb-1 font-display font-semibold">{label}</p>}
      {payload.map((p) => (
        <p key={String(p.dataKey)} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-subtle"><i className="h-2 w-2 rounded-full" style={{ background: (p.color ?? p.payload?.fill) as string }} />{p.name}</span>
          <b>{currency ? money(Number(p.value), currency) : `${p.value}${unit ?? ""}`}</b>
        </p>
      ))}
    </div>
  );
}

/** Smooth gradient area chart — one or more series, drawn-in animation. */
export function AreaGlow({ data, xKey, series, currency, height = 240 }: { data: any[]; xKey: string; series: { key: string; name: string; color: string }[]; currency: string; height?: number }) { // eslint-disable-line
  const id = useId().replace(/:/g, "");
  return (
    <div style={{ height }}><ResponsiveContainer>
      <AreaChart data={data} margin={{ top: 8, right: 6, left: 0, bottom: 0 }}>
        <defs>{series.map((s) => (
          <linearGradient key={s.key} id={`${id}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={s.color} stopOpacity={0.45} /><stop offset="100%" stopColor={s.color} stopOpacity={0} />
          </linearGradient>))}
          <filter id={`${id}-glow`} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="3 6" stroke="hsl(var(--border))" />
        <XAxis dataKey={xKey} {...axis} /><YAxis {...axis} width={46} tickFormatter={(v) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(v % 1000 ? 1 : 0)}k` : String(v))} />
        <Tooltip content={<ChartTip currency={currency} />} cursor={{ stroke: "hsl(var(--primary))", strokeOpacity: 0.25, strokeDasharray: "4 4" }} />
        {series.length > 1 && <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />}
        {series.map((s) => (
          <Area key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2.6} fill={`url(#${id}-${s.key})`}
            dot={false} activeDot={{ r: 5, strokeWidth: 3, stroke: "hsl(var(--surface))" }} style={{ filter: `url(#${id}-glow)` }} animationDuration={1200} />
        ))}
      </AreaChart>
    </ResponsiveContainer></div>
  );
}

/** Rounded gradient bars (grouped). */
export function GradientBars({ data, xKey, series, currency, height = 240 }: { data: any[]; xKey: string; series: { key: string; name: string; color: string }[]; currency: string; height?: number }) { // eslint-disable-line
  const id = useId().replace(/:/g, "");
  return (
    <div style={{ height }}><ResponsiveContainer>
      <BarChart data={data} barGap={4} barCategoryGap="22%" margin={{ top: 8, right: 6, left: 0, bottom: 0 }}>
        <defs>{series.map((s) => (
          <linearGradient key={s.key} id={`${id}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={s.color} stopOpacity={1} /><stop offset="100%" stopColor={s.color} stopOpacity={0.45} />
          </linearGradient>))}</defs>
        <CartesianGrid vertical={false} strokeDasharray="3 6" stroke="hsl(var(--border))" />
        <XAxis dataKey={xKey} {...axis} /><YAxis {...axis} width={46} tickFormatter={(v) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(v % 1000 ? 1 : 0)}k` : String(v))} />
        <Tooltip content={<ChartTip currency={currency} />} cursor={{ fill: "hsl(var(--primary) / .07)", radius: 8 }} />
        {series.length > 1 && <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />}
        {series.map((s) => <Bar key={s.key} dataKey={s.key} name={s.name} fill={`url(#${id}-${s.key})`} radius={[8, 8, 3, 3]} maxBarSize={30} animationDuration={900} />)}
      </BarChart>
    </ResponsiveContainer></div>
  );
}

/** Donut with centre total + legend. */
export function Donut({ items, currency, center }: { items: { name: string; value: number }[]; currency: string; center: string }) {
  const total = items.reduce((a, b) => a + b.value, 0);
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="relative h-44 w-44 shrink-0">
        <ResponsiveContainer><PieChart>
          <Pie data={items} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="96%" paddingAngle={3} cornerRadius={7} stroke="none" animationDuration={1000}>
            {items.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
          </Pie>
          <Tooltip content={<ChartTip currency={currency} />} />
        </PieChart></ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[11px] text-subtle">{center}</span><b className="font-display text-base">{money(total, currency)}</b>
        </div>
      </div>
      <ul className="w-full min-w-0 flex-1 space-y-2 text-xs">
        {items.map((p, i) => (
          <li key={p.name} className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-2"><i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} /><span className="truncate">{p.name}</span></span>
            <span className="shrink-0 font-semibold">{total ? Math.round((p.value / total) * 100) : 0}%</span>
          </li>))}
      </ul>
    </div>
  );
}

/** Radial progress gauge (goals). */
export function Gauge({ pct, color = "hsl(var(--primary))", label, className }: { pct: number; color?: string; label?: string; className?: string }) {
  const r = 42, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, pct));
  return (
    <div className={cn("relative h-24 w-24", className)}>
      <svg viewBox="0 0 100 100" className="-rotate-90"><circle cx="50" cy="50" r={r} fill="none" stroke="hsl(var(--muted))" strokeWidth="9" />
        <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c - (c * p) / 100}
          style={{ transition: "stroke-dashoffset 1.2s cubic-bezier(.2,.8,.2,1)", filter: `drop-shadow(0 0 6px ${color})` }} /></svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center"><b className="font-display text-lg leading-none">{Math.round(p)}%</b>{label && <span className="mt-0.5 text-[10px] text-subtle">{label}</span>}</div>
    </div>
  );
}

/** Tiny sparkline for stat cards. */
export function Sparkline({ values, color = "hsl(var(--primary))" }: { values: number[]; color?: string }) {
  const id = useId().replace(/:/g, "");
  if (values.length < 2) return null;
  const data = values.map((v, i) => ({ i, v }));
  return (
    <div className="h-10 w-24"><ResponsiveContainer><AreaChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity={0.4} /><stop offset="1" stopColor={color} stopOpacity={0} /></linearGradient></defs>
      <Area type="monotone" dataKey="v" stroke={color} strokeWidth={2} fill={`url(#${id})`} dot={false} isAnimationActive animationDuration={900} />
    </AreaChart></ResponsiveContainer></div>
  );
}


/** Cumulative month-to-date actuals + projected end-of-month trajectory against a monthly target. */
export function ForecastChart({
  data,
  target,
  currency,
  height = 240,
}: {
  data: { day: string; actual?: number | null; projected?: number | null }[];
  target?: number;
  currency: string;
  height?: number;
}) {
  const id = useId().replace(/:/g, "");
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={`${id}-act`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.35} />
              <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} strokeDasharray="3 6" stroke="hsl(var(--border))" />
          <XAxis dataKey="day" {...axis} interval="preserveStartEnd" />
          <YAxis {...axis} width={48} tickFormatter={(v) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(v % 1000 ? 1 : 0)}k` : String(v))} />
          <Tooltip content={<ChartTip currency={currency} />} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          {target && target > 0 ? (
            <ReferenceLine y={target} stroke="hsl(var(--success))" strokeDasharray="4 4" label={{ value: `Target: ${money(target, currency)}`, position: "insideTopRight", fill: "hsl(var(--success))", fontSize: 11 }} />
          ) : null}
          <Area type="monotone" dataKey="actual" name="Actual (MTD)" stroke="hsl(var(--primary))" strokeWidth={2.5} fill={`url(#${id}-act)`} connectNulls={false} dot={false} />
          <Line type="monotone" dataKey="projected" name="Projected pace" stroke="hsl(var(--accent))" strokeWidth={2.2} strokeDasharray="5 5" dot={false} connectNulls />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
