/**
 * Sign-in helpers: a time limit for the "is the server there?" question, and a small record of how long
 * recent sign-ins took, so a slow sign-in can be explained from facts instead of guesses.
 */

/** Wait this long for the server when this phone has signed in before (it can open without internet instead). */
export const SIGNIN_SERVER_WAIT_MS = 10_000;
/** First time on this phone there is no offline fallback, so be patient with a slow connection. */
export const FIRST_SIGNIN_SERVER_WAIT_MS = 45_000;

export class SignInTimeout extends Error {
  constructor(ms: number) { super(`The server did not answer within ${Math.round(ms / 1000)} seconds`); this.name = "SignInTimeout"; }
}

/** The promise's own result, or a SignInTimeout once `ms` have passed. The timer never outlives the promise. */
export function withinTime<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new SignInTimeout(ms)), ms); });
  return Promise.race([work, limit]).finally(() => { if (timer) clearTimeout(timer); });
}

export type SignInRoute = "online" | "offline" | "offline-after-timeout" | "failed";
export type SignInTiming = { at: number; route: SignInRoute; ms: number; pull_ms?: number };

const KEY = "bitepay.signin_timing";
const KEEP = 10;

/** Last few sign-ins on this device (newest first). Never throws; storage may be blocked. */
export function readSignInTimings(): SignInTiming[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}

export function recordSignIn(entry: SignInTiming) {
  try { localStorage.setItem(KEY, JSON.stringify([entry, ...readSignInTimings()].slice(0, KEEP))); } catch { /* not recorded */ }
}
