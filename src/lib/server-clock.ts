/**
 * Time as the server sees it. The phone asks the server for its time now and then and remembers how far its own
 * clock is off; `trueNow()` is the phone's clock corrected by that difference. Offline, the last known difference
 * is kept (on the phone), so a clock-in made without a connection is still corrected.
 */
const KEY = "bitepay.clock_offset";
/** A reply that took longer than this is too vague to trust. */
const MAX_ROUND_TRIP_MS = 10_000;
/** More than this and the phone's own clock is clearly wrong. */
export const CLOCK_SKEW_WARN_MS = 2 * 60_000;

/** How far ahead of this phone the server is, from one question and answer. */
export function offsetFromSample(sentAt: number, receivedAt: number, serverNow: number): number | null {
  const trip = receivedAt - sentAt;
  if (!Number.isFinite(trip) || trip < 0 || trip > MAX_ROUND_TRIP_MS || !Number.isFinite(serverNow)) return null;
  return Math.round(serverNow - (sentAt + receivedAt) / 2);
}

let offset = 0;
try { if (typeof localStorage !== "undefined") { const n = Number(localStorage.getItem(KEY)); if (Number.isFinite(n)) offset = n; } } catch { /* storage blocked */ }

export const clockOffsetMs = () => offset;
export const trueNow = () => Date.now() + offset;

/** Asks the server for the time and keeps the difference. Quiet when offline. */
export async function syncClock(ask: () => Promise<{ now: number }>): Promise<void> {
  const sent = Date.now();
  try {
    const { now } = await ask();
    const next = offsetFromSample(sent, Date.now(), now);
    if (next === null) return;
    offset = next;
    try { localStorage.setItem(KEY, String(next)); } catch { /* storage blocked */ }
  } catch { /* offline: keep the last difference */ }
}
