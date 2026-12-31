import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { CheckCircle2, Lock, LogIn, Shield, UsersRound, XCircle } from "lucide-react";
import { BrandMark } from "@/components/brand/BrandMark";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { useAuth } from "@/auth/AuthProvider";
import { cloudEnabled, supabase } from "@/lib/supabase";

interface InviteInfo {
  found: boolean;
  workspaceName?: string;
  email?: string;
  name?: string;
  role?: string;
  status?: string;
  scopeType?: string;
  scopeLabel?: string;
  error?: string;
}

export default function AcceptInvite() {
  const nav = useNavigate();
  const auth = useAuth();
  const params = new URLSearchParams(window.location.search);
  const token = params.get("token")?.trim() || params.get("invite")?.trim() || "";

  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [accepting, setAccepting] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [emailError, setEmailError] = useState("");

  useEffect(() => {
    if (!token) {
      setInfo({ found: false, error: "Missing invite token in the link." });
      setLoading(false);
      return;
    }

    if (!cloudEnabled || !supabase) {
      setInfo({
        found: true,
        workspaceName: "OrdinaDeck Workspace (Local)",
        role: "assistant",
        status: "invited",
        scopeLabel: "Full workspace",
      });
      setLoading(false);
      return;
    }

    let live = true;
    void (async () => {
      try {
        const { data, error } = await supabase!.rpc("get_team_invite", { p_token: token });
        if (!live) return;
        if (error || !data) {
          setInfo({ found: false, error: error?.message || "Could not load invite details." });
        } else {
          const res = data as InviteInfo;
          setInfo(res);
          if (res.status === "active") setAccepted(true);
        }
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => { live = false; };
  }, [token]);

  const signedEmail = auth.session?.user?.email?.trim().toLowerCase() || "";
  const invitedEmail = info?.email?.trim().toLowerCase() || "";
  const isEmailMismatch = Boolean(signedEmail && invitedEmail && signedEmail !== invitedEmail);

  async function handleAccept() {
    if (!token) return;
    setEmailError("");
    setAccepting(true);
    try {
      if (!cloudEnabled || !supabase) {
        setAccepted(true);
        toast.success("Invite accepted!");
        return;
      }
      const { data, error } = await supabase.rpc("accept_team_invite", { p_token: token });
      const res = data as { ok?: boolean; requiresAuth?: boolean; emailMismatch?: boolean; alreadyActive?: boolean; error?: string } | null;
      if (res?.requiresAuth) {
        toast.info("Please sign in or create an account first to accept this invite.");
        nav(`/?invite=${encodeURIComponent(token)}`);
        return;
      }
      if (res?.emailMismatch) {
        setEmailError(res.error || `Please sign in with ${info?.email} to accept this invitation.`);
        toast.error(res.error || "Email does not match this invitation.");
        return;
      }
      if (error || !res?.ok) {
        toast.error(res?.error || error?.message || "Could not accept invite.");
        return;
      }
      setAccepted(true);
      setInfo((prev) => (prev ? { ...prev, status: "active" } : prev));
      toast.success(res.alreadyActive ? "You're already part of this workspace!" : "Invitation accepted!");
    } finally {
      setAccepting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg px-4 py-12 text-fg">
      <Card className="w-full max-w-md space-y-5 p-6 text-center shadow-lift sm:p-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface shadow-sm">
          <BrandMark className="h-8 w-8" />
        </div>

        {loading ? (
          <p className="py-4 text-sm text-subtle">Loading invitation...</p>
        ) : !info?.found ? (
          <div className="space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-danger/10 text-danger">
              <XCircle className="h-6 w-6" />
            </div>
            <h1 className="font-display text-lg font-bold">Invitation unavailable</h1>
            <p className="text-sm text-subtle">{info?.error || "This invite link is invalid or has been revoked."}</p>
            <Button variant="outline" size="sm" onClick={() => nav("/")}>Go to OrdinaDeck</Button>
          </div>
        ) : accepted ? (
          <div className="space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-success/15 text-success">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h1 className="font-display text-lg font-bold">Invitation accepted!</h1>
            <p className="text-sm text-subtle">
              You have joined <strong className="text-fg">{info.workspaceName}</strong> as{" "}
              <strong className="capitalize text-fg">{info.role}</strong>
              {info.scopeLabel ? ` for ${info.scopeLabel}` : ""}.
            </p>
            <Button variant="primary" size="sm" onClick={() => nav("/")}>Open OrdinaDeck</Button>
          </div>
        ) : info.status === "disabled" ? (
          <div className="space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted text-subtle">
              <XCircle className="h-6 w-6" />
            </div>
            <h1 className="font-display text-lg font-bold">Invitation disabled</h1>
            <p className="text-sm text-subtle">This invitation was disabled by the workspace owner.</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary">
              <UsersRound className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-[.16em] text-primary">{info.workspaceName}</p>
              <h1 className="font-display text-xl font-bold">You’re invited to collaborate</h1>
              <p className="text-sm text-subtle">
                {info.name ? `Hi ${info.name}, ` : ""}review the access details below before accepting.
              </p>
            </div>

            <div className="space-y-2 rounded-xl border border-border bg-muted/25 p-3.5 text-left text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-subtle">
                  <Shield className="h-3.5 w-3.5 text-primary" />Role
                </span>
                <Badge tone="primary">{info.role}</Badge>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-border/50 pt-2">
                <span className="text-subtle">Access to</span>
                <span className="font-semibold text-fg">{info.scopeLabel || "Full workspace"}</span>
              </div>
              {info.email && (
                <div className="flex items-center justify-between gap-2 border-t border-border/50 pt-2">
                  <span className="inline-flex items-center gap-1 text-subtle">
                    <Lock className="h-3 w-3 text-primary" />Locked to
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-fg">{info.email}</span>
                </div>
              )}
            </div>

            {(isEmailMismatch || emailError) && (
              <div className="rounded-xl border border-danger/30 bg-danger/10 p-3 text-xs text-danger">
                {emailError || `You are signed in as ${signedEmail}, but this invite is locked to ${info.email}. Please switch accounts to accept.`}
              </div>
            )}

            {auth.enabled && !auth.session ? (
              <div className="space-y-2 pt-1">
                <p className="text-xs text-subtle">
                  Sign in with <strong className="text-fg">{info.email}</strong> to accept this locked invite.
                </p>
                <Button variant="primary" className="w-full" onClick={() => nav(`/?invite=${encodeURIComponent(token)}`)}>
                  <LogIn className="h-4 w-4" />Sign in to accept
                </Button>
              </div>
            ) : (
              <Button
                variant="primary"
                className="w-full"
                disabled={accepting || isEmailMismatch}
                onClick={handleAccept}
              >
                <CheckCircle2 className="h-4 w-4" />{accepting ? "Accepting..." : "Accept invitation"}
              </Button>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
