import { test } from "node:test";
import assert from "node:assert/strict";
import { validateCommercial, validateBillingRecord, mergeBillingRecord, buildQuote, convert, cyclePrice, defaultCommercial, feeQuote, findItem, makeBilling, normalizeCommercial, regionFor, revenueReport, subscriptionAfterBilling, type BillingRecord, type Quote } from "./commercial";

const cfg = () => defaultCommercial();
const intl = (id: string) => { const item = findItem(cfg().catalogs.international, id); assert.ok(item); return item; };
const quote = (c = cfg(), lines = [{ item_id: "growth", qty: 1 }], extra = {}): Quote => { const q = buildQuote(c, { region: "international", lines, ...extra }); assert.ok(q.ok); return q.quote; };
const bill = (c: ReturnType<typeof cfg>, q: Quote, o = {}): BillingRecord => { const r = makeBilling(c, { id: "b1", number: "INV-1", org_id: "o1", customer_name: "Acme", quote: q, method: "bank", reference: "R1", now: 1000, ...o }); assert.ok(r.ok); return r.record; };

test("international plans cost $19, $39, $79, $149 and Hotel Edition $129 a month", () => {
  assert.deepEqual(["starter", "growth", "pro", "enterprise", "hotel"].map((p) => intl(p).price), [19, 39, 79, 149, 129]);
  assert.equal(cfg().catalogs.international.currency, "USD");
});
test("an international year costs ten months: $190, $390, $790, $1,490 and $1,290", () => {
  const cat = cfg().catalogs.international;
  assert.deepEqual(["starter", "growth", "pro", "enterprise", "hotel"].map((p) => cyclePrice(cat, intl(p), "annual")), [190, 390, 790, 1490, 1290]);
});
test("international add-ons, services and SMS packages carry the agreed prices", () => {
  const price = (id: string) => intl(id).price;
  assert.deepEqual(["branch", "register", "kds", "hotel_desk", "accounting", "api"].map(price), [5, 5, 9, 29, 15, 49]);
  assert.deepEqual(["onboarding_standard", "onboarding_advanced", "onboarding_enterprise", "training_remote", "training_onsite", "migration"].map(price), [99, 199, 399, 79, 199, 99]);
  assert.deepEqual(["sms_500", "sms_1000", "sms_2500", "sms_5000", "sms_10000"].map(price), [8, 14, 30, 55, 99]);
  assert.equal(intl("api").from, true); assert.equal(intl("onboarding_standard").from, undefined);
});
test("international fees are 0.5% card, 0.3% mobile money and bank, 0% cash and manual", () => {
  assert.deepEqual(cfg().catalogs.international.fees, { card: 0.5, mobile_money: 0.3, bank: 0.3, cash: 0, manual: 0 });
  const f = feeQuote(cfg(), "international", "card", 10000); assert.ok(f.ok); assert.equal(f.quote.total, 50);
  assert.equal(feeQuote(cfg(), "international", "cash", 10000).ok, false);
});
test("Tanzania keeps its shilling plan prices in the same system", () => {
  const cat = cfg().catalogs.local;
  assert.equal(cat.currency, "TZS");
  assert.deepEqual(["starter", "growth", "pro", "enterprise"].map((p) => findItem(cat, p)?.price), [10000, 30000, 50000, 100000]);
});
test("the catalog follows the registered billing country and the admin override wins", () => {
  const c = cfg();
  assert.equal(regionFor(c, "new"), "local");
  c.accounts["ke"] = { country: "KE" }; c.accounts["tz"] = { country: "tz" }; c.accounts["forced"] = { country: "TZ", region: "international" };
  assert.equal(regionFor(c, "ke"), "international"); assert.equal(regionFor(c, "tz"), "local"); assert.equal(regionFor(c, "forced"), "international");
});
test("conversion uses only the administrator's rates and refuses when one is missing", () => {
  const c = cfg();
  assert.equal(convert(c, 10, "USD", "TZS"), null);
  c.rates = { TZS: 2500, EUR: 0.9 };
  assert.equal(convert(c, 10, "USD", "TZS"), 25000); assert.equal(convert(c, 25000, "TZS", "USD"), 10); assert.equal(convert(c, 9, "EUR", "TZS"), 25000);
  assert.equal(convert(c, 10, "USD", "GBP"), null);
});
test("a quotation applies the offer, then the customer's country tax", () => {
  const c = cfg();
  c.promos = [{ id: "p", code: "LAUNCH", name: "Launch", percent: 10, region: "international", kinds: ["plan"], active: true }];
  c.taxes = [{ country: "KE", name: "VAT", percent: 16 }];
  const q = quote(c, [{ item_id: "growth", qty: 1 }, { item_id: "sms_500", qty: 2 }], { promo_code: "launch", country: "ke", cycle: "annual" });
  assert.equal(q.subtotal, 55); assert.equal(q.discount, 3.9); assert.equal(q.tax, 8.18); assert.equal(q.total, 59.28);
  assert.equal(buildQuote(c, { region: "local", promo_code: "LAUNCH", lines: [{ item_id: "growth", qty: 1 }] }).ok, false);
});
test("a 'from' price can be raised on a quotation but never lowered, and fixed prices cannot change", () => {
  assert.equal(quote(cfg(), [{ item_id: "api", qty: 1, unit_price: 120 } as never]).total, 120);
  assert.equal(buildQuote(cfg(), { region: "international", lines: [{ item_id: "api", qty: 1, unit_price: 20 }] }).ok, false);
  assert.equal(buildQuote(cfg(), { region: "international", lines: [{ item_id: "starter", qty: 1, unit_price: 25 }] }).ok, false);
});
test("a paid plan activates the package and later price changes leave the customer's price alone", () => {
  const c = cfg();
  const rec = bill(c, quote(c, [{ item_id: "hotel", qty: 1, cycle: "annual" } as never]));
  const sub = subscriptionAfterBilling({ plan: "trial" as const, status: "active", expires_at: 500, monthly_price: 0 }, rec, 1000) as Record<string, unknown>;
  assert.equal(sub["plan"], "pro"); assert.equal(sub["product"], "BitePay Hotel Edition"); assert.equal(sub["price"], 1290); assert.equal(sub["currency"], "USD");
  assert.equal(sub["expires_at"], 1000 + 365 * 86400000);
  const hotel = findItem(c.catalogs.international, "hotel"); assert.ok(hotel); hotel.price = 999;
  assert.equal(rec.total, 1290); assert.equal(sub["price"], 1290);
});
test("a different settlement currency needs the received amount and keeps the original currency", () => {
  const c = cfg(); const q = quote(c);
  assert.equal(makeBilling(c, { id: "b", number: "n", org_id: "o", customer_name: "A", quote: q, method: "bank", reference: "", now: 1, settlement_currency: "TZS" }).ok, false);
  c.rates = { TZS: 2500 };
  const rec = bill(c, q, { settlement_currency: "TZS", settlement_amount: 99000, processor_cost: 1500 });
  assert.equal(rec.currency, "USD"); assert.equal(rec.total, 39); assert.equal(rec.settlement_currency, "TZS"); assert.equal(rec.rate_used, 2500);
  const rep = revenueReport([rec], []);
  assert.equal(rep.fx.TZS, 1500); assert.equal(rep.gateway_costs.TZS, 1500); assert.equal(rep.revenue.international.subscription.USD, 39);
});
test("revenue separates Tanzania from international and never counts processed volume", () => {
  const c = cfg();
  const fee = feeQuote(c, "international", "mobile_money", 200000); assert.ok(fee.ok);
  const recs = [
    bill(c, quote(c, [{ item_id: "starter", qty: 1 }, { item_id: "branch", qty: 2 }])),
    { ...bill(c, fee.quote, { volume: 200000 }), id: "b2" },
    { ...bill(c, quote(c)), id: "b3", status: "void" as const },
  ];
  const rep = revenueReport(recs, [{ amount: 30000, at: 5 }]);
  assert.equal(rep.revenue.international.subscription.USD, 19); assert.equal(rep.revenue.international.addon.USD, 10);
  assert.equal(rep.revenue.international.fee.USD, 600); assert.equal(rep.volume.international.USD, 200000);
  assert.equal(rep.revenue.local.subscription.TZS, 30000); assert.equal(rep.revenue.local.subscription.USD, undefined);
});
test("saved settings survive and missing parts fall back to the defaults", () => {
  const n = normalizeCommercial({ id: "commercial", updated_at: 7, catalogs: { international: { annual_months: 9, fees: { card: 1 } } }, rates: { TZS: 2600 } });
  assert.equal(n.catalogs.international.annual_months, 9); assert.equal(n.catalogs.international.fees.card, 1); assert.equal(n.catalogs.international.fees.bank, 0.3);
  assert.equal(n.catalogs.local.currency, "TZS"); assert.equal(n.rates.TZS, 2600);
  assert.equal(normalizeCommercial(null).catalogs.international.items.length, 22);
});

test("cash and manual fees cannot be enabled, even by an invalid saved config", () => {
  const c = cfg(); c.catalogs.international.fees.cash = 1;
  assert.throws(() => validateCommercial(c), /no BitePay fee/);
  c.catalogs.international.fees.cash = 0; c.catalogs.local.fees.manual = 2;
  assert.throws(() => validateCommercial(c), /no BitePay fee/);
});
test("saved invoices cannot be repriced and cancellation requires a reason", () => {
  const rec = bill(cfg(), quote());
  assert.equal(mergeBillingRecord(rec, { ...rec, total: 2 }).total, 39);
  assert.throws(() => mergeBillingRecord(rec, { ...rec, status: "void" }), /reason/);
  const cancelled = mergeBillingRecord(rec, { ...rec, status: "void", total: 1, note: "Wrong receipt" });
  assert.equal(cancelled.total, 39); assert.equal(cancelled.status, "void");
  assert.equal(mergeBillingRecord(cancelled, rec).status, "void");
});
test("a bill needs a verified reference and registered international billing country", () => {
  const rec = bill(cfg(), quote());
  assert.throws(() => validateBillingRecord({ ...rec, reference: "" }), /reference/);
  assert.throws(() => validateBillingRecord(rec), /country/);
  const confirmed = { ...rec, country: "KE" };
  assert.doesNotThrow(() => validateBillingRecord(confirmed));
  assert.throws(() => validateBillingRecord({ ...confirmed, total: 40 }), /balance/);
});
test("a quotation cannot put two subscription plans on the same account", () => {
  assert.equal(buildQuote(cfg(), { region: "international", lines: [{ item_id: "starter", qty: 1 }, { item_id: "growth", qty: 1 }] }).ok, false);
});
