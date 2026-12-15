export interface ShareMilestone {
  label: string;
  amount: number;
  paidDate: string;
}

export interface ShareFileItem {
  name: string;
  size: number;
  mimeType: string;
  url?: string;
}

export interface ShareDocumentPayload {
  kind: "invoice" | "quote" | "portal";
  number: string;
  title: string;
  client: string;
  workspaceName: string;
  currency: string;
  amount: number;
  fee?: number;
  net?: number;
  date: string;
  dueDate?: string;
  status: string;
  notes?: string;
  scope?: string;
  quoteId?: string;
  shareToken?: string;
  acceptedAt?: string;
  // Client Portal extensions
  orderStatus?: string;
  paymentStatus?: string;
  marketplace?: string;
  paidAmount?: number;
  remainingAmount?: number;
  clientCompany?: string;
  clientEmail?: string;
  milestones?: ShareMilestone[];
  files?: ShareFileItem[];
}

export function buildQuoteShareUrl(
  quote: {
    id: string;
    title: string;
    client: string;
    marketplace: string;
    scope: string;
    gross: number;
    currency: string;
    validUntil?: string;
    status: string;
    notes: string;
    shareToken?: string;
    acceptedAt?: string;
    createdAt: string;
  },
  workspaceName: string,
): string {
  const token = quote.shareToken || quote.id;
  const payload: ShareDocumentPayload = {
    kind: "quote",
    number: `QT-${quote.createdAt.slice(0, 7).replace("-", "")}-${quote.id.slice(0, 4).toUpperCase()}`,
    title: quote.title,
    client: quote.client || "Client",
    workspaceName: workspaceName || "OrdinaDeck Workspace",
    currency: quote.currency,
    amount: quote.gross,
    date: quote.createdAt.slice(0, 10),
    dueDate: quote.validUntil,
    status: quote.status,
    notes: quote.notes,
    scope: quote.scope,
    marketplace: quote.marketplace,
    quoteId: quote.id,
    shareToken: token,
    acceptedAt: quote.acceptedAt,
  };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  const b64 = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${window.location.origin}/share?qt=${encodeURIComponent(token)}&d=${b64}`;
}

export function buildShareUrl(payload: ShareDocumentPayload): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  const b64 = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${window.location.origin}/share?d=${b64}`;
}

export function parseShareParam(raw: string | null): ShareDocumentPayload | null {
  if (!raw) return null;
  try {
    const pad = raw.length % 4 === 0 ? "" : "=".repeat(4 - (raw.length % 4));
    const b64 = raw.replace(/-/g, "+").replace(/_/g, "/") + pad;
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as ShareDocumentPayload;
    if (!parsed || !parsed.title || typeof parsed.amount !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}
