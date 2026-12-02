import { test } from "node:test";
import assert from "node:assert/strict";
import { buffetTotal, canCheckOut, checkOutBlock, folio, hasRooms, nightsFor, parseIdText, validateRegistration, activeMembership, type HotelStay } from "./hotel";

const H = 3_600_000, D = 24 * H;
const stay = (over: Partial<HotelStay> = {}): HotelStay => ({ id: "s", store_id: "x", room_id: "r", room_no: "101", guest_name: "John Doe", phone: "0712345678", id_type: "nida", id_number: "1990", guests: 1, nightly_rate: 50000, check_in_at: 0, expected_check_out_at: 2 * D, status: "checked_in", charges: [], payments: [], created_at: 0, updated_at: 0, ...over });

test("restaurants have tables only, hotels have rooms", () => { assert.equal(hasRooms("restaurant"), false); assert.equal(hasRooms("hotel"), true); });
test("buffet multiplies owner rate by headcount", () => assert.equal(buffetTotal(8000, 4), 32000));
test("nights bill at least one and follow planned departure", () => { assert.equal(nightsFor({ check_in_at: 0, expected_check_out_at: 2 * H }, 3 * H), 1); assert.equal(nightsFor({ check_in_at: 0, expected_check_out_at: 2 * D }, D), 2); });
test("folio adds room nights and charges minus payments", () => {
  const f = folio(stay({ charges: [{ id: "c", label: "Dinner", amount: 25000, at: 1 }], payments: [{ id: "p", amount: 100000, tender: "cash", at: 1 }] }), D);
  assert.deepEqual([f.room, f.extras, f.balance], [100000, 25000, 25000]);
});
test("only cashier, supervisor or owner can check out", () => { assert.equal(canCheckOut("waiter"), false); assert.equal(canCheckOut("kitchen"), false); assert.equal(canCheckOut("cashier"), true); });
test("unpaid folio blocks cashier check-out; supervisor can override", () => {
  assert.equal(checkOutBlock(stay(), "cashier", true, D), "Settle the balance before check-out");
  assert.equal(checkOutBlock(stay(), "supervisor", true, D), null);
  assert.equal(checkOutBlock(stay({ payments: [{ id: "p", amount: 100000, tender: "mobile", at: 1 }] }), "cashier", false, D), null);
});
test("registration requires name, phone, ID and room; email optional", () => {
  assert.equal(validateRegistration({ guest_name: "Jo", phone: "0712345678", id_number: "12345", room_id: "r", nights: 1 }), "Enter the guest's full name");
  assert.equal(validateRegistration({ guest_name: "John Doe", phone: "0712345678", id_number: "12345", room_id: "r", nights: 1 }), null);
});
test("active membership matched by phone in either format", () => {
  const m = { id: "m", store_id: "x", full_name: "A", phone: "+255712345678", package_id: "p", starts_at: 0, expires_at: 10 * D, paid_amount: 1, created_at: 0, updated_at: 0 };
  assert.equal(activeMembership([m], "0712345678", D)?.id, "m");
  assert.equal(activeMembership([m], "0712345678", 11 * D), null);
});
test("parses NIDA number and passport MRZ", () => {
  assert.equal(parseIdText("JINA: JOHN PETER DOE\n19900101-12345-00001-23").id_number, "19900101123450000123");
  assert.equal(parseIdText("P<TZADOE<<JOHN<PETER<<<<\nAB1234567").name, "John Peter Doe");
});
