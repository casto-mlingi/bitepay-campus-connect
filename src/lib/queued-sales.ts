/**
 * Sales rung without a connection wait in a queue on the phone and are recorded when the phone can send them.
 *
 * Rules that keep that queue honest:
 *  - a queued sale is NEVER removed. It is marked sent (sent_at, order_id) or set aside (aside), because the server
 *    keeps every row it has ever been given and a removed row would come back from it as "waiting" again;
 *  - sending is idempotent: the order made from a queued sale carries its queue id, so pressing Send twice, or two
 *    devices sending the same row, can never record the sale twice;
 *  - a sale that already happened is never refused for stock or permission reasons, because the goods and the money
 *    have already changed hands (see the replay option of the sale actions in store.tsx).
 */

type QueuedItem = { product_id: string; price: number; qty: number };
export type QueuedLike = {
  id: string;
  store_id: string;
  queued_at: number;
  items: QueuedItem[];
  shift_id?: string;
  cashier_id?: string;
  /** Set by code that keeps the queue honest (this file). Rows without it come from older versions. */
  v?: number;
  /** Set when the sale has been recorded as a normal order. */
  sent_at?: number;
  order_id?: string;
  /** Set when a person gave up sending it; it stays in the reports as "set aside". */
  aside?: { at: number; by_id?: string; by_name?: string; reason: string; shift_id?: string };
  error?: string;
  /** A person looked at "looks already sent" and said it is a different sale. */
  force_send?: boolean;
};
type OrderLike = { id: string; store_id: string; items: QueuedItem[]; created_at: number; cashier_id?: string; queue_id?: string; status?: string };

export const QUEUE_VERSION = 2;
export const REASON_NO_SHIFT = "No shift is open on this device. Open the shift first.";
export const REASON_OTHER_SHIFT = "This sale was rung on another shift.";
export const REASON_LOOKS_SENT = "This looks like a sale that was already sent.";

export const isOpenQueued = (p: Pick<QueuedLike, "sent_at" | "aside">) => !p.sent_at && !p.aside;
export const queuedAmount = (p: Pick<QueuedLike, "items">) => p.items.reduce((n, i) => n + i.price * i.qty, 0);

/** "2 × Bread, 1 × Milk" style key of what was bought, ignoring order. */
const basketKey = (items: QueuedItem[]) => {
  const m = new Map<string, number>();
  for (const i of items) m.set(i.product_id, (m.get(i.product_id) ?? 0) + i.qty);
  return [...m.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, q]) => `${id}:${q}`).join("|");
};

const LOOKS_SENT_WINDOW_MS = 30 * 86_400_000;

/**
 * Older versions removed a queued sale from the phone after sending it, but the server kept it and handed it back
 * later as "waiting". Such a ghost matches an order made at or after the time it was queued, with the same goods
 * and the same cashier. This only ever points at a likely match for a person to confirm; it never decides alone for
 * a sale made by the current code.
 */
export function likelyRecorded(p: QueuedLike, orders: OrderLike[]): OrderLike | undefined {
  const key = basketKey(p.items);
  let best: OrderLike | undefined;
  for (const o of orders) {
    if (o.store_id !== p.store_id || o.queue_id || o.status === "cancelled") continue;
    if (o.created_at < p.queued_at || o.created_at - p.queued_at > LOOKS_SENT_WINDOW_MS) continue;
    if (p.cashier_id && o.cashier_id && p.cashier_id !== o.cashier_id) continue;
    if (basketKey(o.items) !== key) continue;
    if (!best || o.created_at < best.created_at) best = o;
  }
  return best;
}

export type ReplayDecision =
  | { action: "recorded"; order_id: string }
  | { action: "blocked"; reason: string; match_order_id?: string }
  | { action: "run" };

/** What to do with one waiting sale when the person presses Send. */
export function decideReplay(p: QueuedLike, ctx: { activeShiftId?: string; orders: OrderLike[] }): ReplayDecision {
  const done = ctx.orders.find((o) => o.queue_id === p.id);
  if (done) return { action: "recorded", order_id: done.id };
  if (!ctx.activeShiftId) return { action: "blocked", reason: REASON_NO_SHIFT };
  if (p.shift_id && p.shift_id !== ctx.activeShiftId) return { action: "blocked", reason: REASON_OTHER_SHIFT };
  if (!p.v && !p.force_send) {
    const match = likelyRecorded(p, ctx.orders);
    if (match) return { action: "blocked", reason: REASON_LOOKS_SENT, match_order_id: match.id };
  }
  return { action: "run" };
}
