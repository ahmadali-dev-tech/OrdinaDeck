import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
/** When the Supabase env vars are absent the app runs in local mode (browser storage only, no accounts). */
export const cloudEnabled = !!(url && anon);
export const supabase = cloudEnabled ? createClient(url!, anon!, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;
export const SUPABASE_ANON = anon;
