import { FaWhatsapp } from "react-icons/fa6";
import { useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import { toast } from "sonner";
import { Briefcase, Mail, Building2, MessageCircle, Phone, Search, Users } from "lucide-react";
import { Badge, Button, Card, EmptyState, Input } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/dialog";
import { Field } from "@/components/ui/form";
import { useStore } from "@/store/store";
import { useExtras } from "@/lib/workspaceExtras";
import { openWhatsApp } from "@/lib/whatsapp";
import { convertAmount } from "@/lib/currency";
import { money } from "@/lib/utils";
import type { Order } from "@/store/types";

interface ClientSummary {
  key: string;
  name: string;
  orders: Order[];
  totalRevenue: number;
  outstanding: number;
  activeCount: number;
  lastActivity: string;
}

export default function Clients() {
  const { data } = useStore();
  const { extras, updateClientProfile } = useExtras();
  const [q, setQ] = useState("");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const base = data.settings.currency;
  const val = (amt: number, cur: string) =>
    extras.useConversion ? convertAmount(amt, cur, base, extras.exchangeRates) : cur === base ? amt : 0;

  const clients = useMemo<ClientSummary[]>(() => {
    const map = new Map<string, ClientSummary>();
    const ensure = (rawName: string) => {
      const clean = rawName.trim();
      const key = clean.toLowerCase();
      if (!map.has(key)) {
        map.set(key, { key, name: clean, orders: [], totalRevenue: 0, outstanding: 0, activeCount: 0, lastActivity: "" });
      }
      return map.get(key)!;
    };

    data.orders.forEach((o) => {
      if (!o.client?.trim()) return;
      const c = ensure(o.client);
      c.orders.push(o);
      if (o.delivery !== "cancelled") {
        c.totalRevenue += val(o.net, o.currency);
        if (o.payment !== "paid") {
          const paid = extras.orderPayments.filter((p) => p.orderId === o.id).reduce((sum, p) => sum + p.amount, 0);
          c.outstanding += val(Math.max(0, o.net - paid), o.currency);
        }
        if (o.delivery === "active" || o.delivery === "pending") c.activeCount += 1;
      }
      if (!c.lastActivity || o.orderDate > c.lastActivity) c.lastActivity = o.orderDate;
    });

    data.income.forEach((i) => {
      if (!i.source?.trim()) return;
      const key = i.source.trim().toLowerCase();
      if (map.has(key)) {
        const c = map.get(key)!;
        if (!c.lastActivity || i.date > c.lastActivity) c.lastActivity = i.date;
      } else {
        const c = ensure(i.source);
        c.totalRevenue += val(i.amount, i.currency);
        c.lastActivity = i.date;
      }
    });

    const s = q.trim().toLowerCase();
    return [...map.values()]
      .filter((c) => {
        if (!s) return true;
        const p = extras.clientProfiles[c.key];
        return (
          c.name.toLowerCase().includes(s) ||
          (p?.company ?? "").toLowerCase().includes(s) ||
          (p?.email ?? "").toLowerCase().includes(s)
        );
      })
      .sort((a, b) => b.totalRevenue - a.totalRevenue);
  }, [data.orders, data.income, q, extras.clientProfiles, extras.orderPayments, extras.useConversion, extras.exchangeRates, base]); // eslint-disable-line

  const selected = clients.find((c) => c.key === selectedKey) ?? null;

  const openClient = (c: ClientSummary) => {
    const p = extras.clientProfiles[c.key] || {};
    setEmail(p.email ?? "");
    setCompany(p.company ?? "");
    setPhone(p.phone ?? "");
    setNotes(p.notes ?? "");
    setSelectedKey(c.key);
  };

  const saveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    updateClientProfile(selected.key, { email: email.trim(), company: company.trim(), phone: phone.trim(), notes: notes.trim() });
    toast.success("Client details saved");
  };

  const totalOutstanding = clients.reduce((s, c) => s + c.outstanding, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-subtle">Directory of clients aggregated from your orders and income.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-subtle">Total clients</p>
          <p className="mt-1 text-xl font-semibold">{clients.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-subtle">Active client projects</p>
          <p className="mt-1 text-xl font-semibold">{clients.reduce((s, c) => s + c.activeCount, 0)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-subtle">Outstanding across clients ({base})</p>
          <p className="mt-1 text-xl font-semibold text-warn">{money(totalOutstanding, base)}</p>
        </Card>
      </div>

      <Card>
        <div className="flex items-center gap-2 border-b p-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-subtle" />
            <Input className="pl-9" placeholder="Search client, company, or email…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>

        {clients.length === 0 ? (
          <EmptyState icon={Users} title="No clients yet" hint="Clients appear automatically when you add orders or income with a client/source name." />
        ) : (
          <div className="overflow-x-auto px-3 pt-3">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-subtle">
                <tr>
                  <th className="pb-2 pr-4 font-medium">Client</th>
                  <th className="pb-2 pr-4 font-medium">Orders</th>
                  <th className="pb-2 pr-4 font-medium">Active</th>
                  <th className="pb-2 pr-4 font-medium">Total net ({base})</th>
                  <th className="pb-2 pr-4 font-medium">Outstanding</th>
                  <th className="pb-2 font-medium">Last activity</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {clients.map((c) => {
                  const p = extras.clientProfiles[c.key];
                  return (
                    <tr key={c.key} onClick={() => openClient(c)} className="cursor-pointer hover:bg-muted/50">
                      <td className="py-2.5 pr-4">
                        <p className="font-medium">{c.name}</p>
                        {(p?.company || p?.email) && (
                          <p className="text-xs text-subtle">{[p.company, p.email].filter(Boolean).join(" · ")}</p>
                        )}
                      </td>
                      <td className="pr-4">{c.orders.length}</td>
                      <td className="pr-4">{c.activeCount > 0 ? <Badge tone="primary">{c.activeCount} active</Badge> : "0"}</td>
                      <td className="pr-4 font-medium text-success">{money(c.totalRevenue, base)}</td>
                      <td className="pr-4">{c.outstanding > 0 ? <span className="font-medium text-warn">{money(c.outstanding, base)}</span> : "—"}</td>
                      <td className="text-subtle">{c.lastActivity ? format(parseISO(c.lastActivity), "MMM d, yyyy") : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal side open={!!selected} onOpenChange={(o) => !o && setSelectedKey(null)} title={selected?.name ?? ""} description="Client profile & order history">
        {selected && (
          <div className="space-y-5 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3">
              <div><p className="text-xs text-subtle">Total net</p><p className="font-semibold text-success">{money(selected.totalRevenue, base)}</p></div>
              <div><p className="text-xs text-subtle">Outstanding</p><p className="font-semibold text-warn">{money(selected.outstanding, base)}</p></div>
            </div>

            <form onSubmit={saveProfile} className="space-y-3">
              <Field label="Company">
                <div className="relative"><Building2 className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-subtle" /><Input className="pl-9" value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Company name" /></div>
              </Field>
              <Field label="Email">
                <div className="relative"><Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-subtle" /><Input type="email" className="pl-9" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="client@company.com" /></div>
              </Field>
              <Field label="WhatsApp / Phone">
                <div className="relative"><Phone className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-subtle" /><Input className="pl-9" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+923001234567" /></div>
              </Field>
              <Field label="Client notes">
                <textarea rows={2} className="w-full rounded-md border bg-surface px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Preferences, billing terms, timezone…" />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" size="sm" variant="primary">Save client details</Button>
                <Button type="button" size="sm" onClick={() => openWhatsApp(phone, `Hi ${selected.name}, reaching out from ${data.settings.name || "OrdinaDeck"}.`)}><FaWhatsapp className="h-3.5 w-3.5 text-[#25D366]" />WhatsApp</Button>
              </div>
            </form>

            <div>
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-subtle"><Briefcase className="h-3.5 w-3.5" />Orders ({selected.orders.length})</p>
              {selected.orders.length === 0 ? <p className="text-xs text-subtle">No orders linked yet.</p> : (
                <ul className="divide-y rounded-lg border">
                  {selected.orders.map((o) => (
                    <li key={o.id} className="flex items-center justify-between px-3 py-2 text-xs">
                      <div className="min-w-0 pr-2">
                        <p className="truncate font-medium text-fg">{o.title}</p>
                        <p className="text-subtle">{format(parseISO(o.orderDate), "MMM d, yyyy")} · {o.marketplace}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-medium">{money(o.net, o.currency)}</p>
                        <Badge tone={o.payment === "paid" ? "success" : "warn"}>{o.payment}</Badge>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
