import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { CARD_PRICE_ID, CARD_RANK, isLiveCardStatus, type CardSubRow } from "./card-billing";

const Env = z.enum(["sandbox", "live"]);
const Plan = z.enum(["starter", "growth", "pro", "enterprise"]);
const priceIds = Object.values(CARD_PRICE_ID);

type Member = { id: string; disabled?: boolean; store_id?: string; staff_role?: string; memberships?: { store_id: string; staff_role: string }[] };
type StoreRow = { id: string; owner_user_id?: string };

/** Only the signed-in owner of this store's account may read or change its card billing. */
async function requireOwner(storeId: string) {
  const { readSessionCookie } = await import("./auth/session.server");
  const s = readSessionCookie();
  if (!s || s.role !== "staff") throw new Error("Please sign in again.");
  const { getSql } = await import("./db.server");
  const sql = getSql();
  const [row] = await sql<{ payload: string }[]>`select payload from app_snapshots where key='global'`;
  const snap = row ? (JSON.parse(String(row.payload)) as { profiles?: Member[]; stores?: StoreRow[] }) : {};
  const me = (snap.profiles ?? []).find((p) => p.id === s.uid && !p.disabled);
  const role = me?.memberships?.find((m) => m.store_id === storeId)?.staff_role ?? (me?.store_id === storeId ? me?.staff_role : undefined);
  const store = (snap.stores ?? []).find((x) => x.id === storeId);
  if (!store || role !== "owner") throw new Error("Only the owner can manage the account package.");
  return { sql, orgId: store.owner_user_id ?? store.id };
}

const dto = (r: CardSubRow | null) => r && { plan: r.plan, pending_plan: r.pending_plan, status: r.status, period_end: r.period_end, cancel_at_period_end: r.cancel_at_period_end, live: isLiveCardStatus(r.status) };

async function paddlePriceId(env: "sandbox" | "live", priceId: string): Promise<string> {
  const { gatewayFetch } = await import("./paddle.server");
  const res = await gatewayFetch(env, `/prices?external_id=${encodeURIComponent(priceId)}`);
  const body = (await res.json()) as { data?: { id: string }[] };
  const id = body.data?.[0]?.id;
  if (!id) throw new Error("This package is not available for card payment yet.");
  return id;
}

export const resolvePaddlePrice = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ priceId: z.string().refine((v) => priceIds.includes(v)), environment: Env }).parse(d))
  .handler(async ({ data }) => paddlePriceId(data.environment, data.priceId));

export const getCardBilling = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ store_id: z.string().min(1).max(100), environment: Env }).parse(d))
  .handler(async ({ data }) => {
    const { sql, orgId } = await requireOwner(data.store_id);
    const { loadCardRow } = await import("./card-billing.server");
    return dto(await loadCardRow(sql, orgId, data.environment));
  });

/** Upgrade: starts now and charges the difference. Downgrade: no charge now, starts at the next renewal. */
export const changeCardPlan = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ store_id: z.string().min(1).max(100), plan: Plan, environment: Env }).parse(d))
  .handler(async ({ data }) => {
    const { sql, orgId } = await requireOwner(data.store_id);
    const { loadCardRow, recordCardEvent } = await import("./card-billing.server");
    const row = await loadCardRow(sql, orgId, data.environment);
    if (!row || !isLiveCardStatus(row.status)) return { ok: false as const, reason: "No active card payment. Pay by card first." };
    if (row.cancel_at_period_end) return { ok: false as const, reason: "This package is set to cancel. Open Manage card payment to keep it, then change package." };
    const upgrade = CARD_RANK[data.plan] > CARD_RANK[row.plan];
    const { gatewayFetch } = await import("./paddle.server");
    const res = await gatewayFetch(data.environment, `/subscriptions/${row.paddle_subscription_id}`, {
      method: "PATCH",
      body: JSON.stringify({ items: [{ price_id: await paddlePriceId(data.environment, CARD_PRICE_ID[data.plan]), quantity: 1 }], proration_billing_mode: upgrade ? "prorated_immediately" : "do_not_bill" }),
    });
    const body = (await res.json().catch(() => null)) as { data?: { status: string; updated_at?: string; current_billing_period?: { ends_at?: string } | null; scheduled_change?: { action?: string } | null } } | null;
    if (!res.ok || !body?.data) {
      console.error("Card plan change failed", res.status);
      return { ok: false as const, reason: upgrade ? "The card could not be charged for the upgrade. Check the card in Manage card payment." : "The package could not be changed. Try again." };
    }
    const d = body.data;
    const next = await recordCardEvent(sql, data.environment, {
      subscription_id: row.paddle_subscription_id, price_id: CARD_PRICE_ID[data.plan], status: d.status,
      period_end: d.current_billing_period?.ends_at ? new Date(d.current_billing_period.ends_at).getTime() : row.period_end,
      cancel_scheduled: d.scheduled_change?.action === "cancel", occurred_at: d.updated_at ? new Date(d.updated_at).getTime() : Date.now(),
    });
    return { ok: true as const, upgrade, billing: dto(next ?? row) };
  });

/** A temporary link where the owner cancels, changes the card or downloads invoices. */
export const openCardPortal = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ store_id: z.string().min(1).max(100), environment: Env }).parse(d))
  .handler(async ({ data }) => {
    const { sql, orgId } = await requireOwner(data.store_id);
    const { loadCardRow } = await import("./card-billing.server");
    const row = await loadCardRow(sql, orgId, data.environment);
    if (!row?.customer_id) return { url: null };
    const { gatewayFetch } = await import("./paddle.server");
    const res = await gatewayFetch(data.environment, `/customers/${row.customer_id}/portal-sessions`, { method: "POST", body: JSON.stringify({ subscription_ids: [row.paddle_subscription_id] }) });
    const body = (await res.json().catch(() => null)) as { data?: { urls?: { general?: { overview?: string } } } } | null;
    return { url: body?.data?.urls?.general?.overview ?? null };
  });
