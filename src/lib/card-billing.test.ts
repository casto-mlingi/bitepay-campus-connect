import { test } from "node:test";
import assert from "node:assert/strict";
import { applyCardRow, nextCardRow, CARD_GRACE_MS, type CardEvent } from "./card-billing";

const DAY = 86400000;
const T0 = 1_800_000_000_000;
const ev = (o: Partial<CardEvent>): CardEvent => ({ subscription_id: "sub_1", org_id: "owner1", customer_id: "ctm_1", price_id: "growth_monthly", status: "active", period_end: T0 + 30 * DAY, cancel_scheduled: false, occurred_at: T0, ...o });
const snap = () => ({ stores: [
  { id: "s1", name: "Main", owner_user_id: "owner1", subscription: { plan: "trial", status: "active", expires_at: T0 + 2 * DAY, monthly_price: 0, started_at: 1 } },
  { id: "s2", name: "Branch", owner_user_id: "owner1", subscription: { plan: "trial", status: "active", expires_at: T0 + 2 * DAY, monthly_price: 0, started_at: 1 } },
  { id: "x", name: "Other", owner_user_id: "owner2", subscription: { plan: "starter", status: "active", expires_at: T0 + 5 * DAY, monthly_price: 10000, started_at: 1 } },
] });
type S = { stores: { id: string; subscription: { plan: string; status: string; expires_at: number } }[] };

test("a card payment activates the package on every store of that owner only", () => {
    const row = nextCardRow(null, ev({}), "live")!;
    const out = applyCardRow(snap(), row, null, T0) as unknown as S;
    assert.deepEqual(out.stores.filter((s) => s.id !== "x").map((s) => s.subscription.plan), ["growth", "growth"]);
    assert.equal(out.stores[0]!.subscription.expires_at, T0 + 30 * DAY + CARD_GRACE_MS);
    assert.equal(out.stores[2]!.subscription.plan, "starter");
  });
test("cancelling keeps access until the paid period ends", () => {
    const row = nextCardRow(null, ev({}), "live")!;
    const active = applyCardRow(snap(), row, null, T0);
    const canceled = nextCardRow(row, ev({ status: "canceled", period_end: null, occurred_at: T0 + DAY }), "live")!;
    assert.equal(canceled.status, "canceled");
    assert.equal(applyCardRow(active, canceled, row, T0 + DAY), active);
  });
test("an upgrade applies immediately", () => {
    const row = nextCardRow(null, ev({}), "live")!;
    const up = nextCardRow(row, ev({ price_id: "pro_monthly", occurred_at: T0 + DAY }), "live")!;
    assert.equal(up.plan, "pro");
    assert.equal(up.pending_plan, null);
  });
test("a downgrade waits for the next billing period", () => {
    const row = nextCardRow(null, ev({ price_id: "pro_monthly" }), "live")!;
    const down = nextCardRow(row, ev({ price_id: "starter_monthly", occurred_at: T0 + DAY }), "live")!;
    assert.deepEqual([down.plan, down.pending_plan], ["pro", "starter"]);
    const renewed = nextCardRow(down, ev({ price_id: "starter_monthly", period_end: T0 + 60 * DAY, occurred_at: T0 + 30 * DAY }), "live")!;
    assert.deepEqual([renewed.plan, renewed.pending_plan], ["starter", null]);
  });
test("ignores stale events, unknown owners and keeps an admin suspension", () => {
    const row = nextCardRow(null, ev({}), "live")!;
    assert.equal(nextCardRow(row, ev({ occurred_at: T0 - 1 }), "live"), null);
    assert.equal(nextCardRow(null, ev({ org_id: null }), "live"), null);
    const s = snap(); s.stores[0]!.subscription.status = "suspended";
    const out = applyCardRow(s, row, null, T0) as unknown as S;
    assert.equal(out.stores[0]!.subscription.status, "suspended");
  });
