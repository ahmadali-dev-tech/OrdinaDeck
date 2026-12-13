import { useState } from "react";
import { format, parseISO } from "date-fns";
import { ExternalLink, Link2, Mail, Printer } from "lucide-react";
import { FaWhatsapp } from "react-icons/fa6";
import { toast } from "sonner";
import { buildShareUrl } from "@/lib/shareLink";
import { isInvoiceOverdue } from "@/lib/digest";
import { openWhatsApp, orderWhatsAppMessage } from "@/lib/whatsapp";
import { Modal } from "@/components/ui/dialog";
import { Badge, Button, Input, Checkbox } from "@/components/ui/primitives";
import { money } from "@/lib/utils";
import type { Order } from "@/store/types";
import type { AttachmentItem, ClientProfile, OrderPayment } from "@/lib/workspaceExtras";

export function InvoiceModal({
  order,
  workspaceName,
  clientProfile,
  payments = [],
  attachments = [],
  onSendEmail,
  open,
  onOpenChange,
}: {
  order: Order | null;
  workspaceName: string;
  clientProfile?: ClientProfile;
  payments?: OrderPayment[];
  attachments?: AttachmentItem[];
  onSendEmail?: (order: Order, remaining: number) => void;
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
  const overdue = isInvoiceOverdue(order);
  const displayStatus = overdue ? "overdue" : order.payment;
  const statusTone = displayStatus === "paid" ? "success" : displayStatus === "overdue" ? "danger" : "warn";
  const paidSum = order.payment === "paid" ? total : payments.reduce((s, p) => s + p.amount, 0);
  const remaining = Math.max(0, total - paidSum);

  const printInvoice = () => {
    const w = window.open("", "_blank", "width=820,height=900");
    if (!w) {
      window.print();
      return;
    }
    const esc = (s: string) =>
      s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const badgeBg = displayStatus === "paid" ? "#dcfce7" : displayStatus === "overdue" ? "#fee2e2" : "#fef3c7";
    const badgeColor = displayStatus === "paid" ? "#15803d" : displayStatus === "overdue" ? "#b91c1c" : "#b45309";
    w.document.write(`<!doctype html><html><head><title>${esc(number)} - ${esc(order.title)}</title>
      <style>
        body { font-family: Inter, system-ui, sans-serif; color: #111827; margin: 48px; line-height: 1.5; }
        .row { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; }
        .muted { color: #6b7280; font-size: 13px; }
        h1 { font-size: 26px; margin: 0 0 4px; letter-spacing: -0.02em; }
        .badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; text-transform: uppercase; background: ${badgeBg}; color: ${badgeColor}; }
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
          <div class="muted" style="margin-top:4px"><span class="badge">${esc(displayStatus)}</span></div>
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
          ${order.dueDate ? `<div class="muted">Due date: <strong style="color:${overdue ? "#b91c1c" : "#111827"}">${format(parseISO(order.dueDate), "MMM d, yyyy")}</strong></div>` : ""}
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
        ${paidSum > 0 && order.payment !== "paid" ? `<div><span class="muted">Paid</span><span>−${esc(money(paidSum, order.currency))}</span></div>` : ""}
        <div class="grand"><span>${order.payment === "paid" ? "Total Paid" : "Balance Due"}</span><span>${esc(money(order.payment === "paid" ? total : remaining, order.currency))}</span></div>
      </div>
      ${order.notes ? `<div style="margin-top:40px"><div class="muted" style="font-size:11px;text-transform:uppercase">Notes</div><div class="muted" style="margin-top:4px">${esc(order.notes)}</div></div>` : ""}
      <script>window.onload = () => { window.print(); }</script>
      </body></html>`);
    w.document.close();
  };

  const copyPortalLink = () => {
    const url = buildShareUrl({
      kind: "portal",
      number,
      title: order.title,
      client: order.client,
      clientCompany: clientProfile?.company,
      clientEmail: clientProfile?.email,
      workspaceName,
      currency: order.currency,
      amount: total,
      date: order.orderDate,
      dueDate: order.dueDate,
      status: displayStatus,
      orderStatus: order.delivery,
      paymentStatus: displayStatus,
      marketplace: order.marketplace,
      paidAmount: paidSum,
      remainingAmount: remaining,
      notes: order.description || order.notes,
      milestones: payments.map((p) => ({ label: p.label, amount: p.amount, paidDate: p.paidDate })),
      files: attachments.map((a) => ({
        name: a.fileName,
        size: a.fileSize,
        mimeType: a.mimeType,
      })),
    });
    void navigator.clipboard?.writeText(url);
    toast.success("Read-only client portal link copied");
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Invoice preview" description="Review status, share client portal link, or print as PDF.">
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/40 p-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-subtle">Invoice #</span>
            <Input className="h-9 w-44 text-xs" value={invoiceNo || number} onChange={(e) => setInvoiceNo(e.target.value)} />
          </div>
          <Checkbox labelClassName="text-xs" label={`Deduct platform fee (${order.feePct}%)`} checked={showFee} onChange={(e) => setShowFee(e.target.checked)} />
        </div>

        <div className="rounded-lg border bg-surface p-5 space-y-4">
          <div className="flex items-start justify-between border-b pb-4">
            <div>
              <p className="text-lg font-bold tracking-tight">INVOICE</p>
              <p className="text-xs text-subtle">{number}</p>
            </div>
            <div className="text-right">
              <p className="font-semibold">{workspaceName || "OrdinaDeck Workspace"}</p>
              <Badge tone={statusTone} className="mt-1 uppercase">{displayStatus}</Badge>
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
              {order.dueDate && (
                <p className="text-subtle">
                  Due date: <span className={overdue ? "font-semibold text-danger" : "text-fg font-medium"}>{format(parseISO(order.dueDate), "MMM d, yyyy")}</span>
                </p>
              )}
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
            {paidSum > 0 && order.payment !== "paid" && (
              <div className="flex justify-between border-t py-2 text-xs text-success">
                <span>Paid so far</span>
                <span>− {money(paidSum, order.currency)}</span>
              </div>
            )}
            <div className="flex justify-between border-t pt-3 font-semibold text-base">
              <span>{order.payment === "paid" ? "Total Paid" : "Balance Due"}</span>
              <span>{money(order.payment === "paid" ? total : remaining, order.currency)}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {order.payment !== "paid" && (
            <>
              <Button
                size="sm"
                onClick={() => openWhatsApp(clientProfile?.phone, orderWhatsAppMessage(order, remaining, workspaceName))}
              >
                <FaWhatsapp className="h-3.5 w-3.5 text-[#25D366]" />Remind on WhatsApp
              </Button>
              {onSendEmail && (
                <Button size="sm" onClick={() => onSendEmail(order, remaining)}>
                  <Mail className="h-3.5 w-3.5 text-primary" />Email Reminder
                </Button>
              )}
            </>
          )}
          <Button variant="outline" size="sm" onClick={copyPortalLink}>
            <ExternalLink className="h-3.5 w-3.5" />Client Portal Link
          </Button>
          <Button
            variant="outline"
            size="sm"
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
                status: displayStatus,
                notes: order.description,
              });
              void navigator.clipboard?.writeText(url);
              toast.success("Shareable invoice link copied");
            }}
          >
            <Link2 className="h-3.5 w-3.5" />Invoice Link
          </Button>
          <Button variant="primary" size="sm" onClick={printInvoice}><Printer className="h-3.5 w-3.5" />Print / PDF</Button>
        </div>
      </div>
    </Modal>
  );
}
