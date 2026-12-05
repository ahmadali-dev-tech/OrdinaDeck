import { useSearchParams } from "react-router-dom";
import { Printer, FileText } from "lucide-react";
import { parseShareParam } from "@/lib/shareLink";
import { money } from "@/lib/utils";
import { Button } from "@/components/ui/primitives";
import { BrandMark } from "@/components/brand/BrandMark";

export default function SharedView() {
  const [params] = useSearchParams();
  const doc = parseShareParam(params.get("d"));

  if (!doc) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-bg p-6 text-center">
        <BrandMark className="mb-4 h-10 w-10" />
        <h1 className="text-xl font-bold">Invalid or expired link</h1>
        <p className="mt-2 max-w-sm text-sm text-subtle">
          This OrdinaDeck invoice or quote link could not be read. Ask the sender for a fresh link.
        </p>
      </div>
    );
  }

  const isQuote = doc.kind === "quote";

  return (
    <div className="min-h-screen bg-bg px-4 py-8 text-fg sm:py-12">
      <div className="mx-auto max-w-2xl rounded-3xl border border-border bg-surface p-6 shadow-xl sm:p-10">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/70 pb-6">
          <div className="flex items-center gap-3">
            <BrandMark className="h-9 w-9" />
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[.16em] text-primary">
                {isQuote ? "Proposal / Quote" : "Invoice"}
              </p>
              <h1 className="text-xl font-bold tracking-tight">{doc.workspaceName || "OrdinaDeck Workspace"}</h1>
            </div>
          </div>
          <div className="text-right">
            <p className="font-mono text-xs font-semibold text-subtle">{doc.number}</p>
            <span className="mt-1 inline-block rounded-full bg-primary-soft px-3 py-0.5 text-[11px] font-semibold uppercase text-primary">
              {doc.status}
            </span>
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl bg-muted/40 p-4">
            <p className="text-[10px] font-bold uppercase tracking-[.12em] text-subtle">
              {isQuote ? "Prepared For" : "Billed To"}
            </p>
            <p className="mt-1 text-sm font-bold">{doc.client || "Client"}</p>
          </div>
          <div className="rounded-2xl bg-muted/40 p-4">
            <p className="text-[10px] font-bold uppercase tracking-[.12em] text-subtle">Dates</p>
            <p className="mt-1 text-xs text-fg">
              Issued: <span className="font-semibold">{doc.date}</span>
            </p>
            {doc.dueDate && (
              <p className="mt-0.5 text-xs text-fg">
                {isQuote ? "Valid until" : "Due"}: <span className="font-semibold">{doc.dueDate}</span>
              </p>
            )}
          </div>
        </div>

        <div className="mt-6 overflow-hidden rounded-2xl border border-border/70">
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
                  {doc.notes && <p className="mt-1.5 text-xs text-subtle">{doc.notes}</p>}
                </td>
                <td className="px-4 py-4 text-right font-semibold tabular-nums">
                  {money(doc.amount, doc.currency)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="mt-6 flex flex-col items-end gap-2">
          <div className="flex w-full max-w-xs items-center justify-between border-t-2 border-fg pt-3 text-base font-bold">
            <span>Total</span>
            <span className="tabular-nums">{money(doc.amount, doc.currency)}</span>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-5 print:hidden">
          <p className="text-xs text-subtle">Powered by OrdinaDeck</p>
          <Button size="sm" variant="primary" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            Print / Save PDF
          </Button>
        </div>
      </div>
    </div>
  );
}
