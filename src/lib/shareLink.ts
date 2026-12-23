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
  kind: "invoice" | "quote" | "portal" | "contract" | "review";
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
  orderId?: string;
  contractId?: string;
  shareToken?: string;
  acceptedAt?: string;
  // Contract extensions
  contractBody?: string;
  paymentTerms?: string;
  includedRevisions?: number;
  signedByName?: string;
  signedByEmail?: string;
  signedSignatureData?: string;
  signedAt?: string;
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

function encodePayload(payload: ShareDocumentPayload): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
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
  return `${window.location.origin}/share?qt=${encodeURIComponent(token)}&d=${encodePayload(payload)}`;
}

export function buildContractShareUrl(
  contract: {
    id: string;
    title: string;
    client: string;
    scope: string;
    paymentTerms: string;
    includedRevisions: number;
    totalAmount: number;
    currency: string;
    body: string;
    status: string;
    shareToken?: string;
    signedByName?: string;
    signedByEmail?: string;
    signedSignatureData?: string;
    signedAt?: string;
    createdAt: string;
  },
  workspaceName: string,
): string {
  const token = contract.shareToken || contract.id;
  const payload: ShareDocumentPayload = {
    kind: "contract",
    number: `CT-${contract.createdAt.slice(0, 7).replace("-", "")}-${contract.id.slice(0, 4).toUpperCase()}`,
    title: contract.title,
    client: contract.client || "Client",
    workspaceName: workspaceName || "OrdinaDeck Workspace",
    currency: contract.currency,
    amount: contract.totalAmount,
    date: contract.createdAt.slice(0, 10),
    status: contract.status,
    scope: contract.scope,
    paymentTerms: contract.paymentTerms,
    includedRevisions: contract.includedRevisions,
    contractBody: contract.body,
    contractId: contract.id,
    shareToken: token,
    signedByName: contract.signedByName,
    signedByEmail: contract.signedByEmail,
    signedSignatureData: contract.signedSignatureData,
    signedAt: contract.signedAt,
  };
  return `${window.location.origin}/share?ct=${encodeURIComponent(token)}&d=${encodePayload(payload)}`;
}

export function buildReviewShareUrl(
  order: {
    id: string;
    title: string;
    client: string;
    currency: string;
    gross: number;
    orderDate: string;
  },
  workspaceName: string,
  clientCompany?: string,
): string {
  const payload: ShareDocumentPayload = {
    kind: "review",
    number: `REV-${order.id.slice(0, 4).toUpperCase()}`,
    title: order.title,
    client: order.client || "Client",
    clientCompany,
    workspaceName: workspaceName || "OrdinaDeck Workspace",
    currency: order.currency,
    amount: order.gross,
    date: order.orderDate,
    status: "completed",
    orderId: order.id,
  };
  return `${window.location.origin}/share?d=${encodePayload(payload)}`;
}

export function buildShareUrl(payload: ShareDocumentPayload): string {
  return `${window.location.origin}/share?d=${encodePayload(payload)}`;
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
