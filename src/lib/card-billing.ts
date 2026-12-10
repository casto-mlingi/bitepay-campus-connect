/**
 * Card (Paddle) billing rules for BitePay account packages.
 * Pure: the webhook and server functions feed events in, and the result is
 * written to the shared records under a row lock.
 *  - A verified payment activates the package for every store of the owner at once.
 *  - Cancelling keeps access until the paid period ends (expiry is never shortened).
 *  - Upgrades apply immediately; a lower package waits for the next billing period.
 */
import { PLAN_PRICE, PLAN_LABEL, type SubscriptionPlan } from "./subscription-rules";

/** Off until the four packages exist in the payment catalog; the card option stays hidden meanwhile. */
export const CARD_CHECKOUT_ENABLED = false;
export type CardPlan = Exclude<SubscriptionPlan, "trial">;
export type CardEnv = "sandbox" | "live";
/** Monthly card price in US dollars: the international catalog's default; must match the prices in the payment catalog. */
export const CARD_PRICE_USD: Record<CardPlan, number> = { starter: 19, growth: 39, pro: 79, enterprise: 149 };
export const CARD_PRICE_ID: Record<CardPlan, string> = { starter: "starter_monthly", growth: "growth_monthly", pro: "pro_monthly", enterprise: "enterprise_monthly" };
export const CARD_RANK: Record<CardPlan, number> = { starter: 0, growth: 1, pro: 2, enterprise: 3 };
/** Renewal events can arrive a little after the period ends; never lock a paying owner out meanwhile. */
export const CARD_GRACE_MS = 24 * 60 * 60 * 1000;
const LIVE = new Set(["active", "trialing", "past_due"]);
export const isLiveCardStatus = (s: string) => LIVE.has(s);

export function planOfPriceId(priceId: string | null | undefined): CardPlan | null {
  const hit = (Object.keys(CARD_PRICE_ID) as CardPlan[]).find((p) => CARD_PRICE_ID[p] === priceId);
  return hit ?? null;
}

export type CardSubRow = {
  paddle_subscription_id: string; org_id: string; customer_id: string;
  plan: CardPlan; pending_plan: CardPlan | null; status: string;
  period_end: number | null; cancel_at_period_end: boolean; environment: CardEnv; event_at: number;
};
export type CardEvent = {
  subscription_id: string; org_id?: string | null; customer_id?: string | null; price_id?: string | null;
  status: string; period_end: number | null; cancel_scheduled: boolean; occurred_at: number;
};

/** Next stored state for a subscription, or null when the event is stale or cannot be attributed. */
export function nextCardRow(prev: CardSubRow | null, e: CardEvent, env: CardEnv): CardSubRow | null {
  if (prev && e.occurred_at < prev.event_at) return null;
  const incoming = planOfPriceId(e.price_id) ?? prev?.pending_plan ?? prev?.plan ?? null;
  const org = prev?.org_id ?? e.org_id ?? null;
  if (!incoming || !org) return null;
  const base = { paddle_subscription_id: e.subscription_id, org_id: org, customer_id: e.customer_id ?? prev?.customer_id ?? "", environment: prev?.environment ?? env, event_at: e.occurred_at };
  if (!LIVE.has(e.status)) {
    return { ...base, plan: prev?.plan ?? incoming, pending_plan: prev?.pending_plan ?? null, status: e.status, period_end: e.period_end ?? prev?.period_end ?? null, cancel_at_period_end: false };
  }
  const samePeriod = !!prev && prev.period_end != null && e.period_end === prev.period_end;
  const waits = !!prev && LIVE.has(prev.status) && samePeriod && CARD_RANK[incoming] < CARD_RANK[prev.plan];
  return { ...base, plan: waits ? prev.plan : incoming, pending_plan: waits ? incoming : null, status: e.status, period_end: e.period_end, cancel_at_period_end: e.cancel_scheduled };
}

type Row = Record<string, unknown>;
type Sub = { plan: SubscriptionPlan; status: string; expires_at: number; monthly_price?: number; started_at?: number };

/** Writes a live card subscription onto every store of its owner. Returns the same object when nothing changes. */
export function applyCardRow(snapshot: Row, row: CardSubRow, prev: CardSubRow | null, now = Date.now()): Row {
  if (!LIVE.has(row.status) || row.period_end == null) return snapshot;
  const stores = (Array.isArray(snapshot["stores"]) ? snapshot["stores"] : []) as Row[];
  let changed = false; let name = "";
  const next = stores.map((s) => {
    if (String(s["owner_user_id"] ?? s["id"]) !== row.org_id) return s;
    const sub = (s["subscription"] ?? {}) as Sub;
    const expires_at = Math.max(Number(sub.expires_at) || 0, row.period_end! + CARD_GRACE_MS);
    const status = sub.status === "suspended" ? "suspended" : "active";
    name ||= String(s["name"] ?? "");
    if (sub.plan === row.plan && sub.expires_at === expires_at && sub.status === status) return s;
    changed = true;
    return { ...s, subscription: { ...sub, plan: row.plan, monthly_price: PLAN_PRICE[row.plan], expires_at, status, started_at: sub.started_at ?? now } };
  });
  if (!changed) return snapshot;
  const out: Row = { ...snapshot, stores: next };
  if (!prev || prev.plan !== row.plan || !LIVE.has(prev.status)) {
    const log = (Array.isArray(snapshot["adminAuditLog"]) ? snapshot["adminAuditLog"] : []) as Row[];
    out["adminAuditLog"] = [{ id: `card-${row.paddle_subscription_id}-${row.event_at}`, action: "card_subscription", detail: `${name} · ${PLAN_LABEL[row.plan]} · paid by card${row.environment === "sandbox" ? " (test)" : ""}`, created_at: now }, ...log];
  }
  return out;
}
