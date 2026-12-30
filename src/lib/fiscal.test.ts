import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanDeviceInput, defaultConfig, publicFields, bridgeHealth, buildFiscalPayload, payloadError, parseBridgeResult, afterFailure, retryDelayMs,
  cleanFiscalNo, applyMaps, newBridgeKey, normalizeBridgeKey, formatBridgeKey, BRIDGE_ONLINE_MS, MAX_ATTEMPTS, type OrderLike, type FiscalConfig,
} from "./fiscal";

const cfg = (o: Partial<FiscalConfig> = {}): FiscalConfig => ({ ...defaultConfig(), ...o });
/** A valid form as the Settings screen sends it; `o.config` overrides single config values. */
const input = (o: { config?: Record<string, unknown>; [k: string]: unknown } = {}) => {
  const { config, ...rest } = o;
  return { label: "Till 1 EFD", brand: "Acme", model: "X1", serial: "SN123", mode: "bridge", ...rest, config: { host: "192.168.1.50", port: 3999, driver: "simulator", fields: [], ...config } };
};

/* ---------- Describing a machine ---------- */

test("a machine needs a name; brand, model and serial are free text", () => {
  assert.equal(cleanDeviceInput({ ...input(), label: "  " }).ok, false);
  const r = cleanDeviceInput(input());
  assert.ok(r.ok);
  if (r.ok) { assert.equal(r.value.label, "Till 1 EFD"); assert.equal(r.value.brand, "Acme"); assert.equal(r.value.config.port, 3999); assert.equal(r.value.mode, "bridge"); assert.equal(r.value.enabled, true); }
});

test("address and port are checked", () => {
  assert.equal(cleanDeviceInput(input({ config: { host: "192.168.1.50 ; rm -rf" } })).ok, false);
  assert.equal(cleanDeviceInput(input({ config: { port: 70000 } })).ok, false);
  assert.equal(cleanDeviceInput(input({ config: { port: "abc" } })).ok, false);
  assert.ok(cleanDeviceInput(input({ config: { host: "COM3", port: null } })).ok, "a COM port works as an address");
  assert.ok(cleanDeviceInput(input({ config: { host: "efd.shop.local" } })).ok);
});

test("extra settings: unique names, empty rows ignored, limit", () => {
  const f = (name: string, value = "x", secret = false) => ({ name, value, secret });
  assert.equal(cleanDeviceInput(input({ config: { fields: [f("Baud"), f("baud")] } })).ok, false, "same name twice");
  assert.equal(cleanDeviceInput(input({ config: { fields: [f("", "5")] } })).ok, false, "value without a name");
  const ok = cleanDeviceInput(input({ config: { fields: [f("Baud", "115200"), f("", "")] } }));
  assert.ok(ok.ok); if (ok.ok) assert.equal(ok.value.config.fields.length, 1);
  const many = Array.from({ length: 21 }, (_, i) => f(`f${i}`));
  assert.equal(cleanDeviceInput(input({ config: { fields: many } })).ok, false);
});

test("a hidden value left empty keeps the saved one; a new value replaces it", () => {
  const prev = cfg({ fields: [{ name: "Operator password", value: "1234", secret: true }] });
  const keep = cleanDeviceInput(input({ config: { fields: [{ name: "operator password", value: "", secret: true }] } }), prev);
  assert.ok(keep.ok); if (keep.ok) assert.equal(keep.value.config.fields[0].value, "1234");
  const change = cleanDeviceInput(input({ config: { fields: [{ name: "Operator password", value: "9999", secret: true }] } }), prev);
  assert.ok(change.ok); if (change.ok) assert.equal(change.value.config.fields[0].value, "9999");
  const fresh = cleanDeviceInput(input({ config: { fields: [{ name: "Operator password", value: "", secret: true }] } }));
  assert.ok(fresh.ok); if (fresh.ok) assert.equal(fresh.value.config.fields[0].value, "");
});

test("the screen never receives a hidden value", () => {
  const pub = publicFields([{ name: "User", value: "ann" }, { name: "Password", value: "s3cret", secret: true }]);
  assert.deepEqual(pub, [{ name: "User", value: "ann", secret: false, has_value: true }, { name: "Password", value: "", secret: true, has_value: true }]);
  assert.ok(!JSON.stringify(pub).includes("s3cret"));
});

test("tax and payment names default sensibly and reject odd characters", () => {
  const r = cleanDeviceInput(input());
  assert.ok(r.ok); if (r.ok) { assert.deepEqual(r.value.config.tax_map, { A: "A", B: "B", C: "C", D: "D", E: "E" }); assert.equal(r.value.config.pay_map.cash, "CASH"); }
  assert.equal(cleanDeviceInput(input({ config: { tax_map: { A: "<script>" } } })).ok, false);
  const mapped = cleanDeviceInput(input({ config: { tax_map: { A: "1", E: "5" } } }));
  assert.ok(mapped.ok); if (mapped.ok) { assert.equal(mapped.value.config.tax_map.A, "1"); assert.equal(mapped.value.config.tax_map.B, "B"); }
});

test("a bridge machine other than the simulator needs some way to reach the machine", () => {
  assert.equal(cleanDeviceInput(input({ config: { host: "", port: null, driver: "mybrand", fields: [] } })).ok, false);
  assert.ok(cleanDeviceInput(input({ mode: "manual", config: { host: "", port: null, driver: "mybrand", fields: [] } })).ok, "a hand-typed machine has no connection to describe");
  assert.ok(cleanDeviceInput(input({ config: { host: "", port: null, driver: "mybrand", fields: [{ name: "COM port", value: "COM3" }] } })).ok, "one setting from the manual is enough");
});

/* ---------- Health ---------- */

test("bridge health: never, online, offline; manual machines have no bridge", () => {
  const now = 1_000_000;
  assert.equal(bridgeHealth({ mode: "bridge", last_seen: null }, now), "never");
  assert.equal(bridgeHealth({ mode: "bridge", last_seen: now - 10_000 }, now), "online");
  assert.equal(bridgeHealth({ mode: "bridge", last_seen: now - BRIDGE_ONLINE_MS - 1 }, now), "offline");
  assert.equal(bridgeHealth({ mode: "manual", last_seen: null }, now), "manual");
});

/* ---------- The receipt ---------- */

const sale = (o: Partial<OrderLike> = {}): OrderLike => ({
  id: "o-1", receipt_no: "R-1", created_at: 1000, cashier_name: "Getrude", customer_id: "walkin", customer_name: "Walk-in",
  items: [{ name: "Rice 1kg", price: 3000, qty: 2, tax_code: "E" }, { name: "Soda", price: 1180, qty: 1, tax_code: "A" }],
  total_amount: 7180, vat_mode: "inclusive", vat_amount: 180, tender: "cash", amount_received: 10000, change_returned: 2820, ...o,
});
const maps = { tax_map: { A: "1", B: "2", C: "3", D: "4", E: "5" }, pay_map: { cash: "CASH", mobile: "EMONEY", wallet: "WAL", credit: "INV" } };

test("a cash sale becomes a receipt in the machine's own tax and payment names", () => {
  const b = buildFiscalPayload(sale(), maps);
  assert.ok(b.ok); if (!b.ok) return;
  const p = b.payload;
  assert.equal(p.kind, "sale"); assert.equal(p.ref, "o-1"); assert.equal(p.total, 7180); assert.equal(p.vat_total, 180); assert.equal(p.prices_include_vat, true);
  assert.deepEqual(p.lines.map((l) => [l.tax_code, l.tax_name, l.total, l.vat]), [["E", "5", 6000, 0], ["A", "1", 1180, 180]]);
  assert.deepEqual(p.payments, [{ kind: "cash", name: "CASH", amount: 7180, tendered: 10000, change: 2820 }]);
  assert.equal(p.customer, null, "walk-in customers are not named");
  assert.equal(payloadError(p), null);
});

test("VAT added at the till: the line total holds the VAT", () => {
  const b = buildFiscalPayload(sale({ items: [{ name: "Soda", price: 1000, qty: 3, tax_code: "A" }], total_amount: 3540, vat_mode: "exclusive", vat_amount: 540, amount_received: 3540, change_returned: 0 }), maps);
  assert.ok(b.ok); if (!b.ok) return;
  assert.equal(b.payload.prices_include_vat, false);
  assert.equal(b.payload.lines[0].total, 3540); assert.equal(b.payload.lines[0].vat, 540);
});

test("a wallet part and a debt part are separate payments that add up", () => {
  const b = buildFiscalPayload(sale({ wallet_paid: 4000, debt_added: 1000, amount_received: undefined, change_returned: undefined, customer_id: "c1", customer_name: "Asha" }), maps);
  assert.ok(b.ok); if (!b.ok) return;
  assert.deepEqual(b.payload.payments.map((x) => [x.kind, x.name, x.amount]), [["cash", "CASH", 2180], ["wallet", "WAL", 4000], ["credit", "INV", 1000]]);
  assert.equal(b.payload.customer, "Asha");
});

test("mobile money tender is its own payment kind", () => {
  const b = buildFiscalPayload(sale({ tender: "mobile", amount_received: 7180, change_returned: 0 }), maps);
  assert.ok(b.ok); if (b.ok) assert.deepEqual(b.payload.payments.map((x) => [x.kind, x.name]), [["mobile", "EMONEY"]]);
});

test("a credit note prints the same amounts, positive, as a refund of the first sale", () => {
  const cn = sale({ id: "o-2", is_reversal: true, reversal_of: "o-1", total_amount: -7180, vat_amount: -180, amount_received: -10000, change_returned: -2820, items: [{ name: "Rice 1kg", price: 3000, qty: -2, tax_code: "E" }, { name: "Soda", price: 1180, qty: -1, tax_code: "A" }] });
  const b = buildFiscalPayload(cn, maps);
  assert.ok(b.ok); if (!b.ok) return;
  assert.equal(b.payload.kind, "refund"); assert.equal(b.payload.total, 7180); assert.deepEqual(b.payload.refund_of, { ref: "o-1", fiscal_no: null });
  assert.equal(b.payload.payments[0].tendered, undefined, "no cash tendered on a refund");
  assert.equal(payloadError(b.payload), null);
});

test("it refuses rather than print a wrong receipt", () => {
  assert.equal(buildFiscalPayload(sale({ total_amount: 9999 }), maps).ok, false, "items do not add up (a delivery fee, say)");
  assert.equal(buildFiscalPayload(sale({ vat_amount: 999 }), maps).ok, false, "VAT differs from the sale");
  assert.equal(buildFiscalPayload(sale({ items: [] }), maps).ok, false);
  assert.equal(buildFiscalPayload(sale({ wallet_paid: 9000 }), maps).ok, false, "payments more than total");
  assert.equal(buildFiscalPayload(sale({ items: [{ name: "", price: 10, qty: 1 }], total_amount: 10 }), maps).ok, false);
});

test("no VAT on the sale: lines carry no VAT and the total is just the items", () => {
  const b = buildFiscalPayload({ ...sale({ items: [{ name: "Pen", price: 500, qty: 2 }], total_amount: 1000, amount_received: 1000, change_returned: 0 }), vat_mode: undefined, vat_amount: undefined }, maps);
  assert.ok(b.ok); if (b.ok) { assert.equal(b.payload.vat_total, 0); assert.equal(b.payload.prices_include_vat, true); }
});

test("the server puts the machine's own names on the receipt, whatever the till sent", () => {
  const b = buildFiscalPayload(sale(), defaultConfig());
  assert.ok(b.ok); if (!b.ok) return;
  const forged = { ...b.payload, lines: b.payload.lines.map((l) => ({ ...l, tax_name: "ZZ" })), payments: b.payload.payments.map((x) => ({ ...x, name: "FREE" })) };
  const fixed = applyMaps(forged, maps);
  assert.deepEqual(fixed.lines.map((l) => l.tax_name), ["5", "1"]);
  assert.deepEqual(fixed.payments.map((x) => x.name), ["CASH"]);
  assert.equal(fixed.total, forged.total);
});

test("payloadError catches tampered receipts", () => {
  const b = buildFiscalPayload(sale(), maps);
  assert.ok(b.ok); if (!b.ok) return;
  assert.equal(payloadError({ ...b.payload, total: 1 }), "The lines do not add up to the total.");
  assert.equal(payloadError({ ...b.payload, payments: [{ kind: "cash", name: "CASH", amount: 5 }] }), "The payments do not add up to the total.");
  assert.equal(payloadError({ ...b.payload, protocol: 99 }), "Unknown receipt format.");
  assert.equal(payloadError({ ...b.payload, lines: [] }), "A receipt needs 1 to 200 lines.");
  assert.equal(payloadError(null), "No receipt data.");
  assert.equal(payloadError({ ...b.payload, payments: [{ kind: "bitcoin", name: "x", amount: 7180 }] }), "A payment is not valid.");
});

/* ---------- Bridge answers ---------- */

test("fiscal numbers", () => {
  assert.equal(cleanFiscalNo(" 0012 345 "), "0012345");
  assert.equal(cleanFiscalNo("TZ/2026-77"), "TZ/2026-77");
  assert.equal(cleanFiscalNo(""), null);
  assert.equal(cleanFiscalNo("<b>1</b>"), null);
  assert.equal(cleanFiscalNo("x".repeat(41)), null);
  assert.equal(cleanFiscalNo(12345), "12345");
});

test("a finished receipt must carry a fiscal number", () => {
  assert.deepEqual(parseBridgeResult({ job_id: "fj_abcdef", ok: true, fiscal_no: "0012345", fiscal_code: "ABC", verify_url: "https://verify.example/x", z_no: "12" }),
    { ok: true, job_id: "fj_abcdef", outcome: "done", fiscal_no: "0012345", fiscal_code: "ABC", verify_url: "https://verify.example/x", device_serial: null, z_no: "12" });
  assert.equal(parseBridgeResult({ job_id: "fj_abcdef", ok: true }).ok, false);
  assert.equal(parseBridgeResult({ job_id: "fj_abcdef", ok: true, fiscal_no: "<x>" }).ok, false);
  assert.equal(parseBridgeResult({ ok: true, fiscal_no: "1" }).ok, false, "no job id");
  const r = parseBridgeResult({ job_id: "fj_abcdef", ok: true, fiscal_no: "1", verify_url: "javascript:alert(1)" });
  assert.ok(r.ok && r.outcome === "done" && r.verify_url === null, "only https verify links are kept");
});

test("failures and unknowns", () => {
  assert.deepEqual(parseBridgeResult({ job_id: "fj_abcdef", ok: false, error: "Out of paper", retry: true }), { ok: true, job_id: "fj_abcdef", outcome: "failed", error: "Out of paper", retry: true });
  const u = parseBridgeResult({ job_id: "fj_abcdef", outcome: "unknown" });
  assert.ok(u.ok && u.outcome === "unknown");
  assert.equal(afterFailure(1, true), "queued");
  assert.equal(afterFailure(MAX_ATTEMPTS, true), "failed");
  assert.equal(afterFailure(1, false), "failed");
});

test("pairing keys are 20 symbols, shown in fours, accepted with or without dashes", () => {
  const key = newBridgeKey(Uint8Array.from({ length: 20 }, (_, i) => i * 7));
  assert.equal(key.length, 20);
  const shown = formatBridgeKey(key);
  assert.match(shown, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){4}$/);
  assert.equal(normalizeBridgeKey(shown.toLowerCase()), key);
  assert.equal(normalizeBridgeKey("short"), null);
});

test("a failed receipt waits longer before each new try", () => {
  assert.equal(retryDelayMs(1), 15_000);
  assert.equal(retryDelayMs(2), 30_000);
  assert.equal(retryDelayMs(4), 120_000);
  assert.ok(retryDelayMs(99) <= 5 * 60_000);
  assert.equal(retryDelayMs(0), 15_000);
  assert.equal(retryDelayMs(Number.NaN), 15_000);
});
