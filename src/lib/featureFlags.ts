/**
 * Lightweight feature flags helper.
 * Override via Vite env vars (e.g. VITE_FF_BOOKINGS=false) or localStorage key "ordinadeck:ff:<flag>".
 */
export type FeatureFlag = "team" | "bookings" | "portfolio" | "aiAssistant" | "smartTools";

const DEFAULTS: Record<FeatureFlag, boolean> = {
  team: true,
  bookings: true,
  portfolio: true,
  aiAssistant: true,
  smartTools: true,
};

const ENV_MAP: Record<FeatureFlag, string | undefined> = {
  team: import.meta.env.VITE_FF_TEAM,
  bookings: import.meta.env.VITE_FF_BOOKINGS,
  portfolio: import.meta.env.VITE_FF_PORTFOLIO,
  aiAssistant: import.meta.env.VITE_FF_AI_ASSISTANT,
  smartTools: import.meta.env.VITE_FF_SMART_TOOLS,
};

export function isFeatureEnabled(flag: FeatureFlag): boolean {
  try {
    const local = localStorage.getItem(`ordinadeck:ff:${flag}`);
    if (local === "true" || local === "1") return true;
    if (local === "false" || local === "0") return false;
  } catch {
    // ignore storage errors
  }
  const envVal = ENV_MAP[flag];
  if (envVal === "true" || envVal === "1") return true;
  if (envVal === "false" || envVal === "0") return false;
  return DEFAULTS[flag];
}
