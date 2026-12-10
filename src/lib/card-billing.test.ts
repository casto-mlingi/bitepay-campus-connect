import { describe, expect, it } from "bun:test";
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

describe("card billing", () => {
  it("a card payment activates the package on every store of that owner only", () => {
    const row = nextCardRow(null, ev({}), "live")!;
    const out = applyCardRow(snap(), row, null, T0) as unknown as S;
    expect(out.stores.filter((s) => s.id !== "x").map((s) => s.subscription.plan)).toEqual(["growth", "growth"]);
    expect(out.stores[0]!.subscription.expires_at).toBe(T0 + 30 * DAY + CARD_GRACE_MS);
    expect(out.stores[2]!.subscription.plan).toBe("starter");
  });
  it("cancelling keeps access until the paid period ends", () => {
    const row = nextCardRow(null, ev({}), "live")!;
    const active = applyCardRow(snap(), row, null, T0);
    const canceled = nextCardRow(row, ev({ status: "canceled", period_end: null, occurred_at: T0 + DAY }), "live")!;
    expect(canceled.status).toBe("canceled");
    expect(applyCardRow(active, canceled, row, T0 + DAY)).toBe(active);
  });
  it("an upgrade applies immediately", () => {
    const row = nextCardRow(null, ev({}), "live")!;
    const up = nextCardRow(row, ev({ price_id: "pro_monthly", occurred_at: T0 + DAY }), "live")!;
    expect(up.plan).toBe("pro");
    expect(up.pending_plan).toBeNull();
  });
  it("a downgrade waits for the next billing period", () => {
    const row = nextCardRow(null, ev({ price_id: "pro_monthly" }), "live")!;
    const down = nextCardRow(row, ev({ price_id: "starter_monthly", occurred_at: T0 + DAY }), "live")!;
    expect([down.plan, down.pending_plan]).toEqual(["pro", "starter"]);
    const renewed = nextCardRow(down, ev({ price_id: "starter_monthly", period_end: T0 + 60 * DAY, occurred_at: T0 + 30 * DAY }), "live")!;
    expect([renewed.plan, renewed.pending_plan]).toEqual(["starter", null]);
  });
  it("ignores stale events, unknown owners and keeps an admin suspension", () => {
    const row = nextCardRow(null, ev({}), "live")!;
    expect(nextCardRow(row, ev({ occurred_at: T0 - 1 }), "live")).toBeNull();
    expect(nextCardRow(null, ev({ org_id: null }), "live")).toBeNull();
    const s = snap(); s.stores[0]!.subscription.status = "suspended";
    const out = applyCardRow(s, row, null, T0) as unknown as S;
    expect(out.stores[0]!.subscription.status).toBe("suspended");
  });
});
