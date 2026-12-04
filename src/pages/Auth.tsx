import { useState } from "react";
import { z } from "zod";
import {
  ArrowRight, CheckCircle2, Eye, EyeOff, Loader2, LockKeyhole,
  Mail, Sparkles, UserRound, Zap,
} from "lucide-react";
import { Button, Input } from "@/components/ui/primitives";
import { Field } from "@/components/ui/form";
import { useAuth } from "@/auth/AuthProvider";
import { BrandMark } from "@/components/brand/BrandMark";

type Mode = "signin" | "signup" | "reset";
const email = z.string().trim().email("Enter a valid email address");
const password = z.string().min(8, "Use at least 8 characters").max(72, "Use at most 72 characters");

export default function Auth() {
  const auth = useAuth();
  const [mode, setMode] = useState<Mode>("signin");
  const [f, setF] = useState({ name: "", email: "", password: "", confirm: "" });
  const [err, setErr] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const recovery = auth.recovery;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    const errors: Record<string, string> = {};
    const check = (k: string, s: z.ZodTypeAny, v: string) => {
      const r = s.safeParse(v);
      if (!r.success) errors[k] = r.error.issues[0].message;
    };
    if (!recovery) check("email", email, f.email);
    if (recovery || mode !== "reset") check("password", mode === "signin" && !recovery ? z.string().min(1, "Enter your password") : password, f.password);
    if (recovery || mode === "signup") if (f.password !== f.confirm) errors.confirm = "Passwords don't match";
    setErr(errors);
    if (Object.keys(errors).length) return;
    setBusy(true);
    try {
      if (recovery) {
        await auth.updatePassword(f.password);
      } else if (mode === "signin") {
        await auth.signIn(f.email.trim(), f.password);
      } else if (mode === "signup") {
        const r = await auth.signUp(f.email.trim(), f.password, f.name);
        if (r.needsConfirmation) setMsg("Your account is almost ready. Check your inbox to confirm your email.");
      } else {
        await auth.resetPassword(f.email.trim());
        setMsg("If an account exists for that address, a reset link is on its way.");
      }
    } catch (x) {
      setErr({ form: (x as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const title = recovery ? "Set a new password" : mode === "signin" ? "Welcome back" : mode === "signup" ? "Create your account" : "Reset your password";
  const subtitle = recovery
    ? "Choose a strong password for your OrdinaDeck account."
    : mode === "signin"
      ? "Sign in to pick up right where your business left off."
      : mode === "signup"
        ? "Your business command center starts with one account."
        : "Enter your email and we'll send you a secure reset link.";

  const switchMode = (next: Mode) => {
    setMode(next);
    setErr({});
    setMsg("");
    setShowPassword(false);
    setShowConfirm(false);
  };

  return (
    <main className="auth-page min-h-screen">
      <section className="auth-showcase">
        <div className="auth-showcase-glow auth-glow-one" />
        <div className="auth-showcase-glow auth-glow-two" />
        <div className="auth-showcase-inner">
          <a href="/" className="auth-brand" aria-label="OrdinaDeck home">
            <span className="auth-brand-icon"><BrandMark className="h-8 w-8" /></span>
            <span>Ordina<span>Deck</span></span>
          </a>

          <div className="auth-hero-copy">
            <div className="auth-eyebrow"><Sparkles size={14} /> YOUR BUSINESS, IN SYNC</div>
            <h1>Make room for<br /><span>the work that</span><br />moves you forward.</h1>
            <p>One intelligent workspace for your orders, money, projects and everyday operations.</p>
          </div>

          <div className="auth-feature-card">
            <div className="auth-feature-top">
              <div className="auth-feature-mark"><Zap size={17} fill="currentColor" /></div>
              <div><strong>Your business at a glance</strong><small>Everything connected. Nothing missed.</small></div>
              <span className="auth-live-dot" />
            </div>
            <div className="auth-mini-stats">
              <div><small>Revenue tracked</small><strong>$12,840<span>.00</span></strong><em>↗ 12.8% this month</em></div>
              <div className="auth-mini-chart" aria-hidden="true">
                {[28, 43, 34, 58, 48, 72, 60, 88, 67, 100, 78, 92].map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}
              </div>
            </div>
            <div className="auth-feature-foot"><span><CheckCircle2 size={13} /> All systems in sync</span><span>ORDINADECK AI</span></div>
          </div>

          <div className="auth-showcase-bottom">
            <div className="auth-avatar-stack"><span>J</span><span>M</span><span>A</span><b>+</b></div>
            <p>Built for independent minds<br /><strong>and ambitious businesses.</strong></p>
          </div>
        </div>
      </section>

      <section className="auth-form-side">
        <div className="auth-mobile-brand">
          <BrandMark className="h-8 w-8" /><strong>OrdinaDeck</strong>
        </div>
        <div className="auth-form-wrap">
          <div className="auth-form-heading">
            <div className="auth-form-kicker">{recovery ? "ACCOUNT SECURITY" : mode === "signin" ? "WELCOME BACK" : mode === "signup" ? "GET STARTED" : "ACCOUNT RECOVERY"}</div>
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </div>

          {!recovery && mode !== "reset" && (
            <div className="auth-mode-switch" role="tablist" aria-label="Account access">
              <button type="button" role="tab" aria-selected={mode === "signin"} className={mode === "signin" ? "active" : ""} onClick={() => switchMode("signin")}>Sign in</button>
              <button type="button" role="tab" aria-selected={mode === "signup"} className={mode === "signup" ? "active" : ""} onClick={() => switchMode("signup")}>Create account</button>
            </div>
          )}

          <form onSubmit={submit} className="auth-form" noValidate>
            {mode === "signup" && !recovery && (
              <Field label="Your name" error={err.name}>
                <div className="auth-input-wrap"><UserRound size={17} /><Input className="auth-input" autoComplete="name" placeholder="e.g. Alex Morgan" value={f.name} onChange={set("name")} maxLength={80} /></div>
              </Field>
            )}
            {!recovery && (
              <Field label="Email address" error={err.email}>
                <div className="auth-input-wrap"><Mail size={17} /><Input className="auth-input" type="email" autoComplete="email" autoFocus placeholder="you@company.com" value={f.email} onChange={set("email")} /></div>
              </Field>
            )}
            {(recovery || mode !== "reset") && (
              <Field label={recovery ? "New password" : "Password"} error={err.password}>
                <div className="auth-input-wrap"><LockKeyhole size={17} /><Input className="auth-input auth-password-input" type={showPassword ? "text" : "password"} autoComplete={mode === "signin" && !recovery ? "current-password" : "new-password"} placeholder={mode === "signin" && !recovery ? "Enter your password" : "At least 8 characters"} value={f.password} onChange={set("password")} /><button className="auth-eye" type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>
              </Field>
            )}
            {(recovery || mode === "signup") && (
              <Field label="Confirm password" error={err.confirm}>
                <div className="auth-input-wrap"><LockKeyhole size={17} /><Input className="auth-input auth-password-input" type={showConfirm ? "text" : "password"} autoComplete="new-password" placeholder="Enter your password again" value={f.confirm} onChange={set("confirm")} /><button className="auth-eye" type="button" onClick={() => setShowConfirm(!showConfirm)} aria-label={showConfirm ? "Hide password" : "Show password"}>{showConfirm ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>
              </Field>
            )}

            {!recovery && mode === "signin" && (
              <div className="auth-forgot-row"><span>Keep your account secure</span><button type="button" onClick={() => switchMode("reset")}>Forgot password?</button></div>
            )}
            {err.form && <p className="auth-error" role="alert">{err.form}</p>}
            {msg && <p className="auth-success" role="status"><CheckCircle2 size={17} />{msg}</p>}
            <Button type="submit" variant="primary" className="auth-submit" disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <>{recovery ? "Update password" : mode === "signin" ? "Sign in to your workspace" : mode === "signup" ? "Create your account" : "Send reset link"}<ArrowRight size={17} /></>}
            </Button>
          </form>

          <div className="auth-form-bottom">
            {recovery || mode === "reset" ? (
              <button type="button" onClick={() => switchMode("signin")}>← Back to sign in</button>
            ) : mode === "signin" ? (
              <p>New to OrdinaDeck? <button type="button" onClick={() => switchMode("signup")}>Create a free account</button></p>
            ) : (
              <p>Already have an account? <button type="button" onClick={() => switchMode("signin")}>Sign in instead</button></p>
            )}
            <div className="auth-security"><LockKeyhole size={13} /> Your data is encrypted and secure</div>
          </div>
        </div>
        <footer className="auth-copyright">© {new Date().getFullYear()} OrdinaDeck. Made for your next chapter.</footer>
      </section>
    </main>
  );
}
