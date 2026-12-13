/** Retry policy for the Monday email digest: a few attempts with a gap, never a 30-second loop. */
export const MAX_EMAIL_ATTEMPTS = 3;
export const RETRY_GAP_MS = 30 * 60 * 1000;

export interface RetryState { day: string; attempts: number; nextAt: number }

const forDay = (s: RetryState | null | undefined, day: string): RetryState =>
  s && s.day === day && Number.isFinite(s.attempts) && Number.isFinite(s.nextAt) ? s : { day, attempts: 0, nextAt: 0 };

export function retryDecision(s: RetryState | null | undefined, day: string, now: number): "send" | "wait" | "giveup" {
  const st = forDay(s, day);
  if (st.attempts >= MAX_EMAIL_ATTEMPTS) return "giveup";
  if (st.attempts > 0 && now < st.nextAt) return "wait";
  return "send";
}

export const afterFailure = (s: RetryState | null | undefined, day: string, now: number): RetryState => {
  const st = forDay(s, day);
  return { day, attempts: st.attempts + 1, nextAt: now + RETRY_GAP_MS };
};
