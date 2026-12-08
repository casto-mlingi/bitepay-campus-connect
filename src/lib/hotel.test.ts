import { test } from "node:test";
import assert from "node:assert/strict";
import { buffetTotal, canCheckOut, checkOutBlock, folio, hasRooms, nightsFor, parseIdText, validateRegistration, activeMembership, plannedCheckOut, checkInTime, bookingStatus, nightsCovered, allocateFolioPayment, buildingStats, DEFAULT_BUILDING, type HotelStay } from "./hotel";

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

test("an early-morning arrival is billed only the nights booked", () => {
  const checkIn = new Date(2026, 0, 10, 8, 0).getTime();
  const out = plannedCheckOut(checkIn, 1);
  assert.equal(new Date(out).getHours(), 11);
  assert.equal(nightsFor({ check_in_at: checkIn, expected_check_out_at: out }, out), 1);
});
test("staying past check-out adds a night after two hours, unless late check-out was allowed", () => {
  const s = { check_in_at: 0, expected_check_out_at: D };
  assert.equal(nightsFor(s, D + 2 * H), 1);
  assert.equal(nightsFor(s, D + 3 * H), 2);
  assert.equal(nightsFor({ ...s, late_checkout_until: D + 4 * H }, D + 3 * H), 1);
});
test("check-in time can be back-dated but never set in the future", () => {
  assert.equal(checkInTime(undefined, 50 * D), 50 * D);
  assert.equal(checkInTime(49 * D, 50 * D), 49 * D);
  assert.equal(checkInTime(51 * D, 50 * D), 50 * D);
  assert.equal(checkInTime(1 * D, 50 * D), 20 * D);
});
test("booking shows paid, part paid or not yet paid, and the nights the money covers", () => {
  assert.equal(bookingStatus(stay(), D), "unpaid");
  const part = stay({ payments: [{ id: "p", amount: 60000, tender: "cash", at: 1 }] });
  assert.equal(bookingStatus(part, D), "part");
  assert.equal(nightsCovered(part, D), 1);
  assert.equal(bookingStatus(stay({ payments: [{ id: "p", amount: 100000, tender: "cash", at: 1 }] }), D), "paid");
});
test("room-service bills are part of what the guest owes", () => {
  const f = folio(stay({ charges: [{ id: "c", label: "Room service", amount: 6400, at: 1, order_id: "o1" }] }), D);
  assert.equal(f.balance, 106400);
});
test("a room payment clears room-service bills first, the rest pays the room", () => {
  assert.deepEqual(allocateFolioPayment(10000, [{ id: "a", outstanding: 6400 }, { id: "b", outstanding: 5000 }]), { orders: [{ id: "a", amount: 6400 }, { id: "b", amount: 3600 }], room: 0 });
  assert.deepEqual(allocateFolioPayment(60000, [{ id: "a", outstanding: 6400 }]), { orders: [{ id: "a", amount: 6400 }], room: 53600 });
});
test("buildings are compared by guests, nights and money, unnamed rooms grouped together", () => {
  const room = (id: string, building: string | undefined, status: "available" | "occupied") => ({ id, store_id: "x", room_no: id, room_type: "Std", ...(building ? { building } : {}), nightly_rate: 50000, status, created_at: 0, updated_at: 0 });
  const rooms = [room("1", "Block A", "occupied"), room("2", "Block A", "available"), room("3", undefined, "available")];
  const stays = [
    stay({ id: "s1", room_id: "1", building: "Block A", guests: 2, payments: [{ id: "p", amount: 100000, tender: "cash", at: 1 }] }),
    stay({ id: "s2", room_id: "3", check_in_at: 0 }),
  ];
  const rows = buildingStats(rooms, stays, 0, D);
  assert.deepEqual(rows.map((r) => r.building), ["Block A", DEFAULT_BUILDING]);
  assert.deepEqual([rows[0]?.rooms, rows[0]?.occupancy, rows[0]?.stays, rows[0]?.guests, rows[0]?.nights, rows[0]?.collected], [2, 50, 1, 2, 2, 100000]);
  assert.equal(buildingStats(rooms, stays, D, 2 * D).reduce((n, r) => n + r.stays, 0), 0);
});
