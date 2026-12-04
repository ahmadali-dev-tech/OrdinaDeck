import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { cloudEnabled, supabase } from "@/lib/supabase";

interface Ctx {
  enabled: boolean; loading: boolean; session: Session | null; userId: string | null; email: string | null; recovery: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, name: string) => Promise<{ needsConfirmation: boolean }>;
  signOut: () => Promise<void>; resetPassword: (email: string) => Promise<void>; updatePassword: (password: string) => Promise<void>;
}
const AuthCtx = createContext<Ctx>(null!);
export const useAuth = () => useContext(AuthCtx);
const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message); };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null); const [loading, setLoading] = useState(cloudEnabled); const [recovery, setRecovery] = useState(false);
  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    let live = true;
    let authEventReceived = false;
    const { data: sub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      authEventReceived = true;
      setSession(nextSession);
      setLoading(false);
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      if (event === "SIGNED_OUT") setRecovery(false);
    });
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!live || authEventReceived) return;
      if (error) console.error("Session restore failed:", error.message);
      setSession(data.session);
      setLoading(false);
    }).catch((error: unknown) => {
      if (!live || authEventReceived) return;
      console.error("Session restore failed:", error);
      setSession(null);
      setLoading(false);
    });
    return () => { live = false; sub.subscription.unsubscribe(); };
  }, []);
  const value = useMemo<Ctx>(() => ({
    enabled: cloudEnabled, loading, session, userId: session?.user.id ?? null, email: session?.user.email ?? null, recovery,
    signIn: async (email, password) => fail((await supabase!.auth.signInWithPassword({ email, password })).error),
    signUp: async (email, password, name) => {
      const { data, error } = await supabase!.auth.signUp({ email, password, options: { data: { display_name: name.trim() }, emailRedirectTo: window.location.origin } });
      fail(error); return { needsConfirmation: !data.session };
    },
    signOut: async () => { fail((await supabase!.auth.signOut()).error); },
    resetPassword: async (email) => fail((await supabase!.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })).error),
    updatePassword: async (password) => { fail((await supabase!.auth.updateUser({ password })).error); setRecovery(false); },
  }), [loading, session, recovery]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
