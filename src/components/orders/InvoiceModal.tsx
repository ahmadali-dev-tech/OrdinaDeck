import { useState } from "react";
import { format, parseISO } from "date-fns";
import { Printer, Link2 } from "lucide-react";
import { toast } from "sonner";
import { buildShareUrl } from "@/lib/shareLink";
import { Modal } from "@/components/ui/dialog";
import { Badge, Button, Input } from "@/components/ui/primitives";
import { money } from "@/lib/utils";
import type { Order } from "@/store/types";
import type { ClientProfile } from "@/lib/workspaceExtras";

export function InvoiceModal({
  order,
  workspaceName,
  clientProfile,
  open,
  onOpenChange,
}: {
  order: Order | null;
  workspaceName: string;
  clientProfile?: ClientProfile;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [showFee, setShowFee] = useState(false);
  const [invoiceNo, setInvoiceNo] = useState(() =>
    order ? `INV-${order.orderDate.replace(/-/g, "").slice(0, 6)}-${order.id.slice(0, 4).toUpperCase()}` : ""
  );

  if (!order) return null;
  const number = invoiceNo || `INV-${order.orderDate.replace(/-/g, "").slice(0, 6)}-${order.id.slice(0, 4).toUpperCase()}`;
  const total = showFee ? order.net : order.gross;

  const printInvoice = () => {
    const w = window.open("", "_blank", "width=820,height=900");
    if (!w) {
      window.print();
      return;
    }
    const esc = (s: string) =>
      s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    w.document.write(`<!doctype html><html><head><title>${esc(number)} - ${esc(order.title)}</title>
      <style>
        body { font-family: Inter, system-ui, sans-serif; color: #111827; margin: 48px; line-height: 1.5; }
        .row { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; }
        .muted { color: #6b7280; font-size: 13px; }
        h1 { font-size: 26px; margin: 0 0 4px; letter-spacing: -0.02em; }
        .badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 600; text-transform: uppercase; background: #eef2ff; color: #4f46e5; }
        table { width: 100%; border-collapse: collapse; margin-top: 32px; }
        th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #6b7280; border-bottom: 1px solid #e5e7eb; padding: 10px 0; }
        td { padding: 14px 0; border-bottom: 1px solid #f3f4f6; font-size: 14px; }
        .right { text-align: right; font-variant-numeric: tabular-nums; }
        .totals { margin-top: 24px; margin-left: auto; width: 280px; }
        .totals div { display: flex; justify-content: space-between; padding: 6px 0; font-size: 14px; }
        .totals .grand { border-top: 2px solid #111827; margin-top: 8px; padding-top: 10px; font-weight: 700; font-size: 16px; }
        @media print { body { margin: 24px; } }
      </style></head><body>
      <div class="row">
        <div>
          <h1>INVOICE</h1>
          <div class="muted">${esc(number)}</div>
        </div>
        <div style="text-align:right">
          <div style="font-weight:700;font-size:16px">${esc(workspaceName || "OrdinaDeck Workspace")}</div>
          <div class="muted" style="margin-top:4px"><span class="badge">${esc(order.payment)}</span></div>
        </div>
      </div>
      <div class="row" style="margin-top:36px">
        <div>
          <div class="muted" style="font-size:11px;text-transform:uppercase;letter-spacing:.06em">Bill to</div>
          <div style="font-weight:600;margin-top:4px">${esc(order.client || "Client")}</div>
          ${clientProfile?.company ? `<div class="muted">${esc(clientProfile.company)}</div>` : ""}
          ${clientProfile?.email ? `<div class="muted">${esc(clientProfile.email)}</div>` : ""}
        </div>
        <div style="text-align:right">
          <div class="muted">Issue date: <strong style="color:#111827">${format(parseISO(order.orderDate), "MMM d, yyyy")}</strong></div>
          ${order.dueDate ? `<div class="muted">Due date: <strong style="color:#111827">${format(parseISO(order.dueDate), "MMM d, yyyy")}</strong></div>` : ""}
          <div class="muted">Platform: ${esc(order.marketplace)}</div>
        </div>
      </div>
      <table>
        <thead><tr><th>Description</th><th class="right">Amount</th></tr></thead>
        <tbody>
          <tr>
            <td><strong>${esc(order.title)}</strong>${order.description ? `<div class="muted" style="margin-top:4px">${esc(order.description)}</div>` : ""}</td>
            <td class="right">${esc(money(order.gross, order.currency))}</td>
          </tr>
        </tbody>
      </table>
      <div class="totals">
        <div><span class="muted">Subtotal</span><span>${esc(money(order.gross, order.currency))}</span></div>
        ${showFee ? `<div><span class="muted">Platform fee (${order.feePct}%)</span><span>−${esc(money(order.fee, order.currency))}</span></div>` : ""}
        <div class="grand"><span>Total</span><span>${esc(money(total, order.currency))}</span></div>
      </div>
      ${order.notes ? `<div style="margin-top:40px"><div class="muted" style="font-size:11px;text-transform:uppercase">Notes</div><div class="muted" style="margin-top:4px">${esc(order.notes)}</div></div>` : ""}
      <script>window.onload = () => { window.print(); }</script>
      </body></html>`);
    w.document.close();
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Invoice preview" description="Review details and print or save as PDF.">
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/40 p-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-subtle">Invoice #</span>
            <Input className="h-8 w-44 text-xs" value={invoiceNo || number} onChange={(e) => setInvoiceNo(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" className="h-3.5 w-3.5" checked={showFee} onChange={(e) => setShowFee(e.target.checked)} />
            Deduct platform fee ({order.feePct}%)
          </label>
        </div>

        <div className="rounded-lg border bg-surface p-5 space-y-4">
          <div className="flex items-start justify-between border-b pb-4">
            <div>
              <p className="text-lg font-bold tracking-tight">INVOICE</p>
              <p className="text-xs text-subtle">{number}</p>
            </div>
            <div className="text-right">
              <p className="font-semibold">{workspaceName || "OrdinaDeck Workspace"}</p>
              <Badge tone={order.payment === "paid" ? "success" : "warn"} className="mt-1">{order.payment}</Badge>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 text-xs">
            <div>
              <p className="font-medium text-subtle">Bill to</p>
              <p className="mt-0.5 text-sm font-semibold">{order.client || "Client"}</p>
              {clientProfile?.company && <p className="text-subtle">{clientProfile.company}</p>}
              {clientProfile?.email && <p className="text-subtle">{clientProfile.email}</p>}
            </div>
            <div className="sm:text-right space-y-0.5">
              <p className="text-subtle">Issue date: <span className="text-fg font-medium">{format(parseISO(order.orderDate), "MMM d, yyyy")}</span></p>
              {order.dueDate && <p className="text-subtle">Due date: <span className="text-fg font-medium">{format(parseISO(order.dueDate), "MMM d, yyyy")}</span></p>}
              <p className="text-subtle">Platform: {order.marketplace}</p>
            </div>
          </div>

          <div className="border-t pt-3">
            <div className="flex justify-between text-xs font-medium text-subtle pb-2">
              <span>Item</span><span>Amount</span>
            </div>
            <div className="flex justify-between gap-4 border-t py-2.5">
              <div>
                <p className="font-medium">{order.title}</p>
                {order.description && <p className="text-xs text-subtle">{order.description}</p>}
              </div>
              <span className="font-medium">{money(order.gross, order.currency)}</span>
            </div>
            {showFee && (
              <div className="flex justify-between border-t py-2 text-xs text-subtle">
                <span>Platform fee ({order.feePct}%)</span>
                <span className="text-danger">− {money(order.fee, order.currency)}</span>
              </div>
            )}
            <div className="flex justify-between border-t pt-3 font-semibold text-base">
              <span>Total</span>
              <span>{money(total, order.currency)}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={() => onOpenChange(false)}>Close</Button>
          <Button
            variant="outline"
            onClick={() => {
              const url = buildShareUrl({
                kind: "invoice",
                number,
                title: order.title,
                client: order.client,
                workspaceName,
                currency: order.currency,
                amount: total,
                date: order.orderDate,
                dueDate: order.dueDate,
                status: order.payment,
                notes: order.description,
              });
              void navigator.clipboard?.writeText(url);
              toast.success("Shareable invoice link copied");
            }}
          >
            <Link2 className="h-4 w-4" />Copy share link
          </Button>
          <Button variant="primary" onClick={printInvoice}><Printer className="h-4 w-4" />Print / Save PDF</Button>
        </div>
      </div>
    </Modal>
  );
}
