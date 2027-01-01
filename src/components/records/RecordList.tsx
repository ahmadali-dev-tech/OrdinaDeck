import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Lock, Pencil, Search, Trash2 } from "lucide-react";
import { Button, Card, EmptyState, Input } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/dialog";
import { sel as selCls } from "@/components/ui/form";
import { cn } from "@/lib/utils";

export interface Col<T> { key: string; label: string; render: (r: T) => ReactNode; sort?: (r: T) => string | number; className?: string }
interface Props<T extends { id: string }> {
  rows: T[]; cols: Col<T>[]; text: (r: T) => string; dateOf?: (r: T) => string;
  filters?: { label: string; get: (r: T) => string }[]; defaultSort: { key: string; dir: 1 | -1 };
  onEdit: (r: T) => void; onDelete: (r: T) => void; deleteNote?: string;
  locked?: (r: T) => string | undefined; extra?: (r: T) => ReactNode;
  empty: { icon: React.ElementType; title: string; hint: string; action?: { label: string; onClick: () => void } }; toolbar?: ReactNode;
}
const PAGE = 10;

export function RecordList<T extends { id: string }>(p: Props<T>) {
  const [q, setQ] = useState(""); const [sel, setSel] = useState<Record<string, string>>({});
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const [sort, setSort] = useState(p.defaultSort); const [page, setPage] = useState(0); const [del, setDel] = useState<T | null>(null);
  useEffect(() => setPage(0), [q, sel, from, to]);
  const active = !!(q || from || to || Object.values(sel).some(Boolean));

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    const col = p.cols.find((c) => c.key === sort.key);
    return p.rows.filter((r) => {
      if (s && !p.text(r).toLowerCase().includes(s)) return false;
      if (p.filters?.some((f) => sel[f.label] && f.get(r) !== sel[f.label])) return false;
      const d = p.dateOf?.(r).slice(0, 10);
      return !(d && ((from && d < from) || (to && d > to)));
    }).sort((a, b) => {
      if (!col?.sort) return 0;
      const av = col.sort(a), bv = col.sort(b);
      return (typeof av === "number" ? av - (bv as number) : String(av).localeCompare(String(bv))) * sort.dir;
    });
  }, [p.rows, q, sel, from, to, sort]); // eslint-disable-line
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const slice = rows.slice(page * PAGE, page * PAGE + PAGE);

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <div className="relative min-w-[180px] flex-1"><Search className="pointer-events-none absolute left-3 top-[9px] h-[18px] w-[18px] text-subtle" /><Input className="h-9 pl-9" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {p.filters?.map((f) => (
          <select key={f.label} aria-label={f.label} className={cn(selCls, "h-9 w-auto")} value={sel[f.label] || ""} onChange={(e) => setSel({ ...sel, [f.label]: e.target.value })}>
            <option value="">{f.label}: all</option>{[...new Set(p.rows.map(f.get).filter(Boolean))].sort().map((o) => <option key={o}>{o}</option>)}</select>
        ))}
        {p.dateOf && <>
          <Input type="date" aria-label="From date" className="h-9 w-36" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input type="date" aria-label="To date" className="h-9 w-36" value={to} onChange={(e) => setTo(e.target.value)} /></>}
        {active && <Button size="sm" variant="ghost" onClick={() => { setQ(""); setSel({}); setFrom(""); setTo(""); }}>Clear</Button>}
        {p.toolbar}
      </div>
      {rows.length === 0 ? <EmptyState action={p.rows.length === 0 ? p.empty.action : undefined} icon={p.empty.icon} title={p.rows.length === 0 ? p.empty.title : "Nothing matches"} hint={p.rows.length === 0 ? p.empty.hint : "Try clearing the filters."} /> : (
        <div className="overflow-x-auto px-3 pt-3"><table className="w-full text-left text-sm">
          <thead className="text-xs text-subtle"><tr>
            {p.cols.map((c) => (<th key={c.key} className={"pb-2 pr-4 font-medium " + (c.className || "")}>
              {c.sort ? <button className="inline-flex items-center gap-1 hover:text-fg" onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? (-s.dir as 1 | -1) : 1 }))}>
                {c.label}{sort.key === c.key && (sort.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}</button> : c.label}</th>))}
            <th className="pb-2 text-right font-medium">Actions</th></tr></thead>
          <tbody className="divide-y">{slice.map((r) => {
            const lock = p.locked?.(r);
            return (<tr key={r.id}>
              {p.cols.map((c) => <td key={c.key} className={"py-2.5 pr-4 " + (c.className || "")}>{c.render(r)}</td>)}
              <td className="whitespace-nowrap text-right">
                {p.extra?.(r)}
                {lock ? <span title={lock} className="inline-flex h-8 w-8 items-center justify-center text-subtle"><Lock className="h-3.5 w-3.5" /></span> : <>
                  <Button variant="ghost" size="iconSm" aria-label="Edit" onClick={() => p.onEdit(r)}><Pencil className="h-3.5 w-3.5" /></Button>
                  <Button variant="ghost" size="iconSm" className="text-danger" aria-label="Delete" onClick={() => setDel(r)}><Trash2 className="h-3.5 w-3.5" /></Button></>}
              </td></tr>);
          })}</tbody>
        </table></div>
      )}
      {rows.length > PAGE && (
        <div className="flex items-center justify-between border-t p-3 text-xs text-subtle">
          <span>{page * PAGE + 1}–{Math.min(rows.length, (page + 1) * PAGE)} of {rows.length}</span>
          <div className="flex items-center gap-1"><Button size="sm" variant="ghost" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></Button>
            <span>Page {page + 1} / {pages}</span><Button size="sm" variant="ghost" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></Button></div>
        </div>
      )}
      <Modal open={!!del} onOpenChange={(o) => !o && setDel(null)} title="Delete this record?">
        <p className="text-sm text-subtle">{p.deleteNote || "This can't be undone."}</p>
        <div className="mt-5 flex justify-end gap-2"><Button onClick={() => setDel(null)}>Cancel</Button><Button variant="primary" className="bg-danger" onClick={() => { if (del) p.onDelete(del); setDel(null); }}>Delete</Button></div>
      </Modal>
    </Card>
  );
}
