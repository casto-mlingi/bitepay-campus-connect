import { test } from "node:test";
import assert from "node:assert/strict";
import { parseNidaCard, nidaRegions, applyRegion, formatNida, isNidaNumber, parseCardDate, nidaBirthDate } from "./nida-ocr";
import { frameIssue, frameQuality } from "./scan-quality";
import { duplicateBlock, guestMatch, guestRegisterStats, guestRows, maskId, guestRef } from "./guest-register";
import type { HotelStay } from "./hotel";

const CARD = `JAMHURI YA MUUNGANO WA TANZANIA
KITAMBULISHO CHA TAIFA
THE UNITED REPUBLIC OF TANZANIA
CITIZEN IDENTITY CARD
19940204-17107-00001-22
JINA CASTO ALOYCE
Given Name
JINA LA MWISHO MLINGI
Last Name
TAREHE YA KUZALIWA 04 FEB 1994
Date of Birth
JINSI M
Sex
SAINI:
Signature
MWISHO WA MATUMIZI : 13 FEB 2028
Expiry Date`;

test("reads every marked field of the NIDA card", () => {
  const r = parseNidaCard(CARD, [], "2026-12-10");
  assert.equal(r.found, true);
  assert.equal(r.fields.nida_number.value, "19940204-17107-00001-22");
  assert.equal(r.fields.given_names.value, "CASTO ALOYCE");
  assert.equal(r.fields.last_name.value, "MLINGI");
  assert.equal(r.fields.dob.value, "1994-02-04");
  assert.equal(r.fields.sex.value, "M");
  assert.equal(r.fields.expiry.value, "2028-02-13");
  assert.equal(r.expired, false);
  for (const f of Object.values(r.fields)) assert.equal(f.state, "ok");
});
test("an expired card is reported as expired", () => assert.equal(parseNidaCard(CARD, [], "2028-02-14").expired, true));
test("F maps to female and the surname stays separate from given names", () => {
  const r = parseNidaCard(CARD.replace("JINSI M", "JINSI F"));
  assert.equal(r.fields.sex.value, "F");
  assert.ok(!r.fields.given_names.value.includes("MLINGI"));
});
test("unreadable fields stay empty instead of being invented", () => {
  const r = parseNidaCard("KITAMBULISHO CHA TAIFA\nJINA CASTO ALOYCE\nJINA LA MWISHO\nJINSI");
  assert.equal(r.fields.last_name.value, ""); assert.equal(r.fields.last_name.state, "missing");
  assert.equal(r.fields.sex.state, "missing"); assert.equal(r.fields.nida_number.state, "missing");
  assert.equal(r.fields.expiry.state, "missing"); assert.equal(r.expired, null);
});
test("other numbers on the card are never taken as the NIDA number", () => {
  assert.equal(parseNidaCard("CARD NO 12345678901234567890\nPHONE 0712345678").fields.nida_number.value, "");
  assert.equal(parseNidaCard("19941304-17107-00001-22").fields.nida_number.value, "");
});
test("a birth date that disagrees with the NIDA number is flagged for checking", () => {
  const r = parseNidaCard(CARD.replace("04 FEB 1994", "05 FEB 1994"));
  assert.equal(r.fields.dob.state, "check"); assert.equal(r.fields.nida_number.state, "check");
});
test("misread digits and low-confidence words are flagged, not trusted", () => {
  const r = parseNidaCard(CARD.replace("19940204-17107", "1994O204-17107"));
  assert.equal(r.fields.nida_number.value, "19940204-17107-00001-22"); assert.equal(r.fields.nida_number.state, "check");
  assert.equal(parseNidaCard(CARD, [{ text: "MLINGI", confidence: 41 }]).fields.last_name.state, "check");
});
test("NIDA numbers keep their hyphens and must open with a real past date", () => {
  assert.equal(formatNida("19940204171070000122"), "19940204-17107-00001-22");
  assert.equal(nidaBirthDate("19940204-17107-00001-22"), "1994-02-04");
  assert.equal(isNidaNumber("19940204-17107-00001-22", "2026-01-01"), true);
  assert.equal(isNidaNumber("20300204-17107-00001-22", "2026-01-01"), false);
  assert.equal(isNidaNumber("1994020417107", "2026-01-01"), false);
  assert.equal(parseCardDate("13 FEB 2028"), "2028-02-13"); assert.equal(parseCardDate("31 FEB 2028"), null);
});

// What the reader really returned for a sample card photographed with marks over it.
const NOISY = `£79. Blah JAMHURI YA MUUNGANO WA TANZANIA = :
aE) KITAMBULISHO CHA TAIFA oo” =
EW CITIZEN IDENTITY CARD
119940204-17107-00001-22 A,
JINA- |CASTO ALOYCE |< — ea Ta
Given Name : LY Sy F BN
JINALAMWISHO  MLINGI IA EE
Last Name Sh HEE = So @
TAREHE YA KUZALIWA | [04 FEB 1908 ]¢————— =e oF
Date of Birth 04 FEB 1994 5% jb =|
JINSI EE TN
Sex ail EE wm
MWISHOWAMATUMIZ : 33 FEB 2028 ©
\\ Expiry Date = CPE Rey`;
test("a messy read still gives the right fields and leaves doubtful ones for staff", () => {
  const r = parseNidaCard(NOISY, [], "2026-12-10");
  assert.equal(r.fields.nida_number.value, "19940204-17107-00001-22"); assert.equal(r.fields.nida_number.state, "check");
  assert.equal(r.fields.given_names.value, "CASTO ALOYCE");
  assert.equal(r.fields.last_name.value, "MLINGI"); assert.equal(r.fields.last_name.state, "check");
  assert.equal(r.fields.dob.value, "1994-02-04");
  assert.equal(r.fields.sex.value, ""); assert.equal(r.fields.expiry.value, ""); assert.equal(r.expired, null);
});
test("unread lines are read again beside their label and always marked for checking", () => {
  const first = parseNidaCard(NOISY, [], "2026-12-10");
  const words = [{ text: "JINSI", confidence: 90, bbox: { x0: 40, y0: 480, x1: 110, y1: 505 } }, { text: "MATUMIZI", confidence: 80, bbox: { x0: 230, y0: 650, x1: 380, y1: 675 } }];
  const regions = nidaRegions(first, words, 1200, 734);
  assert.deepEqual(regions.map((x) => x.key), ["sex", "expiry"]);
  assert.ok((regions[0]?.rect.left ?? 0) > 110);
  let r = applyRegion(first, "sex", "M\n", "2026-12-10");
  r = applyRegion(r, "expiry", "13 FEB 2028", "2026-12-10");
  assert.equal(r.fields.sex.value, "M"); assert.equal(r.fields.sex.state, "check");
  assert.equal(r.fields.expiry.value, "2028-02-13"); assert.equal(r.fields.expiry.state, "check"); assert.equal(r.expired, false);
  assert.equal(applyRegion(first, "sex", "M F K", "2026-12-10").fields.sex.value, "");
});

test("dark, glaring and blurred pictures are refused before reading", () => {
  const frame = (fn: (x: number, y: number) => number) => { const w = 40, h = 30, a: number[] = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = fn(x, y); a.push(v, v, v, 255); } return frameIssue(frameQuality(a, w, h)); };
  assert.equal(frame(() => 20), "dark");
  assert.equal(frame(() => 255), "glare");
  assert.equal(frame(() => 128), "blurry");
  assert.equal(frame((x, y) => ((x + y) % 2 ? 60 : 200)), null);
});

const D = 86_400_000, NOW = new Date(2026, 11, 10, 12).getTime();
const stay = (o: Partial<HotelStay>): HotelStay => ({ id: "s", store_id: "x", room_id: "r", room_no: "101", guest_name: "Casto Aloyce Mlingi", phone: "0712345678", id_type: "nida", id_number: "19940204-17107-00001-22", guests: 1, nightly_rate: 50000, check_in_at: NOW, expected_check_out_at: NOW + D, status: "checked_out", charges: [], payments: [], created_at: NOW, updated_at: NOW, ...o });

test("a guest is recognised by ID number however it was typed", () => {
  const old = stay({ id: "a", check_in_at: NOW - 40 * D });
  assert.equal(guestMatch([old], "19940204171070000122").visits.length, 1);
  assert.equal(guestMatch([old], "1994").visits.length, 0);
});
test("a guest already in a room is not registered twice unless staff confirm", () => {
  const inHouse = stay({ id: "b", status: "checked_in", room_no: "204" });
  assert.equal(duplicateBlock([inHouse], "19940204-17107-00001-22"), "This guest is already checked in to Room 204");
  assert.equal(duplicateBlock([inHouse], "19940204-17107-00001-22", true), null);
  assert.equal(duplicateBlock([stay({ id: "c" })], "19940204-17107-00001-22"), null);
});
test("full ID numbers never appear in lists", () => { assert.equal(maskId("19940204-17107-00001-22"), "••••••••0122"); assert.ok(!maskId("AB1234567").includes("AB123")); });
test("register counts guests, today's arrivals, guests in house and returning guests", () => {
  const list = [stay({ id: "a", check_in_at: NOW - 40 * D }), stay({ id: "b", status: "checked_in" }), stay({ id: "c", id_number: "AB1234567", id_type: "passport", guest_name: "Jane Roe", check_in_at: NOW - 3 * D })];
  assert.deepEqual(guestRegisterStats(list, NOW), { guests: 2, today: 1, inHouse: 1, returning: 1, week: 2, month: 2 });
  assert.deepEqual(guestRows(list, { period: "today" }, NOW).map((r) => [r.stay.id, r.visit]), [["b", 2]]);
  assert.deepEqual(guestRows(list, { q: "jane", period: "all" }, NOW).map((r) => r.stay.id), ["c"]);
  assert.deepEqual(guestRows(list, { q: "0122", period: "all" }, NOW).map((r) => r.stay.id), ["b", "a"]);
  assert.match(guestRef("3f2a9c1e-0000", NOW), /^G261210-3F2A9$/);
});
