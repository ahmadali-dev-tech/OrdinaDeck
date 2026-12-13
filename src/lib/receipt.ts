/** Heuristic parsing of OCR text from a receipt. Always shown to the user for review, never saved automatically. */
export interface ReceiptGuess { amount?: number; date?: string; vendor?: string }

const num = (s: string) => { const n = Number(s.replace(/[^0-9.]/g, "")); return Number.isFinite(n) ? n : NaN; };

export function parseReceipt(text: string): ReceiptGuess {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const out: ReceiptGuess = {};
  const amt = (l: string) => [...l.matchAll(/(\d{1,3}(?:[,\s]\d{3})*|\d+)[.,](\d{2})\b/g)].map((m) => num(m[1].replace(/[,\s]/g, "") + "." + m[2])).filter((n) => !Number.isNaN(n));
  const totalLine = [...lines].reverse().find((l) => /\b(grand\s*total|total|amount\s*due|balance|net\s*pay)\b/i.test(l) && !/sub\s*total/i.test(l) && amt(l).length);
  const pool = totalLine ? amt(totalLine) : lines.flatMap(amt);
  if (pool.length) out.amount = totalLine ? pool[pool.length - 1] : Math.max(...pool);
  const d = text.match(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/) || null;
  const d2 = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/) || null;
  const pad = (n: string) => n.padStart(2, "0");
  if (d) out.date = `${d[1]}-${pad(d[2])}-${pad(d[3])}`;
  else if (d2) { const a = Number(d2[1]), b = Number(d2[2]); const [day, mon] = a > 12 ? [a, b] : b > 12 ? [b, a] : [a, b]; out.date = `${d2[3]}-${pad(String(mon))}-${pad(String(day))}`; }
  if (out.date && (Number(out.date.slice(5, 7)) > 12 || Number(out.date.slice(5, 7)) < 1)) delete out.date;
  out.vendor = lines.find((l) => /[A-Za-z]{3,}/.test(l) && !/receipt|invoice|tax|date|total/i.test(l))?.slice(0, 60);
  return out;
}
