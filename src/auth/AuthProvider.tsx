import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { cloudEnabled, supabase } from "@/lib/supabase";
import { getDeviceId, isCurrentDeviceRevoked, registerCurrentDevice } from "@/lib/deviceSessions";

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
    const client = supabase;
    if (!client) { setLoading(false); return; }
    let live = true;
    let authEventReceived = false;
    const scrubLargeAvatarMeta = (s: Session | null) => {
      const av = s?.user?.user_metadata?.avatar_url;
      if (typeof av === "string" && av.startsWith("data:")) {
        void client.auth.updateUser({ data: { avatar_url: null } }).then(() => client.auth.refreshSession()).catch(() => null);
      }
    };
    const { data: sub } = client.auth.onAuthStateChange((event, nextSession) => {
      authEventReceived = true;
      setSession(nextSession);
      scrubLargeAvatarMeta(nextSession);
      setLoading(false);
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      if (event === "SIGNED_OUT") setRecovery(false);
    });
    void client.auth.getSession().then(async ({ data, error }) => {
      if (!live || authEventReceived) return;
      if (error) console.error("Session restore failed:", error.message);
      if (data.session?.user?.id) {
        const revoked = await isCurrentDeviceRevoked(data.session.user.id);
        if (revoked && live) {
          await client.auth.signOut();
          setSession(null);
          setLoading(false);
          return;
        }
        void registerCurrentDevice(false);
      }
      setSession(data.session);
      scrubLargeAvatarMeta(data.session);
      setLoading(false);
    }).catch((error: unknown) => {
      if (!live || authEventReceived) return;
      console.error("Session restore failed:", error);
      setSession(null);
      setLoading(false);
    });
    const currentDeviceId = getDeviceId();
    const channel = client
      .channel("device-revocation")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "user_sessions" }, (payload) => {
        const row = payload.new as { device_id?: string; revoked_at?: string | null } | undefined;
        if (row?.device_id === currentDeviceId && row?.revoked_at && live) {
          void client.auth.signOut();
        }
      })
      .subscribe();

    return () => {
      live = false;
      sub.subscription.unsubscribe();
      void client.removeChannel(channel);
    };
  }, []);
  const value = useMemo<Ctx>(() => ({
    enabled: cloudEnabled, loading, session, userId: session?.user.id ?? null, email: session?.user.email ?? null, recovery,
    signIn: async (email, password) => { fail((await supabase!.auth.signInWithPassword({ email, password })).error); void registerCurrentDevice(true); },
    signUp: async (email, password, name) => {
      const redirectTo = (import.meta.env.VITE_SITE_URL as string | undefined)?.trim().replace(/\/+$/, "") || window.location.origin;
      const { data, error } = await supabase!.auth.signUp({ email, password, options: { data: { display_name: name.trim() }, emailRedirectTo: redirectTo } });
      fail(error); return { needsConfirmation: !data.session };
    },
    signOut: async () => { fail((await supabase!.auth.signOut()).error); },
    resetPassword: async (email) => {
      const redirectTo = (import.meta.env.VITE_SITE_URL as string | undefined)?.trim().replace(/\/+$/, "") || window.location.origin;
      return fail((await supabase!.auth.resetPasswordForEmail(email, { redirectTo })).error);
    },
    updatePassword: async (password) => { fail((await supabase!.auth.updateUser({ password })).error); setRecovery(false); },
  }), [loading, session, recovery]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
