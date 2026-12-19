/**
 * Database side of online orders: every change runs under the same row lock as
 * uploads (select … for update on app_snapshots), bumps the revision and
 * refreshes the server memory cache, exactly like pushSnapshot.
 */
import type { Sql, TransactionSql } from "postgres";
import { placeOnlineOrder, settleLipaPayment, expireUnpaidLipa, LIPA_WINDOW_MIN, type OnlineOrderInput } from "./online-order";

type Snapshot = Record<string, unknown>;
type Row = Record<string, any>;

async function locked(tx: TransactionSql) {
  const [cur] = await tx<{ revision: number; updated_at: Date }[]>`select revision, updated_at from app_snapshots where key='global' for update`;
  if (!cur) throw new Error("Store data unavailable");
  const { cachedSnapshot } = await import("./snapshot-cache.server");
  const hit = cachedSnapshot("global", Number(cur.revision), cur.updated_at.toISOString());
  const snapshot = hit ? hit.snapshot : (JSON.parse(String((await tx`select payload from app_snapshots where key='global'`)[0].payload)) as Snapshot);
  return { snapshot, revision: Number(cur.revision) };
}

async function save(tx: TransactionSql, revision: number, snapshot: Snapshot) {
  const next = revision + 1;
  const [row] = await tx<{ updated_at: Date }[]>`update app_snapshots set revision=${next}, payload=${JSON.stringify(snapshot)}, updated_at=now() where key='global' returning updated_at`;
  const { rememberSnapshot } = await import("./snapshot-cache.server");
  rememberSnapshot("global", next, row.updated_at.toISOString(), snapshot as never);
  return next;
}

/** customerId null = guest from the public shop link (prepay by Lipa only; see public-shop). */
export async function placeOrderTx(sql: Sql, customerId: string | null, input: OnlineOrderInput, guest?: { name: string; check?: (snapshot: Snapshot) => string | null }) {
  const { ensureGatewayTables } = await import("./gateway.server");
  if (input.payment === "lipa") await ensureGatewayTables(sql);
  return sql.begin(async (tx) => {
    const { snapshot, revision } = await locked(tx);
    const fresh = expireUnpaidLipa(snapshot).snapshot;
    const blocked = guest?.check?.(fresh);
    if (blocked) return { ok: false as const, reason: blocked };
    const r = placeOnlineOrder(fresh, input, customerId, guest);
    if (!r.ok) return r;
    if (input.payment === "lipa") {
      const expires = new Date(Date.now() + LIPA_WINDOW_MIN * 60_000);
      await tx`insert into gateway_checkouts (id, store_id, amount, label, created_by, expires_at) values (${r.order.id}, ${input.store_id}, ${r.order.total_amount}, ${`Online ${r.order.receipt_no}`}, ${customerId ?? "guest"}, ${expires})`;
    }
    await save(tx, revision, r.snapshot);
    return { ok: true as const, order: r.order };
  });
}

/** Settles a Lipa order whose checkout the gateway marked paid. Also expires stale unpaid ones. */
async function settleIfPaid(tx: TransactionSql, orderId: string): Promise<{ status: string; order: Row | null }> {
  const { snapshot, revision } = await locked(tx);
  let next = expireUnpaidLipa(snapshot).snapshot;
  const [co] = await tx<{ status: string; reference: string | null; amount: string; sms_id: string | null }[]>`select status, reference, amount, sms_id from gateway_checkouts where id=${orderId}`;
  let amount = co ? Number(co.amount) : 0;
  if (co?.sms_id) { const [s] = await tx<{ amount: string }[]>`select amount from gateway_sms where id=${co.sms_id}`; if (s) amount = Number(s.amount); }
  if (co?.status === "paid") next = settleLipaPayment(next, orderId, { amount, reference: co.reference ?? "" }).snapshot;
  if (next !== snapshot) await save(tx, revision, next);
  const order = (next.orders as Row[] | undefined)?.find((o) => o.id === orderId) ?? null;
  return { status: co?.status ?? "missing", order };
}

export async function checkLipaTx(sql: Sql, orderId: string) {
  const { ensureGatewayTables } = await import("./gateway.server");
  await ensureGatewayTables(sql);
  await sql`update gateway_checkouts set status='expired' where id=${orderId} and status='pending' and expires_at < now()`;
  return sql.begin((tx) => settleIfPaid(tx, orderId));
}

/** Customer typed the receipt number from the payment SMS. */
export async function payLipaTx(sql: Sql, storeId: string, orderId: string, reference: string) {
  const { ensureGatewayTables, claimByReference } = await import("./gateway.server");
  await ensureGatewayTables(sql);
  const claim = await claimByReference(sql, storeId, orderId, reference);
  const settled = await sql.begin((tx) => settleIfPaid(tx, orderId));
  return { ...claim, order: settled.order };
}

/** The order a signed-in person may look at: their own, or any order of a store they work at. */
export function canSeeOrder(snapshot: Snapshot, uid: string, order: Row | undefined): boolean {
  if (!order) return false;
  if (order.customer_id === uid) return true;
  const me = (snapshot.profiles as Row[] | undefined)?.find((p) => p.id === uid && p.role === "staff" && !p.disabled);
  return !!me && (me.store_id === order.store_id || (me.memberships ?? []).some((m: Row) => m.store_id === order.store_id));
}

/** Food-menu checkout and custom-dish payment, written under the snapshot lock. */
export async function placeMenuOrderTx(sql: Sql, customerId: string, input: import("./online-order").MenuOrderInput) {
  const { placeMenuOrder } = await import("./online-order");
  return sql.begin(async (tx) => {
    const { snapshot, revision } = await locked(tx);
    const r = placeMenuOrder(snapshot, input, customerId);
    if (!r.ok) return r;
    await save(tx, revision, r.snapshot);
    return { ok: true as const, order: r.order };
  });
}

export async function confirmCustomQuoteTx(sql: Sql, customerId: string, requestId: string) {
  const { confirmCustomQuote } = await import("./online-order");
  return sql.begin(async (tx) => {
    const { snapshot, revision } = await locked(tx);
    const r = confirmCustomQuote(snapshot, requestId, customerId);
    if (!r.ok) return r;
    await save(tx, revision, r.snapshot);
    return { ok: true as const };
  });
}

/** Marks a completed mobile-money payment credited and writes the wallet credit in one transaction. */
export async function claimMobileTopupTx(sql: Sql, customerId: string, orderId: string) {
  const { creditMobileTopup } = await import("./online-order");
  return sql.begin(async (tx) => {
    const rows = await tx<{ amount: string; network: string; store_id: string }[]>`
      update selcom_payments set credited = true
      where order_id = ${orderId} and customer_id = ${customerId} and status = 'COMPLETED'
      returning amount, network, store_id`;
    // Also heals payments marked credited earlier whose wallet row never reached the server (the credit is idempotent).
    if (!rows[0]) return { ok: false as const };
    const { snapshot, revision } = await locked(tx);
    const r = creditMobileTopup(snapshot, { order_id: orderId, store_id: rows[0].store_id, customer_id: customerId, amount: Number(rows[0].amount), network: rows[0].network });
    if (r.credited) await save(tx, revision, r.snapshot);
    return { ok: true as const, amount: Number(rows[0].amount), network: rows[0].network };
  });
}
