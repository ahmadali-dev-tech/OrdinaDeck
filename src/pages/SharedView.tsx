import { useSearchParams } from "react-router-dom";
import { CheckCircle2, Clock3, FileText, FolderOpen, Paperclip, Printer, ShieldCheck } from "lucide-react";
import { parseShareParam } from "@/lib/shareLink";
import { money } from "@/lib/utils";
import { Button } from "@/components/ui/primitives";
import { BrandMark } from "@/components/brand/BrandMark";

const STEPS = [
  { id: "pending", label: "Pending" },
  { id: "active", label: "In Progress" },
  { id: "completed", label: "Completed" },
];

const formatBytes = (n: number) => {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
};

export default function SharedView() {
  const [params] = useSearchParams();
  const doc = parseShareParam(params.get("d"));

  if (!doc) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-bg p-6 text-center">
        <BrandMark className="mb-4 h-10 w-10" />
        <h1 className="text-xl font-bold">Invalid or expired link</h1>
        <p className="mt-2 max-w-sm text-sm text-subtle">
          This OrdinaDeck link could not be read. Ask the sender for a fresh link.
        </p>
      </div>
    );
  }

  const isQuote = doc.kind === "quote";
  const isPortal = doc.kind === "portal";
  const payStatus = (doc.paymentStatus || doc.status || "").toLowerCase();
  const payBadgeClass =
    payStatus === "paid"
      ? "bg-success/15 text-success"
      : payStatus === "overdue"
        ? "bg-danger/15 text-danger"
        : "bg-primary-soft text-primary";

  const orderStatus = (doc.orderStatus || "active").toLowerCase();
  const activeStepIdx = orderStatus === "completed" ? 2 : orderStatus === "active" ? 1 : 0;

  return (
    <div className="min-h-screen bg-bg px-4 py-8 text-fg sm:py-12">
      <div className="mx-auto max-w-2xl space-y-6 rounded-3xl border border-border bg-surface p-6 shadow-xl sm:p-10">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/70 pb-6">
          <div className="flex items-center gap-3">
            <BrandMark className="h-9 w-9" />
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[.16em] text-primary">
                {isPortal ? "Client Portal · Read-Only" : isQuote ? "Proposal / Quote" : "Invoice"}
              </p>
              <h1 className="text-xl font-bold tracking-tight">{doc.workspaceName || "OrdinaDeck Workspace"}</h1>
            </div>
          </div>
          <div className="text-right">
            <p className="font-mono text-xs font-semibold text-subtle">{doc.number}</p>
            <span className={`mt-1 inline-block rounded-full px-3 py-0.5 text-[11px] font-semibold uppercase ${payBadgeClass}`}>
              {doc.paymentStatus || doc.status}
            </span>
          </div>
        </div>

        {isPortal && (
          <div className="rounded-2xl border border-border/70 bg-muted/30 p-4">
            <div className="mb-3 flex items-center justify-between text-xs">
              <span className="font-bold uppercase tracking-wider text-subtle">Order Status</span>
              <span className="inline-flex items-center gap-1 font-semibold capitalize text-fg">
                {orderStatus === "completed" ? <CheckCircle2 className="h-3.5 w-3.5 text-success" /> : <Clock3 className="h-3.5 w-3.5 text-primary" />}
                {orderStatus}
              </span>
            </div>
            {orderStatus === "cancelled" ? (
              <p className="text-xs font-medium text-danger">This order has been cancelled.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {STEPS.map((step, i) => {
                  const done = i <= activeStepIdx;
                  return (
                    <div key={step.id} className="space-y-1.5">
                      <div className={`h-1.5 w-full rounded-full ${done ? "bg-primary" : "bg-border"}`} />
                      <p className={`text-[11px] font-medium ${done ? "text-fg" : "text-subtle"}`}>{step.label}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl bg-muted/40 p-4">
            <p className="text-[10px] font-bold uppercase tracking-[.12em] text-subtle">
              {isQuote ? "Prepared For" : "Billed To"}
            </p>
            <p className="mt-1 text-sm font-bold">{doc.client || "Client"}</p>
            {doc.clientCompany && <p className="text-xs text-subtle">{doc.clientCompany}</p>}
            {doc.clientEmail && <p className="text-xs text-subtle">{doc.clientEmail}</p>}
          </div>
          <div className="rounded-2xl bg-muted/40 p-4">
            <p className="text-[10px] font-bold uppercase tracking-[.12em] text-subtle">Details</p>
            <p className="mt-1 text-xs text-fg">
              Issued: <span className="font-semibold">{doc.date}</span>
            </p>
            {doc.dueDate && (
              <p className="mt-0.5 text-xs text-fg">
                {isQuote ? "Valid until" : "Due"}: <span className="font-semibold">{doc.dueDate}</span>
              </p>
            )}
            {doc.marketplace && (
              <p className="mt-0.5 text-xs text-fg">
                Platform: <span className="font-semibold">{doc.marketplace}</span>
              </p>
            )}
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-border/70">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50 text-[11px] uppercase tracking-wider text-subtle">
              <tr>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-border/60">
                <td className="px-4 py-4">
                  <div className="flex items-center gap-2 font-semibold">
                    <FileText className="h-4 w-4 text-primary" />
                    {doc.title}
                  </div>
                  {doc.notes && <p className="mt-1.5 whitespace-pre-wrap text-xs text-subtle">{doc.notes}</p>}
                </td>
                <td className="px-4 py-4 text-right font-semibold tabular-nums">
                  {money(doc.amount, doc.currency)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {isPortal && doc.milestones && doc.milestones.length > 0 && (
          <div className="rounded-2xl border border-border/70 p-4">
            <p className="mb-2.5 text-[11px] font-bold uppercase tracking-[.12em] text-subtle">Payment History &amp; Milestones</p>
            <ul className="divide-y divide-border/60 text-xs">
              {doc.milestones.map((m, idx) => (
                <li key={idx} className="flex items-center justify-between py-2">
                  <span>
                    <span className="font-semibold text-fg">{m.label}</span>
                    <span className="ml-2 text-subtle">{m.paidDate}</span>
                  </span>
                  <span className="font-semibold text-success tabular-nums">{money(m.amount, doc.currency)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-col items-end gap-1.5">
          {isPortal && typeof doc.paidAmount === "number" && doc.paidAmount > 0 && payStatus !== "paid" && (
            <div className="flex w-full max-w-xs items-center justify-between text-xs text-success">
              <span>Paid</span>
              <span className="font-semibold tabular-nums">− {money(doc.paidAmount, doc.currency)}</span>
            </div>
          )}
          <div className="flex w-full max-w-xs items-center justify-between border-t-2 border-fg pt-3 text-base font-bold">
            <span>{payStatus === "paid" ? "Total Paid" : isPortal && typeof doc.remainingAmount === "number" ? "Balance Due" : "Total"}</span>
            <span className="tabular-nums">
              {money(
                payStatus === "paid"
                  ? doc.amount
                  : isPortal && typeof doc.remainingAmount === "number"
                    ? doc.remainingAmount
                    : doc.amount,
                doc.currency,
              )}
            </span>
          </div>
        </div>

        {isPortal && (
          <div className="rounded-2xl border border-border/70 bg-muted/20 p-4">
            <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[.12em] text-subtle">
              <FolderOpen className="h-3.5 w-3.5 text-primary" />
              Project Files &amp; Deliverables
            </div>
            {doc.files && doc.files.length > 0 ? (
              <ul className="divide-y divide-border/60 text-xs">
                {doc.files.map((f, idx) => (
                  <li key={idx} className="flex items-center justify-between gap-2 py-2">
                    <span className="flex min-w-0 items-center gap-2 font-medium text-fg">
                      <Paperclip className="h-3.5 w-3.5 shrink-0 text-subtle" />
                      <span className="truncate">{f.name}</span>
                    </span>
                    <span className="shrink-0 text-subtle">{formatBytes(f.size)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-subtle">No files attached to this order yet.</p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-5 print:hidden">
          <p className="inline-flex items-center gap-1.5 text-xs text-subtle">
            <ShieldCheck className="h-3.5 w-3.5 text-primary" />
            Read-only portal · Powered by OrdinaDeck
          </p>
          <Button size="sm" variant="primary" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            Print / Save PDF
          </Button>
        </div>
      </div>
    </div>
  );
}
