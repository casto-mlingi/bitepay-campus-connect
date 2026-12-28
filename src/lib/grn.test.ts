import { test } from "node:test";
import assert from "node:assert/strict";
import { lineExact, lineValue, grnTotals, lineStockCosts, allocate, pieceCost, postBlock, postingRows, duplicateInvoice, returnRows, correctionBlock, reversalWanted, markupMargin, priceChange, normInvoice, grnVariance, type GoodsReceipt, type GrnLine } from "./grn";
import { retailStock, retailUnitCost } from "./retail-stock";

const line = (o: Partial<GrnLine> = {}): GrnLine => ({ id: "l1", item_id: "soda", name: "Soda 300ml", packs: 10, pack_size: 24, pack_price: 13200, discount: 1200, ...o });
const grn = (o: Partial<GoodsReceipt> = {}): GoodsReceipt => ({ id: "g1", store_id: "s1", status: "draft", supplier: "Bonite", vendor_id: "v1", invoice_no: "INV-0042", received_at: 1, vat_mode: "none", paid_from: "bank", lines: [line()], invoice_total: 130800, created_by: "u", created_by_name: "U", created_at: 1, updated_at: 1, ...o });
const ctx = { others: [], hasActiveShift: true, alreadyPosted: false };

test("pack math: piece cost is never rounded; line values are whole shillings", () => {
  const l = line();
  assert.equal(pieceCost(l), (10 * 13200 - 1200) / 240);
  assert.equal(pieceCost(line({ packs: 3, pack_size: 7, pack_price: 1000, discount: 0 })), 3000 / 21);
});

test("cents: a pack price like 783.33 keeps its cents in the piece cost, and the invoice total rounds once", () => {
  const l = line({ packs: 1, pack_size: 1, pack_price: 783.33, discount: 0 });
  assert.equal(lineExact(l), 783.33);
  assert.equal(pieceCost(l), 783.33, "one piece costs what was typed, not a rounded shilling");
  assert.equal(lineValue(l), 783);
  const two = [line({ id: "a", packs: 1, pack_price: 100.5, discount: 0 }), line({ id: "b", packs: 1, pack_price: 100.5, discount: 0 })];
  assert.equal(grnTotals(two, "none").linesTotal, 201, "two lines of 100.50 are 201 on the invoice, not 202");
  const r = lineStockCosts(two, grnTotals(two, "none"), true);
  assert.equal(r.reduce((a, b) => a + b), 201);
  assert.equal(pieceCost(line({ packs: 12, pack_size: 1, pack_price: 1250.5, discount: 0.5 })), (12 * 1250.5 - 0.5) / 12);
});

test("whole-shilling prices still give exactly the old numbers", () => {
  const l = line();
  assert.equal(lineExact(l), 10 * 13200 - 1200);
  assert.equal(lineValue(l), 130800);
});

test("VAT: exclusive adds on top, inclusive takes it out, none leaves it", () => {
  const lines = [line({ discount: 0, packs: 1, pack_price: 11800 })];
  assert.deepEqual(grnTotals(lines, "exclusive"), { linesTotal: 11800, net: 11800, vat: 2124, gross: 13924 });
  assert.deepEqual(grnTotals(lines, "inclusive"), { linesTotal: 11800, net: 10000, vat: 1800, gross: 11800 });
  assert.deepEqual(grnTotals(lines, "none"), { linesTotal: 11800, net: 11800, vat: 0, gross: 11800 });
});

test("stock costs split exactly: no shilling lost or invented", () => {
  assert.deepEqual(allocate(100, [1, 1, 1]), [34, 33, 33]);
  assert.equal(allocate(10001, [3, 7, 11]).reduce((a, b) => a + b), 10001);
  const lines = [line({ id: "a", pack_price: 1001, packs: 3, discount: 0 }), line({ id: "b", pack_price: 999, packs: 7, discount: 0 })];
  const t = grnTotals(lines, "inclusive");
  assert.equal(lineStockCosts(lines, t, true).reduce((a, b) => a + b), t.net, "VRN store: stock at net");
  assert.equal(lineStockCosts(lines, t, false).reduce((a, b) => a + b), t.gross, "no VRN: VAT is part of cost");
});

test("posting is blocked until supplier, invoice, items, total and duplicates are right", () => {
  assert.equal(postBlock(grn(), ctx), null);
  assert.match(postBlock(grn({ invoice_no: " " }), ctx)!, /invoice number/);
  assert.match(postBlock(grn({ invoice_total: undefined }), ctx)!, /invoice total/);
  assert.match(postBlock(grn({ lines: [line({ packs: 0 })] }), ctx)!, /received/);
  assert.match(postBlock(grn({ paid_from: "drawer" }), { ...ctx, hasActiveShift: false })!, /Open a shift/);
  assert.match(postBlock(grn(), { ...ctx, alreadyPosted: true })!, /already posted/);
});

test("invoice total must match unless a supervisor approves the difference with a reason", () => {
  const off = grn({ invoice_total: 131000 });
  assert.equal(grnVariance(off, grnTotals(off.lines, off.vat_mode)), 200);
  assert.match(postBlock(off, ctx)!, /supervisor/);
  assert.match(postBlock({ ...off, override_by: "sup" }, ctx)!, /supervisor/, "a reason is required too");
  assert.equal(postBlock({ ...off, override_by: "sup", override_reason: "Transport charge not itemised" }, ctx), null);
});

test("same supplier + same invoice number is blocked (spacing/case ignored); reversed ones free the number", () => {
  const posted = grn({ id: "g0", status: "posted", invoice_no: "inv 0042" });
  assert.equal(normInvoice("inv 0042"), "INV0042");
  assert.ok(duplicateInvoice(grn(), [posted]));
  assert.match(postBlock(grn(), { ...ctx, others: [posted] })!, /already received/);
  assert.equal(duplicateInvoice(grn(), [{ ...posted, status: "reversed" }]), null);
  assert.equal(duplicateInvoice(grn(), [{ ...posted, vendor_id: "v2" }]), null, "other supplier may reuse a number");
  assert.ok(duplicateInvoice(grn(), [], [{ store_id: "s1", supplier: "Bonite", vendor_id: "v1", invoice_no: "INV-0042" }]), "older purchase vouchers count too");
});

test("posting rows: fixed ids (offline double-post merges), stock rule sees the pieces", () => {
  const g = grn({ vat_mode: "inclusive", invoice_total: 130800 });
  const a = postingRows(g, true, () => true), b = postingRows(g, true, () => true);
  assert.deepEqual(a.map((r) => r.id), b.map((r) => r.id));
  assert.deepEqual(a.map((r) => r.id), ["grn:g1:l1", "grn:g1:vat"]);
  const rows = a.map((r) => ({ ...r, store_id: "s1" }));
  assert.equal(rows[0].qty, 240);
  assert.equal(rows[0].total_cost + rows[1].total_cost, 130800, "stock net + VAT = what is paid");
  assert.equal(retailStock({ id: "soda", opening_stock: 0 }, rows as never, []), 240);
  assert.equal(retailUnitCost({ id: "soda" }, rows as never), rows[0].total_cost / 240);
  assert.equal(postingRows(g, false, () => true).length, 1, "no VRN: no VAT row");
});

test("return to supplier: partial quantity, proportional cost and VAT, stock and sold-out checks", () => {
  const g = grn({ vat_mode: "exclusive", lines: [line({ discount: 0, packs: 10, pack_size: 24, pack_price: 12000 })], invoice_total: 141600 });
  const posted = postingRows(g, true, () => true);
  const net = posted.find((r) => !r.vat_line)!.total_cost, vat = posted.find((r) => r.vat_line)!.total_cost;
  const ret = returnRows("g1", "r1", posted, [{ item_id: "soda", pieces: 48 }], vat, net);
  assert.equal(ret.rows[0].qty, -48); assert.equal(ret.rows[0].total_cost, -24000); assert.equal(ret.value, 24000); assert.equal(ret.vat, 4320);
  assert.equal(ret.rows[0].credit_for, "grn:g1:l1");
  const after = [...posted, ...ret.rows];
  assert.equal(retailStock({ id: "soda" }, after as never, []), 192);
  const check = { stockOf: () => 200, owedOnGrn: 141600, onCredit: true };
  assert.equal(correctionBlock([{ item_id: "soda", pieces: 192 }], after, check, 96000), null);
  assert.match(correctionBlock([{ item_id: "soda", pieces: 193 }], after, check, 0)!, /more than what is left/);
  assert.match(correctionBlock([{ item_id: "soda", pieces: 100 }], after, { ...check, stockOf: () => 30 }, 0)!, /already sold/);
  assert.match(correctionBlock([{ item_id: "soda", pieces: 10 }], after, { ...check, owedOnGrn: 1000 }, 5000)!, /already paid/);
  assert.deepEqual(reversalWanted(after), [{ item_id: "soda", pieces: 192 }]);
  const rev = returnRows("g1", "rev", after, reversalWanted(after), vat - ret.vat, net - ret.value);
  assert.equal(retailStock({ id: "soda" }, [...after, ...rev.rows] as never, []), 0, "full reversal returns stock to zero");
  assert.equal([...posted, ...ret.rows, ...rev.rows].reduce((n, r) => n + r.total_cost, 0), 0, "and the money nets to zero");
});

test("markup, margin and supplier price change warnings", () => {
  const m = markupMargin(1000, 800);
  assert.equal(Math.round(m.markup!), 25); assert.equal(Math.round(m.margin!), 20);
  assert.equal(priceChange(110, 100).direction, "up");
  assert.equal(priceChange(90, 100).direction, "down");
  assert.equal(priceChange(100.2, 100).direction, "same");
  assert.equal(priceChange(100, null).direction, "new");
});

import { scopedSnapshotUpdate, mergePostedReceipt, flagDuplicateInvoices } from "./snapshot-safety";

const prevSnap = () => ({
  stores: [{ id: "s1", owner_user_id: "own" }],
  profiles: [{ id: "own", role: "staff", staff_role: "owner", store_id: "s1", memberships: [{ store_id: "s1", staff_role: "owner" }] }],
  goodsReceipts: [grn({ id: "gP", status: "posted", lines: [line()], gross_total: 130800, posted_at: 5, returns: [], price_requests: [{ id: "pr1", item_id: "soda", name: "Soda", price: 700, old_price: 600, requested_by: "k", requested_by_name: "K", at: 5, status: "pending" }] })],
});

test("server: a posted GRN cannot be edited by a device — and the upload still succeeds", () => {
  const prev = prevSnap();
  const tampered = { ...prev.goodsReceipts[0], lines: [line({ packs: 999 })], gross_total: 1, updated_at: 99 };
  const saved = scopedSnapshotUpdate(prev, { goodsReceipts: [tampered], orders: [{ id: "o1", store_id: "s1", items: [] }] }, "own", new Set(["s1"]), "staff");
  const g = (saved.goodsReceipts as GoodsReceipt[])[0];
  assert.equal(g.lines[0].packs, 10, "server kept its posted lines");
  assert.equal(g.gross_total, 130800);
  assert.equal((saved.orders as unknown[]).length, 1, "the sale in the same upload was saved");
});

test("server: reversal, appended returns and price decisions are accepted; returns are never dropped", () => {
  const existing = prevSnap().goodsReceipts[0] as unknown as Parameters<typeof mergePostedReceipt>[0];
  const merged = mergePostedReceipt(existing, { ...existing, status: "reversed", reversed_at: 9, reversed_by: "sup", reversal_reason: "Damaged", returns: [{ id: "rev" }], price_requests: [{ id: "pr1", status: "approved" }], updated_at: 9 });
  assert.equal(merged.status, "reversed"); assert.equal(merged.reversal_reason, "Damaged");
  assert.deepEqual((merged.returns as { id: string }[]).map((r) => r.id), ["rev"]);
  assert.equal((merged.price_requests as { status: string }[])[0].status, "approved");
  const stale = mergePostedReceipt(merged, { ...existing, status: "posted", returns: [], price_requests: [{ id: "pr1", status: "pending" }] });
  assert.equal(stale.status, "reversed", "an older device cannot un-reverse");
  assert.equal((stale.returns as unknown[]).length, 1, "nor drop a return");
  assert.equal((stale.price_requests as { status: string }[])[0].status, "approved", "nor undo a decision");
});

test("server: the same invoice posted on two offline devices is flagged, not rejected", () => {
  const a = { ...grn({ id: "a", status: "posted", posted_at: 1 }) }, b = { ...grn({ id: "b", status: "posted", posted_at: 2, invoice_no: "inv0042" }) };
  const out = flagDuplicateInvoices([a, b, grn({ id: "c", status: "posted", posted_at: 3, invoice_no: "OTHER" })], new Set(["s1"])) as GoodsReceipt[];
  assert.deepEqual(out.map((g) => !!g.duplicate_suspect), [false, true, false]);
  assert.equal(out[0], a, "unchanged rows keep identity");
  const afterReverse = flagDuplicateInvoices([a, { ...b, status: "reversed" }], new Set(["s1"])) as GoodsReceipt[];
  assert.equal(!!afterReverse[1].duplicate_suspect, false, "reversing the copy clears the flag");
});
