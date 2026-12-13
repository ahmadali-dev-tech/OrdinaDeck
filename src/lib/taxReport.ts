import { format } from "date-fns";
import type { Data } from "@/store/types";
import type { WorkspaceExtras } from "./workspaceExtras";
import { convertAmount } from "./currency";
import { money } from "./utils";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function printTaxSummaryPdf(data: Data, extras: WorkspaceExtras, year: number): boolean {
  const cur = data.settings.currency;
  const taxPct = Math.max(0, extras.taxRatePct || 0);
  const val = (amt: number, c: string) =>
    extras.useConversion ? convertAmount(amt, c, cur, extras.exchangeRates) : c === cur ? amt : 0;

  const yearStr = String(year);
  const yearIncome = data.income.filter((i) => i.date.startsWith(yearStr));
  const yearExpenses = data.expenses.filter((e) => e.date.startsWith(yearStr));
  const yearOrders = data.orders.filter((o) => o.orderDate.startsWith(yearStr) && o.delivery !== "cancelled");

  const totalIncome = yearIncome.reduce((s, i) => s + val(i.amount, i.currency), 0);
  const totalExpenses = yearExpenses.reduce((s, e) => s + val(e.amount, e.currency), 0);
  const totalFees = yearOrders.reduce((s, o) => s + val(o.fee, o.currency), 0);
  const netProfit = totalIncome - totalExpenses;
  const taxBase = Math.max(0, netProfit);
  const estimatedTax = (taxBase * taxPct) / 100;
  const afterTaxProfit = netProfit - estimatedTax;

  const months = Array.from({ length: 12 }, (_, idx) => {
    const mk = `${yearStr}-${String(idx + 1).padStart(2, "0")}`;
    const label = format(new Date(year, idx, 1), "MMMM");
    const inc = yearIncome.filter((i) => i.date.startsWith(mk)).reduce((s, i) => s + val(i.amount, i.currency), 0);
    const exp = yearExpenses.filter((e) => e.date.startsWith(mk)).reduce((s, e) => s + val(e.amount, e.currency), 0);
    const prof = inc - exp;
    const tax = prof > 0 ? (prof * taxPct) / 100 : 0;
    return { label, inc, exp, prof, tax };
  });

  const expCats: Record<string, number> = {};
  yearExpenses.forEach((e) => {
    const k = e.category || "Other";
    expCats[k] = (expCats[k] || 0) + val(e.amount, e.currency);
  });
  const catRows = Object.entries(expCats).sort((a, b) => b[1] - a[1]);

  const w = window.open("", "_blank", "width=880,height=960");
  if (!w) return false;

  w.document.write(`<!doctype html><html><head><title>Tax Summary ${year} - ${esc(data.settings.name || "OrdinaDeck")}</title>
    <style>
      body { font-family: Inter, system-ui, sans-serif; color: #111827; margin: 40px; line-height: 1.5; }
      .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #111827; padding-bottom: 16px; }
      h1 { font-size: 24px; margin: 0; letter-spacing: -0.02em; }
      h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.06em; color: #4b5563; margin: 28px 0 10px; }
      .muted { color: #6b7280; font-size: 13px; }
      .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-top: 20px; }
      .box { border: 1px solid #e5e7eb; border-radius: 10px; padding: 12px 14px; background: #f9fafb; }
      .box .lbl { font-size: 11px; text-transform: uppercase; color: #6b7280; font-weight: 600; }
      .box .val { font-size: 18px; font-weight: 700; margin-top: 4px; font-variant-numeric: tabular-nums; }
      table { width: 100%; border-collapse: collapse; margin-top: 8px; }
      th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #6b7280; border-bottom: 1px solid #d1d5db; padding: 8px 6px; }
      td { padding: 8px 6px; border-bottom: 1px solid #f3f4f6; font-size: 13px; }
      .right { text-align: right; font-variant-numeric: tabular-nums; }
      .tot td { font-weight: 700; border-top: 2px solid #111827; border-bottom: none; padding-top: 10px; }
      @media print { body { margin: 20px; } }
    </style></head><body>
    <div class="header">
      <div>
        <h1>Annual Tax &amp; Profit Summary (${year})</h1>
        <div class="muted">${esc(data.settings.name || "OrdinaDeck Workspace")} · Base currency: ${esc(cur)}</div>
      </div>
      <div style="text-align:right">
        <div class="muted">Generated: ${format(new Date(), "MMM d, yyyy")}</div>
        <div class="muted">Configured tax rate: <strong>${taxPct}%</strong></div>
      </div>
    </div>

    <div class="grid">
      <div class="box"><div class="lbl">Gross Income</div><div class="val">${esc(money(totalIncome, cur))}</div></div>
      <div class="box"><div class="lbl">Business Expenses</div><div class="val">${esc(money(totalExpenses, cur))}</div></div>
      <div class="box"><div class="lbl">Net Profit</div><div class="val">${esc(money(netProfit, cur))}</div></div>
      <div class="box"><div class="lbl">Platform Fees Paid</div><div class="val">${esc(money(totalFees, cur))}</div></div>
      <div class="box"><div class="lbl">Estimated Tax Reserve (${taxPct}%)</div><div class="val" style="color:#b45309">${esc(money(estimatedTax, cur))}</div></div>
      <div class="box"><div class="lbl">After-Tax Profit</div><div class="val" style="color:#047857">${esc(money(afterTaxProfit, cur))}</div></div>
    </div>

    <h2>Monthly Breakdown (${year})</h2>
    <table>
      <thead><tr><th>Month</th><th class="right">Income</th><th class="right">Expenses</th><th class="right">Net Profit</th><th class="right">Tax Reserve (${taxPct}%)</th></tr></thead>
      <tbody>
        ${months
          .map(
            (m) =>
              `<tr><td>${esc(m.label)}</td><td class="right">${esc(money(m.inc, cur))}</td><td class="right">${esc(money(m.exp, cur))}</td><td class="right">${esc(money(m.prof, cur))}</td><td class="right">${esc(money(m.tax, cur))}</td></tr>`
          )
          .join("")}
        <tr class="tot">
          <td>Total</td>
          <td class="right">${esc(money(totalIncome, cur))}</td>
          <td class="right">${esc(money(totalExpenses, cur))}</td>
          <td class="right">${esc(money(netProfit, cur))}</td>
          <td class="right">${esc(money(estimatedTax, cur))}</td>
        </tr>
      </tbody>
    </table>

    ${
      catRows.length
        ? `<h2>Deductible Expense Categories</h2>
    <table>
      <thead><tr><th>Category</th><th class="right">Total Spent</th></tr></thead>
      <tbody>
        ${catRows.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="right">${esc(money(v, cur))}</td></tr>`).join("")}
      </tbody>
    </table>`
        : ""
    }

    <p class="muted" style="margin-top:28px;font-size:11px">Note: Figures are based on your recorded OrdinaDeck transactions for ${year}. Consult a qualified accountant for official tax filings.</p>
    <script>window.onload = () => { window.print(); }</script>
    </body></html>`);
  w.document.close();
  return true;
}
