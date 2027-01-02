import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { CheckCircle2, ExternalLink, Eye, EyeOff, Link2, MessageSquareQuote, Plus, Star, Trash2 } from "lucide-react";
import { Badge, Button, Card, Checkbox, EmptyState, Input } from "@/components/ui/primitives";
import { ConfirmModal, Modal, modalActions } from "@/components/ui/dialog";
import { Field, sel, ta } from "@/components/ui/form";
import { useStore } from "@/store/store";
import { useExtras } from "@/lib/workspaceExtras";
import { buildReviewShareUrl } from "@/lib/shareLink";
import { useAuth } from "@/auth/AuthProvider";

export default function Reviews() {
  const { userId } = useAuth();
  const { data } = useStore();
  const { extras, addTestimonial, updateTestimonial, removeTestimonial, setPortfolioSettings } = useExtras();
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; client?: string } | null>(null);
  const portfolioPath = userId ? `/portfolio?u=${encodeURIComponent(userId)}` : "/portfolio";
  const [modalOpen, setModalOpen] = useState(false);
  const [tab, setTab] = useState<"reviews" | "settings">("reviews");
  const SOURCE_PLATFORMS = ["Fiverr", "Upwork", "LinkedIn", "Freelancer.com", "WhatsApp", "Email", "Direct", "Other"];
  const safeHref = (u?: string) => (u && /^https?:\/\//i.test(u.trim()) ? u.trim() : null);
  const [form, setForm] = useState({
    client: "",
    company: "",
    projectTitle: "",
    rating: "5",
    quote: "",
    sourcePlatform: "LinkedIn",
    sourceUrl: "",
    approved: true,
  });

  const approvedCount = extras.testimonials.filter((t) => t.approved).length;
  const avgRating = extras.testimonials.length > 0
    ? (extras.testimonials.reduce((s, t) => s + t.rating, 0) / extras.testimonials.length).toFixed(1)
    : "—";

  const completedOrders = data.orders.filter((o) => o.delivery === "completed");

  const copyPortfolioLink = () => {
    const url = `${window.location.origin}${portfolioPath}`;
    void navigator.clipboard?.writeText(url);
    toast.success("Public portfolio link copied!");
  };

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form.client.trim() || !form.quote.trim()) return toast.error("Enter client name and review text");
    const cleanUrl = form.sourceUrl.trim();
    if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
      return toast.error("Proof link must start with https:// or http://");
    }
    addTestimonial({
      client: form.client.trim(),
      company: form.company.trim() || undefined,
      projectTitle: form.projectTitle.trim() || "Client Project",
      rating: Math.min(5, Math.max(1, Number(form.rating) || 5)),
      quote: form.quote.trim(),
      sourcePlatform: form.sourcePlatform || undefined,
      sourceUrl: cleanUrl || undefined,
      approved: form.approved,
    });
    setForm({ client: "", company: "", projectTitle: "", rating: "5", quote: "", sourcePlatform: "LinkedIn", sourceUrl: "", approved: true });
    setModalOpen(false);
    toast.success("Testimonial added");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-subtle">Collect client reviews after order completion and publish them to your public portfolio page.</p>
        <Button variant="primary" size="sm" className="shrink-0 whitespace-nowrap" onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" />Add review
        </Button>
      </div>

      <div className="flex items-center gap-1 rounded-xl border border-border bg-surface p-1 w-fit">
        {(["reviews", "settings"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${tab === t ? "bg-primary-soft text-primary" : "text-subtle hover:bg-muted hover:text-fg"}`}
          >
            {t === "reviews" ? "Reviews" : "Portfolio settings"}
          </button>
        ))}
      </div>

      {tab === "settings" ? (
        <Card className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold">Public portfolio settings</p>
              <p className="text-xs text-subtle">Control how your public testimonials page appears to clients.</p>
            </div>
            <Checkbox
              label="Show portfolio publicly"
              checked={extras.portfolioSettings.publicEnabled}
              onChange={(e) => setPortfolioSettings({ publicEnabled: e.target.checked })}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Headline">
              <Input
                value={extras.portfolioSettings.headline}
                onChange={(e) => setPortfolioSettings({ headline: e.target.value })}
              />
            </Field>
            <Field label="Short bio">
              <Input
                value={extras.portfolioSettings.bio}
                onChange={(e) => setPortfolioSettings({ bio: e.target.value })}
              />
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <Button size="sm" onClick={copyPortfolioLink}>
              <Link2 className="h-4 w-4 text-primary" />Copy portfolio URL
            </Button>
            <Link to={portfolioPath} target="_blank" rel="noreferrer">
              <Button size="sm">
                <ExternalLink className="h-4 w-4" />View public page
              </Button>
            </Link>
          </div>
        </Card>
      ) : (
      <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card className="p-4"><p className="text-xs text-subtle">Average rating</p><p className="mt-1 flex items-center gap-1.5 text-xl font-semibold"><Star className="h-4 w-4 fill-amber-400 text-amber-400" />{avgRating}</p></Card>
        <Card className="p-4"><p className="text-xs text-subtle">Published on portfolio</p><p className="mt-1 text-xl font-semibold text-success">{approvedCount}</p></Card>
        <Card className="p-4"><p className="text-xs text-subtle">Total reviews</p><p className="mt-1 text-xl font-semibold">{extras.testimonials.length}</p></Card>
      </div>



      {completedOrders.length > 0 && (
        <Card className="p-4 space-y-2.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-subtle">Request review from completed orders</p>
          <div className="flex flex-wrap gap-2">
            {completedOrders.slice(0, 8).map((o) => (
              <Button
                key={o.id}
                size="sm"
                onClick={() => {
                  const cp = o.client ? extras.clientProfiles[o.client.trim().toLowerCase()] : undefined;
                  const url = buildReviewShareUrl(o, data.settings.name, cp?.company);
                  void navigator.clipboard?.writeText(url);
                  toast.success(`Review link copied for "${o.title}"`);
                }}
              >
                <Star className="h-3.5 w-3.5 text-amber-500" />
                {o.client || o.title}
              </Button>
            ))}
          </div>
        </Card>
      )}

      {extras.testimonials.length === 0 ? (
        <Card>
          <EmptyState
            icon={MessageSquareQuote}
            title="No testimonials yet"
            hint="Send a review link from any completed order, or add a client review manually."
          />
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {extras.testimonials.map((t) => (
            <Card key={t.id} className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className={i < t.rating ? "h-4 w-4 fill-amber-400 text-amber-400" : "h-4 w-4 text-border"}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  {t.orderId ? (
                    <Badge tone="primary">Verified Order</Badge>
                  ) : t.sourcePlatform ? (
                    <Badge tone="muted">Via {t.sourcePlatform}</Badge>
                  ) : null}
                  <Badge tone={t.approved ? "success" : "muted"}>
                    {t.approved ? "Published" : "Hidden"}
                  </Badge>
                </div>
              </div>
              <p className="text-sm leading-relaxed">“{t.quote}”</p>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-semibold">{t.client}</p>
                  <p className="text-[12px] text-subtle">{[t.company, t.projectTitle].filter(Boolean).join(" · ")}</p>
                  {t.clientEmail && (
                    <p className="mt-0.5 truncate text-[12px] text-primary" title="Private — only you can see this email">
                      {t.clientEmail} <span className="text-subtle">(private)</span>
                    </p>
                  )}
                  {safeHref(t.sourceUrl) && (
                    <a
                      href={safeHref(t.sourceUrl)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-0.5 inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:underline"
                    >
                      View source <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    onClick={() => {
                      updateTestimonial(t.id, { approved: !t.approved });
                      toast.success(t.approved ? "Hidden from portfolio" : "Published to portfolio");
                    }}
                  >
                    {t.approved ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5 text-success" />}
                    {t.approved ? "Hide" : "Publish"}
                  </Button>
                  <Button
                    size="iconSm"
                    variant="ghost"
                    className="text-danger"
                    aria-label="Delete review"
                    onClick={() => setDeleteTarget({ id: t.id, client: t.client })}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      </>
      )}

      <Modal open={modalOpen} onOpenChange={setModalOpen} title="Add client testimonial" description="Manually save a review to show on your public portfolio.">
        <form onSubmit={save} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Client name *"><Input required value={form.client} onChange={(e) => setForm({ ...form, client: e.target.value })} placeholder="e.g. Ali Raza" /></Field>
            <Field label="Company"><Input value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} placeholder="Optional" /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Project title"><Input value={form.projectTitle} onChange={(e) => setForm({ ...form, projectTitle: e.target.value })} placeholder="e.g. SaaS Dashboard" /></Field>
            <Field label="Rating">
              <select className={sel} value={form.rating} onChange={(e) => setForm({ ...form, rating: e.target.value })}>
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={String(n)}>{n} star{n === 1 ? "" : "s"}</option>)}
              </select>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Received from">
              <select className={sel} value={form.sourcePlatform} onChange={(e) => setForm({ ...form, sourcePlatform: e.target.value })}>
                {SOURCE_PLATFORMS.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </Field>
            <Field label="Proof link (optional)">
              <Input type="url" value={form.sourceUrl} onChange={(e) => setForm({ ...form, sourceUrl: e.target.value })} placeholder="https://linkedin.com/..." />
            </Field>
          </div>
          <Field label="Review quote *"><textarea required rows={3} className={ta} value={form.quote} onChange={(e) => setForm({ ...form, quote: e.target.value })} placeholder="What did the client say about your work?" /></Field>
          <Checkbox label="Publish immediately on public portfolio" checked={form.approved} onChange={(e) => setForm({ ...form, approved: e.target.checked })} />
          <div className={modalActions}>
            <Button type="button" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary"><CheckCircle2 className="h-4 w-4" />Save review</Button>
          </div>
        </form>
      </Modal>
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}
        title="Delete review?"
        description={deleteTarget?.client ? `Are you sure you want to delete the review from "${deleteTarget.client}"? This cannot be undone.` : "Are you sure you want to delete this review? This cannot be undone."}
        confirmLabel="Delete review"
        onConfirm={() => {
          if (!deleteTarget) return;
          const prev = extras.testimonials.find((t) => t.id === deleteTarget.id);
          removeTestimonial(deleteTarget.id);
          toast.success("Review deleted", prev ? {
            action: {
              label: "Undo",
              onClick: () => addTestimonial({
                orderId: prev.orderId,
                client: prev.client,
                company: prev.company,
                projectTitle: prev.projectTitle,
                rating: prev.rating,
                quote: prev.quote,
                approved: prev.approved,
              }),
            },
          } : undefined);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
