import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CheckCircle2, Clock3, FileSignature, FileText, FolderOpen, Loader2, Paperclip, Printer, ShieldCheck, Star } from "lucide-react";
import { toast } from "sonner";
import { parseShareParam, type ShareDocumentPayload } from "@/lib/shareLink";
import { cloudEnabled, supabase } from "@/lib/supabase";
import { calcFee } from "@/lib/fees";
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

const REVIEWED_KEY = "ordinadeck:reviewed-orders:v1";
function isOrderReviewedLocally(orderId?: string): boolean {
  if (!orderId) return false;
  try {
    const map = JSON.parse(localStorage.getItem(REVIEWED_KEY) || "{}");
    if (map && map[orderId]) return true;
    const checkExtras = (k: string) => {
      const raw = JSON.parse(localStorage.getItem(k) || "{}");
      return Array.isArray(raw.testimonials) && raw.testimonials.some((t: { orderId?: string }) => t.orderId === orderId);
    };
    if (checkExtras("ordinadeck:extras:v1")) return true;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("ordinadeck:extras:v1:") && checkExtras(k)) return true;
    }
  } catch {
    // ignore storage errors
  }
  return false;
}
function markOrderReviewedLocally(orderId?: string) {
  if (!orderId) return;
  try {
    const map = JSON.parse(localStorage.getItem(REVIEWED_KEY) || "{}");
    map[orderId] = new Date().toISOString();
    localStorage.setItem(REVIEWED_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

type SavedReviewReceipt = {
  id: string;
  editToken?: string;
  client: string;
  company?: string;
  email?: string;
  rating: number;
  quote: string;
};
const MY_REVIEWS_KEY = "ordinadeck:my-reviews:v1";
function getSavedReview(orderId?: string): SavedReviewReceipt | null {
  if (!orderId) return null;
  try {
    const map = JSON.parse(localStorage.getItem(MY_REVIEWS_KEY) || "{}") as Record<string, SavedReviewReceipt>;
    return map[orderId] ?? null;
  } catch {
    return null;
  }
}
function saveReviewReceipt(orderId: string | undefined, rec: SavedReviewReceipt) {
  if (!orderId) return;
  try {
    const map = JSON.parse(localStorage.getItem(MY_REVIEWS_KEY) || "{}") as Record<string, SavedReviewReceipt>;
    map[orderId] = rec;
    localStorage.setItem(MY_REVIEWS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}
function clearReviewReceipt(orderId?: string) {
  if (!orderId) return;
  try {
    const map = JSON.parse(localStorage.getItem(MY_REVIEWS_KEY) || "{}") as Record<string, SavedReviewReceipt>;
    delete map[orderId];
    localStorage.setItem(MY_REVIEWS_KEY, JSON.stringify(map));
    const rMap = JSON.parse(localStorage.getItem(REVIEWED_KEY) || "{}") as Record<string, unknown>;
    if (rMap && typeof rMap === "object" && !Array.isArray(rMap)) {
      delete rMap[orderId];
      localStorage.setItem(REVIEWED_KEY, JSON.stringify(rMap));
    }
  } catch {
    // ignore
  }
}

export default function SharedView() {
  const [params] = useSearchParams();
  const qt = params.get("qt");
  const ct = params.get("ct");
  const fallbackDoc = parseShareParam(params.get("d"));
  const [remoteDoc, setRemoteDoc] = useState<ShareDocumentPayload | null>(null);
  const [loadingRemote, setLoadingRemote] = useState(() => !!((qt || ct) && cloudEnabled && supabase));
  const [accepting, setAccepting] = useState(false);
  const [acceptedState, setAcceptedState] = useState<{ orderId?: string; already?: boolean } | null>(null);

  // Contract e-sign state
  const [signerName, setSignerName] = useState("");
  const [signerEmail, setSignerEmail] = useState("");
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [hasDrawnSig, setHasDrawnSig] = useState(false);
  const [signedState, setSignedState] = useState<{ name: string; at: string; sig?: string } | null>(null);
  const [contractSigning, setContractSigning] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  // Review submission state
  const initialReceipt = fallbackDoc?.kind === "review" ? getSavedReview(fallbackDoc.orderId) : null;
  const [revRating, setRevRating] = useState(initialReceipt?.rating ?? 5);
  const [revName, setRevName] = useState(initialReceipt?.client ?? "");
  const [revEmail, setRevEmail] = useState(initialReceipt?.email ?? "");
  const [revCompany, setRevCompany] = useState(initialReceipt?.company ?? "");
  const [revQuote, setRevQuote] = useState(initialReceipt?.quote ?? "");
  const [revReceipt, setRevReceipt] = useState<SavedReviewReceipt | null>(initialReceipt);
  const [revEditing, setRevEditing] = useState(false);
  const [revSubmitted, setRevSubmitted] = useState(() => fallbackDoc?.kind === "review" && isOrderReviewedLocally(fallbackDoc.orderId));
  const [revAlreadyDone, setRevAlreadyDone] = useState(() => fallbackDoc?.kind === "review" && isOrderReviewedLocally(fallbackDoc.orderId));
  const [revSubmitting, setRevSubmitting] = useState(false);

  useEffect(() => {
    if (fallbackDoc?.kind !== "review" || !fallbackDoc.orderId) return;
    // In cloud mode always check Supabase live so owner-deleted reviews immediately unlock re-review
    if (!cloudEnabled || !supabase) {
      if (isOrderReviewedLocally(fallbackDoc.orderId)) {
        setRevSubmitted(true);
        setRevAlreadyDone(true);
      }
      return;
    }
    let active = true;
    void (async () => {
      try {
        const { data, error } = await supabase!.rpc("check_order_reviewed", { p_order_id: fallbackDoc.orderId });
        if (!active || error || !data) return;
        const reviewed = Boolean((data as { reviewed?: boolean }).reviewed);
        if (reviewed) {
          markOrderReviewedLocally(fallbackDoc.orderId);
          setRevSubmitted(true);
          setRevAlreadyDone(true);
        } else {
          clearReviewReceipt(fallbackDoc.orderId);
          setRevReceipt(null);
          setRevSubmitted(false);
          setRevAlreadyDone(false);
          setRevEditing(false);
        }
      } catch {
        // ignore if migration not applied yet
      }
    })();
    return () => { active = false; };
  }, [fallbackDoc?.kind, fallbackDoc?.orderId]);

  useEffect(() => {
    if (ct && cloudEnabled && supabase) {
      let active = true;
      void (async () => {
        try {
          const { data, error } = await supabase!.rpc("get_shared_contract", { p_token: ct });
          if (!active) return;
          const res = data as Record<string, unknown> | null;
          if (!error && res && res.found) {
            setRemoteDoc({
              kind: "contract",
              number: String(res.number || "CONTRACT"),
              title: String(res.title || "Agreement"),
              client: String(res.client || "Client"),
              workspaceName: String(res.workspaceName || "OrdinaDeck Workspace"),
              currency: String(res.currency || "USD"),
              amount: Number(res.amount || 0),
              date: String(res.date || ""),
              status: String(res.status || "sent"),
              scope: res.scope ? String(res.scope) : undefined,
              paymentTerms: res.paymentTerms ? String(res.paymentTerms) : undefined,
              includedRevisions: typeof res.includedRevisions === "number" ? res.includedRevisions : undefined,
              contractBody: res.contractBody ? String(res.contractBody) : undefined,
              contractId: res.id ? String(res.id) : undefined,
              shareToken: res.shareToken ? String(res.shareToken) : ct,
              signedByName: res.signedByName ? String(res.signedByName) : undefined,
              signedByEmail: res.signedByEmail ? String(res.signedByEmail) : undefined,
              signedSignatureData: res.signedSignatureData ? String(res.signedSignatureData) : undefined,
              signedAt: res.signedAt ? String(res.signedAt) : undefined,
            });
            if (res.status === "signed") {
              setSignedState({
                name: String(res.signedByName || "Client"),
                at: String(res.signedAt || ""),
                sig: res.signedSignatureData ? String(res.signedSignatureData) : undefined,
              });
            }
          }
        } finally {
          if (active) setLoadingRemote(false);
        }
      })();
      return () => { active = false; };
    }
    if (!qt || !cloudEnabled || !supabase) {
      setLoadingRemote(false);
      return;
    }
    let active = true;
    void (async () => {
      try {
        const { data, error } = await supabase!.rpc("get_shared_quote", { p_token: qt });
        if (!active) return;
        const res = data as Record<string, unknown> | null;
        if (!error && res && res.found) {
          setRemoteDoc({
            kind: "quote",
            number: String(res.number || "QUOTE"),
            title: String(res.title || "Proposal"),
            client: String(res.client || "Client"),
            workspaceName: String(res.workspaceName || "OrdinaDeck Workspace"),
            currency: String(res.currency || "USD"),
            amount: Number(res.amount || 0),
            fee: Number(res.fee || 0),
            net: Number(res.net || 0),
            date: String(res.date || ""),
            dueDate: res.dueDate ? String(res.dueDate) : undefined,
            status: String(res.status || "sent"),
            notes: res.notes ? String(res.notes) : undefined,
            scope: res.scope ? String(res.scope) : undefined,
            marketplace: res.marketplace ? String(res.marketplace) : undefined,
            quoteId: res.id ? String(res.id) : undefined,
            shareToken: res.shareToken ? String(res.shareToken) : qt,
            acceptedAt: res.acceptedAt ? String(res.acceptedAt) : undefined,
          });
          if (res.status === "converted") {
            setAcceptedState({ orderId: res.orderId ? String(res.orderId) : undefined, already: true });
          }
        }
      } finally {
        if (active) setLoadingRemote(false);
      }
    })();
    return () => { active = false; };
  }, [qt, ct]);

  const doc = remoteDoc ?? fallbackDoc;

  if (loadingRemote && !doc) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-bg p-6 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="mt-3 text-sm text-subtle">Loading quote…</p>
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-bg p-6 text-center">
        <BrandMark className="mb-4 h-10 w-10" />
        <h1 className="text-xl font-bold">Invalid or expired link</h1>
        <p className="mt-2 max-w-sm text-sm text-subtle">
          This OrdinaDeck link could not be read. Ask the sender for a fresh link.
        </p>
        <a
          href="/"
          className="mt-5 inline-flex h-10 items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-white transition hover:opacity-90"
        >
          Back to home
        </a>
      </div>
    );
  }

  const isQuote = doc.kind === "quote";
  const isPortal = doc.kind === "portal";
  const isContract = doc.kind === "contract";
  const isReview = doc.kind === "review";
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
              <p className="text-[12px] font-bold uppercase tracking-[.16em] text-primary">
                {isPortal ? "Client Portal · Read-Only" : isContract ? "Contract · E-Sign" : isReview ? "Client Feedback" : isQuote ? "Proposal / Quote" : "Invoice"}
              </p>
              <h1 className="text-xl font-bold tracking-tight">{doc.workspaceName || "OrdinaDeck Workspace"}</h1>
            </div>
          </div>
          <div className="text-right">
            <p className="font-mono text-xs font-semibold text-subtle">{doc.number}</p>
            <span className={`mt-1 inline-block rounded-full px-3 py-0.5 text-[12px] font-semibold uppercase ${payBadgeClass}`}>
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
                      <p className={`text-[12px] font-medium ${done ? "text-fg" : "text-subtle"}`}>{step.label}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl bg-muted/40 p-4">
            <p className="text-[12px] font-bold uppercase tracking-[.12em] text-subtle">
              {isQuote ? "Prepared For" : "Billed To"}
            </p>
            <p className="mt-1 text-sm font-bold">{doc.client || "Client"}</p>
            {doc.clientCompany && <p className="text-xs text-subtle">{doc.clientCompany}</p>}
            {doc.clientEmail && <p className="text-xs text-subtle">{doc.clientEmail}</p>}
          </div>
          <div className="rounded-2xl bg-muted/40 p-4">
            <p className="text-[12px] font-bold uppercase tracking-[.12em] text-subtle">Details</p>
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
            <thead className="bg-muted/50 text-[12px] uppercase tracking-wider text-subtle">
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
                  {doc.scope && <p className="mt-1.5 whitespace-pre-wrap text-xs text-fg/90">{doc.scope}</p>}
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
            <p className="mb-2.5 text-[12px] font-bold uppercase tracking-[.12em] text-subtle">Payment History &amp; Milestones</p>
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


        {isContract && (() => {
          const isSigned = !!signedState || doc.status === "signed";
          const signedBy = signedState?.name || doc.signedByName || "Client";
          const signedAt = signedState?.at || doc.signedAt;
          const sigImg = signedState?.sig || doc.signedSignatureData;

          const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
            const c = canvasRef.current;
            if (!c) return;
            const ctx = c.getContext("2d");
            if (!ctx) return;
            const rect = c.getBoundingClientRect();
            ctx.lineWidth = 2.2;
            ctx.lineCap = "round";
            ctx.strokeStyle = "#0f172a";
            ctx.beginPath();
            ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
            drawingRef.current = true;
            setHasDrawnSig(true);
          };
          const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
            if (!drawingRef.current) return;
            const c = canvasRef.current;
            if (!c) return;
            const ctx = c.getContext("2d");
            if (!ctx) return;
            const rect = c.getBoundingClientRect();
            ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
            ctx.stroke();
          };
          const endDraw = () => { drawingRef.current = false; };
          const clearSig = () => {
            const c = canvasRef.current;
            if (!c) return;
            const ctx = c.getContext("2d");
            if (!ctx) return;
            ctx.clearRect(0, 0, c.width, c.height);
            setHasDrawnSig(false);
          };

          const signContract = async (e: React.FormEvent) => {
            e.preventDefault();
            if (contractSigning) return;
            const cleanName = signerName.trim();
            if (!cleanName) return toast.error("Please type your full legal name");
            if (!agreedTerms) return toast.error("Please check the agreement box");
            setContractSigning(true);
            try {
              const nowIso = new Date().toISOString();
              const sigData = hasDrawnSig && canvasRef.current ? canvasRef.current.toDataURL("image/png") : undefined;
              if (ct && cloudEnabled && supabase) {
                const { data, error } = await supabase.rpc("sign_shared_contract", {
                  p_token: ct,
                  p_name: cleanName,
                  p_email: signerEmail.trim() || null,
                  p_signature_data: sigData || null,
                });
                const res = data as { ok?: boolean; alreadySigned?: boolean; error?: string } | null;
                if (error || !res?.ok) {
                  toast.error(res?.error || error?.message || "Could not sign agreement. Please try again.");
                  return;
                }
                if (res.alreadySigned) {
                  setSignedState({ name: cleanName, at: nowIso, sig: sigData });
                  toast.info("This agreement has already been signed.");
                  return;
                }
              } else {
                const updateExtrasKey = (key: string) => {
                  try {
                    const raw = JSON.parse(localStorage.getItem(key) || "{}");
                    if (Array.isArray(raw.contracts) && doc.contractId) {
                      raw.contracts = raw.contracts.map((c: Record<string, unknown>) =>
                        c.id === doc.contractId
                          ? {
                              ...c,
                              status: "signed",
                              signedByName: cleanName,
                              signedByEmail: signerEmail.trim() || undefined,
                              signedSignatureData: sigData,
                              signedAt: nowIso,
                            }
                          : c,
                      );
                      localStorage.setItem(key, JSON.stringify(raw));
                    }
                  } catch {
                    // ignore
                  }
                };
                updateExtrasKey("ordinadeck:extras:v1");
                for (let i = 0; i < localStorage.length; i++) {
                  const k = localStorage.key(i);
                  if (k && k.startsWith("ordinadeck:extras:v1:")) updateExtrasKey(k);
                }
              }

              setSignedState({ name: cleanName, at: nowIso, sig: sigData });
              toast.success("Agreement signed successfully!");
            } finally {
              setContractSigning(false);
            }
          };

          return (
            <div className="space-y-4">
              <div className="rounded-2xl border border-border/70 bg-muted/25 p-4 space-y-2 text-xs">
                {doc.paymentTerms && <p><span className="font-semibold text-fg">Payment terms:</span> <span className="text-subtle">{doc.paymentTerms}</span></p>}
                {typeof doc.includedRevisions === "number" && <p><span className="font-semibold text-fg">Included revisions:</span> <span className="text-subtle">{doc.includedRevisions} round(s)</span></p>}
              </div>
              {doc.contractBody && (
                <pre className="whitespace-pre-wrap rounded-2xl border border-border/70 bg-muted/20 p-5 font-sans text-xs leading-relaxed text-fg">
                  {doc.contractBody}
                </pre>
              )}

              <div className={`rounded-2xl border p-5 print:hidden ${isSigned ? "border-success/35 bg-success/10" : "border-primary/30 bg-primary-soft/30"}`}>
                {isSigned ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-success">
                      <CheckCircle2 className="h-5 w-5 shrink-0" />
                      <p className="text-sm font-bold">Agreement Signed</p>
                    </div>
                    <p className="text-xs text-subtle">
                      Signed electronically by <strong className="text-fg">{signedBy}</strong>
                      {signedAt ? ` on ${new Date(signedAt).toLocaleString()}` : ""}.
                    </p>
                    {sigImg && <img src={sigImg} alt="Client signature" className="mt-2 max-h-16 rounded-md border bg-white p-1" />}
                  </div>
                ) : (
                  <form onSubmit={signContract} className="space-y-3">
                    <div className="flex items-center gap-2 text-sm font-bold text-fg">
                      <FileSignature className="h-4 w-4 text-primary" />
                      Sign Agreement Electronically
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <input
                        required
                        className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-xs outline-none focus:border-primary"
                        placeholder="Full legal name *"
                        value={signerName}
                        onChange={(e) => setSignerName(e.target.value)}
                      />
                      <input
                        type="email"
                        className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-xs outline-none focus:border-primary"
                        placeholder="Email (optional)"
                        value={signerEmail}
                        onChange={(e) => setSignerEmail(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[12px] text-subtle">
                        <span>Draw signature (optional)</span>
                        {hasDrawnSig && <button type="button" onClick={clearSig} className="text-primary hover:underline">Clear</button>}
                      </div>
                      <canvas
                        ref={canvasRef}
                        width={460}
                        height={110}
                        onPointerDown={startDraw}
                        onPointerMove={moveDraw}
                        onPointerUp={endDraw}
                        onPointerLeave={endDraw}
                        className="w-full touch-none rounded-lg border border-border bg-white cursor-crosshair"
                      />
                    </div>
                    <label className="flex items-start gap-2 text-xs text-fg">
                      <input type="checkbox" checked={agreedTerms} onChange={(e) => setAgreedTerms(e.target.checked)} className="mt-0.5" />
                      <span>I have read and agree to the scope, payment terms, and revision policy outlined above.</span>
                    </label>
                    <Button type="submit" variant="primary" size="sm" disabled={contractSigning}>
                      <FileSignature className="h-4 w-4" />{contractSigning ? "Signing..." : "Sign Agreement"}
                    </Button>
                  </form>
                )}
              </div>
            </div>
          );
        })()}

        {isReview && (() => {
          const emailOk = (v: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.trim());

          const submitReview = async (e: React.FormEvent) => {
            e.preventDefault();
            if (revSubmitting) return;
            if (!revEditing && revSubmitted) return;
            if (!revEditing && !emailOk(revEmail)) {
              return toast.error("Please enter a valid email address.");
            }
            if (!revQuote.trim()) return toast.error("Please share a short review");

            setRevSubmitting(true);
            try {
              // Edit existing review
              if (revEditing && revReceipt) {
                const updated: SavedReviewReceipt = {
                  ...revReceipt,
                  client: revName.trim() || doc.client || "Client",
                  company: revCompany.trim() || doc.clientCompany || undefined,
                  rating: revRating,
                  quote: revQuote.trim(),
                };
                if (cloudEnabled && supabase && revReceipt.editToken) {
                  const { data, error } = await supabase.rpc("update_public_testimonial", {
                    p_id: revReceipt.id,
                    p_edit_token: revReceipt.editToken,
                    p_client_name: updated.client,
                    p_company: updated.company || null,
                    p_rating: updated.rating,
                    p_quote: updated.quote,
                  });
                  const res = data as { ok?: boolean; error?: string } | null;
                  if (error || !res?.ok) {
                    toast.error(res?.error || error?.message || "Could not update review.");
                    return;
                  }
                } else {
                  const updKey = (key: string) => {
                    try {
                      const raw = JSON.parse(localStorage.getItem(key) || "{}");
                      if (Array.isArray(raw.testimonials)) {
                        raw.testimonials = raw.testimonials.map((t: { id?: string }) =>
                          t.id === revReceipt.id ? { ...t, client: updated.client, company: updated.company, rating: updated.rating, quote: updated.quote } : t,
                        );
                        localStorage.setItem(key, JSON.stringify(raw));
                      }
                    } catch { /* ignore */ }
                  };
                  updKey("ordinadeck:extras:v1");
                }
                saveReviewReceipt(doc.orderId, updated);
                setRevReceipt(updated);
                setRevEditing(false);
                setRevSubmitted(true);
                toast.success("Your review has been updated!");
                return;
              }

              // New review
              const nowIso = new Date().toISOString();
              const cleanEmail = revEmail.trim().toLowerCase();
              const entry = {
                id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `rev-${Date.now()}`,
                orderId: doc.orderId,
                client: revName.trim() || doc.client || "Client",
                clientEmail: cleanEmail,
                company: revCompany.trim() || doc.clientCompany || undefined,
                projectTitle: doc.title,
                rating: revRating,
                quote: revQuote.trim(),
                approved: true,
                createdAt: nowIso,
              };
              let editToken: string | undefined;
              if (cloudEnabled && supabase && doc.orderId) {
                const { data, error } = await supabase.rpc("submit_public_testimonial", {
                  p_order_id: doc.orderId,
                  p_client_name: entry.client,
                  p_company: entry.company || null,
                  p_project_title: entry.projectTitle,
                  p_rating: entry.rating,
                  p_quote: entry.quote,
                  p_client_email: cleanEmail,
                });
                const res = data as { ok?: boolean; id?: string; editToken?: string; alreadyReviewed?: boolean; error?: string } | null;
                if (res?.alreadyReviewed) {
                  markOrderReviewedLocally(doc.orderId);
                  setRevSubmitted(true);
                  setRevAlreadyDone(true);
                  toast.info(res.error || "A review has already been submitted for this order or email.");
                  return;
                }
                if (error || !res?.ok) {
                  toast.error(res?.error || error?.message || "Could not submit review. Please try again.");
                  return;
                }
                if (res.id) entry.id = res.id;
                if (res.editToken) editToken = res.editToken;
              } else {
                const saveReviewKey = (key: string) => {
                  try {
                    const raw = JSON.parse(localStorage.getItem(key) || "{}");
                    const list = Array.isArray(raw.testimonials) ? raw.testimonials : [];
                    if (list.some((t: { orderId?: string; clientEmail?: string }) => t.orderId === doc.orderId || (t.clientEmail && t.clientEmail.toLowerCase() === cleanEmail))) {
                      throw new Error("DUPLICATE");
                    }
                    raw.testimonials = [entry, ...list];
                    localStorage.setItem(key, JSON.stringify(raw));
                  } catch (err) {
                    if (err instanceof Error && err.message === "DUPLICATE") throw err;
                  }
                };
                try {
                  saveReviewKey("ordinadeck:extras:v1");
                  for (let i = 0; i < localStorage.length; i++) {
                    const k = localStorage.key(i);
                    if (k && k.startsWith("ordinadeck:extras:v1:")) saveReviewKey(k);
                  }
                } catch {
                  toast.info("A review has already been submitted with this email or order.");
                  setRevSubmitted(true);
                  setRevAlreadyDone(true);
                  return;
                }
              }
              const receipt: SavedReviewReceipt = {
                id: entry.id,
                editToken,
                client: entry.client,
                company: entry.company,
                email: cleanEmail,
                rating: entry.rating,
                quote: entry.quote,
              };
              saveReviewReceipt(doc.orderId, receipt);
              setRevReceipt(receipt);
              markOrderReviewedLocally(doc.orderId);
              setRevSubmitted(true);
              setRevAlreadyDone(false);
              toast.success("Thank you for your review!");
            } finally {
              setRevSubmitting(false);
            }
          };

          const handleDeleteOwnReview = async () => {
            if (!revReceipt || revSubmitting) return;
            setRevSubmitting(true);
            try {
              if (cloudEnabled && supabase && revReceipt.editToken) {
                const { data, error } = await supabase.rpc("delete_public_testimonial", {
                  p_id: revReceipt.id,
                  p_edit_token: revReceipt.editToken,
                });
                const res = data as { ok?: boolean; error?: string } | null;
                if (error || !res?.ok) {
                  toast.error(res?.error || error?.message || "Could not delete review.");
                  return;
                }
              } else {
                const delKey = (key: string) => {
                  try {
                    const raw = JSON.parse(localStorage.getItem(key) || "{}");
                    if (Array.isArray(raw.testimonials)) {
                      raw.testimonials = raw.testimonials.filter((t: { id?: string; orderId?: string }) =>
                        t.id !== revReceipt.id && !(doc.orderId && t.orderId === doc.orderId),
                      );
                      localStorage.setItem(key, JSON.stringify(raw));
                    }
                  } catch { /* ignore */ }
                };
                delKey("ordinadeck:extras:v1");
              }
              clearReviewReceipt(doc.orderId);
              setRevReceipt(null);
              setRevSubmitted(false);
              setRevAlreadyDone(false);
              setRevEditing(false);
              setRevQuote("");
              toast.success("Review deleted. You can submit a new review anytime.");
            } finally {
              setRevSubmitting(false);
            }
          };

          if (revSubmitted && !revEditing) {
            return (
              <div className="rounded-2xl border border-success/35 bg-success/10 p-6 text-center space-y-3">
                <CheckCircle2 className="mx-auto h-8 w-8 text-success" />
                <p className="text-base font-bold text-success">
                  {revAlreadyDone && !revReceipt ? "Review already submitted" : "Thank you for your feedback!"}
                </p>
                <p className="text-xs text-subtle">
                  {revAlreadyDone && !revReceipt
                    ? <>A review for <strong>{doc.title}</strong> has already been received. Only one review is allowed per completed order/email.</>
                    : <>Your review for <strong>{doc.title}</strong> has been saved and shared with {doc.workspaceName}.</>}
                </p>
                {revReceipt && (
                  <div className="mx-auto max-w-md rounded-xl border border-border bg-surface p-3 text-left text-xs space-y-1">
                    <div className="flex items-center gap-0.5">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star key={i} className={i < revReceipt.rating ? "h-3.5 w-3.5 fill-amber-400 text-amber-400" : "h-3.5 w-3.5 text-border"} />
                      ))}
                    </div>
                    <p className="text-fg">“{revReceipt.quote}”</p>
                  </div>
                )}
                {revReceipt && (
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={revSubmitting}
                      onClick={() => {
                        setRevName(revReceipt.client);
                        setRevCompany(revReceipt.company || "");
                        setRevRating(revReceipt.rating);
                        setRevQuote(revReceipt.quote);
                        setRevEditing(true);
                      }}
                    >
                      Edit review
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-danger hover:text-danger"
                      disabled={revSubmitting}
                      onClick={() => void handleDeleteOwnReview()}
                    >
                      {revSubmitting ? "Deleting…" : "Delete review"}
                    </Button>
                  </div>
                )}
              </div>
            );
          }

          return (
            <form onSubmit={submitReview} className="rounded-2xl border border-primary/30 bg-primary-soft/25 p-5 space-y-4">
              <div>
                <p className="text-sm font-bold text-fg">
                  {revEditing ? `Edit your review for “${doc.title}”` : `How was working on “${doc.title}”?`}
                </p>
                <p className="text-xs text-subtle">
                  Your review may be featured on {doc.workspaceName}’s public portfolio. Your email stays private — only the workspace owner can see it.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRevRating(n)}
                    className="p-1 transition-transform hover:scale-110"
                    aria-label={`Rate ${n} stars`}
                  >
                    <Star className={n <= revRating ? "h-7 w-7 fill-amber-400 text-amber-400" : "h-7 w-7 text-border"} />
                  </button>
                ))}
                <span className="ml-2 text-xs font-semibold text-subtle">{revRating} / 5</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-xs outline-none focus:border-primary"
                  placeholder={doc.client || "Your name"}
                  value={revName}
                  onChange={(e) => setRevName(e.target.value)}
                />
                <input
                  className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-xs outline-none focus:border-primary"
                  placeholder={doc.clientCompany || "Company (optional)"}
                  value={revCompany}
                  onChange={(e) => setRevCompany(e.target.value)}
                />
              </div>
              {!revEditing && (
                <div className="space-y-1">
                  <input
                    required
                    type="email"
                    className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-xs outline-none focus:border-primary"
                    placeholder="Your email address * (kept private)"
                    value={revEmail}
                    onChange={(e) => setRevEmail(e.target.value)}
                  />
                  <p className="text-[11px] text-subtle">Private — never shown publicly or to other clients.</p>
                </div>
              )}
              <textarea
                required
                rows={4}
                className="w-full rounded-lg border border-border bg-surface p-3 text-xs outline-none focus:border-primary"
                placeholder="Share a few words about the experience and outcome…"
                value={revQuote}
                onChange={(e) => setRevQuote(e.target.value)}
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" variant="primary" size="sm" disabled={revSubmitting}>
                  {revSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Star className="h-4 w-4" />}
                  {revSubmitting ? "Saving…" : revEditing ? "Save changes" : "Submit Review"}
                </Button>
                {revEditing && (
                  <Button type="button" variant="outline" size="sm" onClick={() => setRevEditing(false)}>
                    Cancel
                  </Button>
                )}
              </div>
            </form>
          );
        })()}

        {isQuote && (() => {
          const isConverted = !!acceptedState || doc.status === "converted";
          const isDeclined = doc.status === "declined";
          const handleAccept = async () => {
            if (accepting || isConverted || isDeclined) return;
            setAccepting(true);
            try {
              if (qt && cloudEnabled && supabase) {
                const { data, error } = await supabase.rpc("accept_shared_quote", { p_token: qt });
                const res = data as { ok?: boolean; error?: string; orderId?: string; alreadyAccepted?: boolean } | null;
                if (error || !res?.ok) {
                  throw new Error(error?.message || res?.error || "Could not accept quote.");
                }
                setAcceptedState({ orderId: res.orderId, already: res.alreadyAccepted });
                setRemoteDoc((prev) => (prev ? { ...prev, status: "converted", acceptedAt: new Date().toISOString() } : prev));
                toast.success("Order accepted and started!");
              } else {
                // Local / same-browser fallback mode
                const nowIso = new Date().toISOString();
                const orderId = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `ord-${Date.now()}`;
                try {
                  const rawStore = JSON.parse(localStorage.getItem("ordinadeck:v1") || "{}");
                  const { fee, net } = calcFee(doc.amount, 0);
                  const newOrder = {
                    id: orderId,
                    title: doc.title,
                    client: doc.client || "Client",
                    marketplace: doc.marketplace || "Direct",
                    description: doc.scope || "",
                    gross: doc.amount,
                    currency: doc.currency,
                    feePct: 0,
                    fee,
                    net,
                    orderDate: nowIso.slice(0, 10),
                    dueDate: doc.dueDate,
                    delivery: "active",
                    payment: "unpaid",
                    notes: doc.notes || `Accepted by client via quote portal (${doc.title})`,
                    updatedAt: nowIso,
                  };
                  if (Array.isArray(rawStore.orders)) {
                    rawStore.orders = [newOrder, ...rawStore.orders];
                    localStorage.setItem("ordinadeck:v1", JSON.stringify(rawStore));
                  }
                  const updateQuoteKey = (key: string) => {
                    const rawStr = localStorage.getItem(key);
                    if (!rawStr) return;
                    const rawExtras = JSON.parse(rawStr);
                    if (Array.isArray(rawExtras.quotes) && doc.quoteId) {
                      rawExtras.quotes = rawExtras.quotes.map((q: Record<string, unknown>) =>
                        q.id === doc.quoteId ? { ...q, status: "converted", orderId, acceptedAt: nowIso } : q,
                      );
                      localStorage.setItem(key, JSON.stringify(rawExtras));
                    }
                  };
                  updateQuoteKey("ordinadeck:extras:v1");
                  for (let i = 0; i < localStorage.length; i++) {
                    const k = localStorage.key(i);
                    if (k && k.startsWith("ordinadeck:extras:v1:")) updateQuoteKey(k);
                  }
                } catch {
                  // ignore storage errors
                }
                setAcceptedState({ orderId, already: false });
                toast.success("Order accepted and started!");
              }
            } catch (err) {
              toast.error((err as Error).message || "Failed to accept quote.");
            } finally {
              setAccepting(false);
            }
          };

          return (
            <div className={`rounded-2xl border p-4 sm:p-5 print:hidden ${isConverted ? "border-success/35 bg-success/10" : isDeclined ? "border-danger/30 bg-danger/5" : "border-primary/30 bg-primary-soft/40"}`}>
              {isConverted ? (
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="h-6 w-6 shrink-0 text-success" />
                  <div>
                    <p className="text-sm font-bold text-success">Quote Accepted — Order is Active!</p>
                    <p className="mt-0.5 text-xs text-subtle">
                      Thank you! Your order has been created and {doc.workspaceName || "the workspace owner"} has been notified.
                    </p>
                  </div>
                </div>
              ) : isDeclined ? (
                <p className="text-xs font-medium text-danger">This quote was declined and is no longer active.</p>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-fg">Ready to get started?</p>
                    <p className="mt-0.5 text-xs text-subtle">
                      Accept this proposal to immediately activate your order and notify {doc.workspaceName || "the team"}.
                    </p>
                  </div>
                  <Button variant="primary" disabled={accepting} onClick={() => void handleAccept()}>
                    {accepting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                    {accepting ? "Starting order…" : "Accept & Start Order"}
                  </Button>
                </div>
              )}
            </div>
          );
        })()}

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
