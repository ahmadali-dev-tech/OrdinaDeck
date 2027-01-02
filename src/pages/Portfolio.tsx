import { useEffect, useMemo, useState } from "react";
import { Award, CheckCircle2, ExternalLink, MessageSquareQuote, Star } from "lucide-react";
import { BrandMark } from "@/components/brand/BrandMark";
import { Skeleton } from "@/components/ui/Skeleton";
import { cloudEnabled, supabase } from "@/lib/supabase";
import type { PortfolioSettings, Testimonial } from "@/lib/workspaceExtras";

interface PortfolioData {
  workspaceName: string;
  settings: PortfolioSettings;
  testimonials: Testimonial[];
  completedCount: number;
}

function readLocalPortfolio(): PortfolioData {
  try {
    const storeRaw = JSON.parse(localStorage.getItem("ordinadeck:v1") || "{}");
    const workspaceName = storeRaw?.settings?.name || "OrdinaDeck Studio";
    const completedCount = Array.isArray(storeRaw?.orders)
      ? storeRaw.orders.filter((o: { delivery?: string }) => o.delivery === "completed").length
      : 0;

    let extrasRaw: Record<string, unknown> = {};
    const direct = localStorage.getItem("ordinadeck:extras:v1");
    if (direct) extrasRaw = JSON.parse(direct);
    if (!Array.isArray(extrasRaw.testimonials)) {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith("ordinadeck:extras:v1:")) {
          const parsed = JSON.parse(localStorage.getItem(k) || "{}");
          if (Array.isArray(parsed.testimonials)) {
            extrasRaw = parsed;
            break;
          }
        }
      }
    }

    const testimonials = Array.isArray(extrasRaw.testimonials)
      ? (extrasRaw.testimonials as Testimonial[]).filter((t) => t.approved)
      : [];
    const ps = (extrasRaw.portfolioSettings || {}) as Partial<PortfolioSettings>;
    return {
      workspaceName,
      completedCount,
      testimonials,
      settings: {
        headline: ps.headline || "Client Reviews & Selected Work",
        bio: ps.bio || "Verified feedback from clients we have partnered with.",
        publicEnabled: ps.publicEnabled !== false,
      },
    };
  } catch {
    return {
      workspaceName: "OrdinaDeck Studio",
      completedCount: 0,
      testimonials: [],
      settings: {
        headline: "Client Reviews & Selected Work",
        bio: "Verified feedback from clients we have partnered with.",
        publicEnabled: true,
      },
    };
  }
}

export default function Portfolio() {
  const localData = useMemo(() => readLocalPortfolio(), []);
  const [remoteData, setRemoteData] = useState<PortfolioData | null>(null);
  const [remoteLoaded, setRemoteLoaded] = useState(!(cloudEnabled && supabase));

  useEffect(() => {
    if (!cloudEnabled || !supabase) {
      setRemoteLoaded(true);
      return;
    }
    let live = true;
    const params = new URLSearchParams(window.location.search);
    const portfolioUid = params.get("u")?.trim() || null;
    void (async () => {
      try {
        const { data, error } = await supabase!.rpc(
          "get_public_portfolio",
          portfolioUid ? { p_user_id: portfolioUid } : {},
        );
        if (!live) return;
        if (!error && data) {
          const res = data as Record<string, unknown>;
          // Always trust Supabase response (even if found=false / 0 approved reviews)
          // so deleted reviews never resurrect from stale localStorage.
          setRemoteData({
            workspaceName: String(res.workspaceName || "OrdinaDeck Studio"),
            completedCount: Number(res.completedCount || 0),
            testimonials: Array.isArray(res.testimonials) ? (res.testimonials as Testimonial[]) : [],
            settings: {
              headline: String(res.headline || "Client Reviews & Selected Work"),
              bio: String(res.bio || "Verified feedback from clients we have partnered with."),
              publicEnabled: res.publicEnabled !== false,
            },
          });
        }
      } catch {
        // Fallback to localStorage snapshot only if the RPC call itself fails
      } finally {
        if (live) setRemoteLoaded(true);
      }
    })();
    return () => { live = false; };
  }, []);

  const { workspaceName, settings, testimonials, completedCount } = remoteData ?? localData;

  const avgRating = testimonials.length > 0
    ? (testimonials.reduce((s, t) => s + t.rating, 0) / testimonials.length).toFixed(1)
    : "—";

  return (
    <div className="min-h-screen bg-bg px-4 py-10 text-fg sm:py-16">
      <div className="mx-auto max-w-4xl space-y-10">
        <header className="space-y-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface shadow-sm">
            <BrandMark className="h-8 w-8" />
          </div>
          <p className="text-xs font-bold uppercase tracking-[.18em] text-primary">{workspaceName}</p>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{settings.headline}</h1>
          <p className="mx-auto max-w-xl text-sm text-subtle sm:text-base">{settings.bio}</p>

          <div className="mx-auto flex max-w-md flex-wrap items-center justify-center gap-4 pt-2">
            <div className="flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-xs font-semibold shadow-sm">
              <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
              <span>{avgRating} average rating</span>
            </div>
            <div className="flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-xs font-semibold shadow-sm">
              <Award className="h-4 w-4 text-primary" />
              <span>{testimonials.length} verified review{testimonials.length === 1 ? "" : "s"}</span>
            </div>
            {completedCount > 0 && (
              <div className="flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-xs font-semibold shadow-sm">
                <CheckCircle2 className="h-4 w-4 text-success" />
                <span>{completedCount} completed projects</span>
              </div>
            )}
          </div>
        </header>

        {!settings.publicEnabled ? (
          <div className="rounded-3xl border border-border bg-surface p-10 text-center text-sm text-subtle">
            This public portfolio is currently paused by the workspace owner.
          </div>
        ) : !remoteLoaded ? (
          <div className="grid min-h-[260px] gap-4 sm:grid-cols-2" aria-label="Loading verified reviews">
            {[0, 1].map((i) => (
              <div key={i} className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-6 shadow-sm">
                <div className="space-y-3">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-3.5 w-full" />
                  <Skeleton className="h-3.5 w-5/6" />
                </div>
                <div className="mt-5 space-y-1.5 border-t border-border/60 pt-3">
                  <Skeleton className="h-3.5 w-32" />
                  <Skeleton className="h-3 w-24" />
                </div>
              </div>
            ))}
          </div>
        ) : testimonials.length === 0 ? (
          <div className="rounded-3xl border border-border bg-surface p-8 text-center sm:p-12">
            <MessageSquareQuote className="mx-auto h-10 w-10 text-subtle/60" />
            <h2 className="mt-3 text-lg font-semibold text-fg">{workspaceName}</h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-subtle">
              {settings.bio || "Available for freelance projects, consultations, and ongoing retainers. Published client reviews will appear here automatically."}
            </p>
            <a
              href={new URLSearchParams(window.location.search).get("u") ? `/book?u=${encodeURIComponent(new URLSearchParams(window.location.search).get("u")!)}` : "/book"}
              className="mt-5 inline-flex h-10 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-white transition hover:opacity-90"
            >
              Book a call
            </a>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {testimonials.map((t) => (
              <article key={t.id} className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-6 shadow-sm">
                <div className="space-y-3">
                  <div className="flex items-center gap-1" aria-label={`${t.rating} out of 5 stars`}>
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star
                        key={i}
                        className={i < t.rating ? "h-4 w-4 fill-amber-400 text-amber-400" : "h-4 w-4 text-border"}
                      />
                    ))}
                  </div>
                  <p className="text-sm leading-relaxed text-fg">“{t.quote}”</p>
                </div>
                <div className="mt-5 flex flex-wrap items-end justify-between gap-2 border-t border-border/60 pt-3">
                  <div>
                    <p className="text-sm font-semibold">{t.client}</p>
                    <p className="text-xs text-subtle">
                      {[t.company, t.projectTitle].filter(Boolean).join(" · ")}
                    </p>
                    {t.sourceUrl && /^https?:\/\//i.test(t.sourceUrl.trim()) && (
                      <a
                        href={t.sourceUrl.trim()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                      >
                        View source <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  {t.orderId ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2.5 py-0.5 text-[12px] font-semibold text-success">
                      <CheckCircle2 className="h-3 w-3" />Verified Order
                    </span>
                  ) : t.sourcePlatform ? (
                    <span className="inline-flex items-center rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-[12px] font-medium text-subtle">
                      Via {t.sourcePlatform}
                    </span>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}

        <footer className="pt-6 text-center text-xs text-subtle">
          Powered by <span className="font-semibold text-fg">OrdinaDeck</span>
        </footer>
      </div>
    </div>
  );
}
