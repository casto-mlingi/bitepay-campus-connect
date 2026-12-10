import { test } from "node:test";
import assert from "node:assert/strict";
import { parseVoterQr, parsePassport, parseDrivingLicence, guestFromDoc, mrzCheckDigit, valueBox } from "./id-docs";

const TODAY = "2026-12-10";
const val = (s: { fields: Record<string, { value: string }> }, k: string) => s.fields[k]?.value;
const state = (s: { fields: Record<string, { state: string }> }, k: string) => s.fields[k]?.state;
const values = (s: { fields: Record<string, { value: string }> }) => Object.fromEntries(Object.entries(s.fields).map(([k, f]) => [k, f.value]));

test("voter card QR code maps its nine values in order", () => {
  const r = parseVoterQr("CASTO;ALOYCE;MLINGI;ME;04/02/1994;KIGOMA;MANISPAA YA KIGOMA UJIJI;BANGWE;T-1308-3986-122-3", TODAY);
  assert.equal(r.found, true);
  assert.deepEqual(values(r), { first_name: "CASTO", second_name: "ALOYCE", last_name: "MLINGI", sex: "ME", dob: "1994-02-04", region: "KIGOMA", district: "MANISPAA YA KIGOMA UJIJI", ward: "BANGWE", number: "T-1308-3986-122-3" });
  const g = guestFromDoc("voter", values(r));
  assert.equal(g.id_type, "voter"); assert.equal(g.id_number, "T-1308-3986-122-3"); assert.equal(g.name, "Casto Aloyce Mlingi");
  assert.equal(g.given_names, "CASTO ALOYCE"); assert.equal(g.last_name, "MLINGI"); assert.equal(g.sex, "M"); assert.equal(g.dob, "1994-02-04");
  assert.equal(g.residence, "BANGWE, MANISPAA YA KIGOMA UJIJI, KIGOMA"); assert.equal(g.id_details?.["sex_on_id"], "ME"); assert.equal(g.id_expiry, undefined);
});

test("voter Format A fills all nine guest fields with a slash-separated birth date", () => {
  const r = parseVoterQr("BAHATI;JOHN;FEDHA;KE;01/01/1998;KIGOMA;MANISPAA YA KIGOMA UJIJI;BANGWE;T-1308-3986-121-0", TODAY);
  assert.deepEqual(values(r), { first_name: "BAHATI", second_name: "JOHN", last_name: "FEDHA", sex: "KE", dob: "1998-01-01", region: "KIGOMA", district: "MANISPAA YA KIGOMA UJIJI", ward: "BANGWE", number: "T-1308-3986-121-0" });
  assert.equal(r.reviewMessage, undefined);
  assert.equal(guestFromDoc("voter", values(r)).id_number, "T-1308-3986-121-0");
});

test("voter Format B separates QR timestamp from all nine guest fields", () => {
  const r = parseVoterQr("CASTO;ALOYCE;MLINGI;ME;04-02-1994;ARUSHA;WILAYA YA ARUSHA;OLMOTONYI;20-Jul-19 13:14:11;T-6093-1194-842-8", TODAY);
  assert.deepEqual(values(r), { first_name: "CASTO", second_name: "ALOYCE", last_name: "MLINGI", sex: "ME", dob: "1994-02-04", region: "ARUSHA", district: "WILAYA YA ARUSHA", ward: "OLMOTONYI", number: "T-6093-1194-842-8" });
  assert.equal(r.reviewMessage, undefined);
  assert.deepEqual(r.metadata, { qrTimestamp: "20-Jul-19 13:14:11" });
  const g = guestFromDoc("voter", values(r));
  assert.equal(g.id_number, "T-6093-1194-842-8"); assert.equal(g.dob, "1994-02-04");
  assert.equal(g.id_issue, undefined); assert.equal(g.id_details?.["qrTimestamp"], undefined);
});

test("voter number detection is independent of timestamp order", () => {
  const r = parseVoterQr("CASTO;ALOYCE;MLINGI;ME;04-02-1994;ARUSHA;WILAYA YA ARUSHA;OLMOTONYI;T-6093-1194-842-8;20-Jul-19 13:14:11", TODAY);
  assert.equal(val(r, "number"), "T-6093-1194-842-8"); assert.equal(r.reviewMessage, undefined);
});

test("missing or malformed voter numbers never become timestamps or guesses", () => {
  for (const extra of ["20-Jul-19 13:14:11", "T-6093-1194-842", "T609311948428", "T-6093-1194-842-8;T-1308-3986-121-0", "unexpected;T-6093-1194-842-8"]) {
    const r = parseVoterQr(`CASTO;ALOYCE;MLINGI;ME;04-02-1994;ARUSHA;WILAYA YA ARUSHA;OLMOTONYI;${extra}`, TODAY);
    assert.equal(typeof r.reviewMessage, "string");
    if (extra !== "unexpected;T-6093-1194-842-8") assert.equal(val(r, "number"), "");
    assert.equal(val(r, "first_name"), "CASTO");
  }
});

test("invalid, future and timestamp birth dates require review", () => {
  for (const dob of ["31/02/1990", "31-02-1990", "01-01-2099", "20-Jul-19 13:14:11"]) {
    const r = parseVoterQr(`ASHA;JANE;JUMA;KE;${dob};DODOMA;DODOMA;WARD;T-1000-2000-300-4`, TODAY);
    assert.equal(typeof r.reviewMessage, "string"); assert.notEqual(state(r, "dob"), "ok");
    assert.equal(val(r, "number"), "T-1000-2000-300-4");
  }
});

test("a QR code that is not a voter card is refused, and empty values stay empty", () => {
  assert.equal(parseVoterQr("https://example.com/pay?x=1", TODAY).found, false);
  assert.equal(parseVoterQr("BITEPAY:customer:123", TODAY).found, false);
  const r = parseVoterQr("ASHA;;JUMA;KE;31/02/1990;DODOMA;;;T-1000-2000-300-4", TODAY);
  assert.equal(r.found, true); assert.equal(state(r, "second_name"), "missing"); assert.equal(state(r, "dob"), "missing");
  assert.equal(typeof r.reviewMessage, "string");
  assert.equal(guestFromDoc("voter", values(r)).sex, "F");
});

test("passport check digits follow the 7-3-1 rule", () => {
  assert.equal(mrzCheckDigit("M00000001"), 5); assert.equal(mrzCheckDigit("800101"), 4); assert.equal(mrzCheckDigit("190329"), 0);
});

const PASSPORT = `Passport / Passeport REPUBLIC OF SOUTH AFRICA
Type / Type Country Code / Code du pays Passport No. / No. de passeport
P ZAF M00000001
Surname / Nom
SPECIMEN
Given Names / Prénoms
JANE
Nationality / Nationalité
SOUTH AFRICAN / SUD-AFRICAINE
Date of Birth / Date de Naissance
01 JAN 1980
Sex / Sexe
F
Date of Issue / Date de Délivrance
30 MAR 2009
Authority / Autorité
DEPT OF HOME AFFAIRS
Date of Expiry / Date d'Expiration
29 MAR 2019
P<ZAFSPECIMEN<<JANE<<<<<<<<<<<<<<<<<<<<<<<<<
M00000001<5ZAF8001014F19032908001014999082<30`.replace("M00000001<5", "M000000015");

test("passport is read from the machine-readable lines and the printed labels", () => {
  const r = parsePassport(PASSPORT, [], TODAY);
  assert.equal(r.found, true);
  assert.deepEqual(values(r), { number: "M00000001", type: "P", country: "ZAF", surname: "SPECIMEN", given_names: "JANE", nationality: "SOUTH AFRICAN", dob: "1980-01-01", sex: "F", identity_no: "8001014999082", issue: "2009-03-30", expiry: "2019-03-29", authority: "DEPT OF HOME AFFAIRS" });
  for (const k of ["number", "surname", "given_names", "dob", "sex", "expiry"]) assert.equal(state(r, k), "ok", k);
  const g = guestFromDoc("passport", values(r));
  assert.equal(g.id_type, "passport"); assert.equal(g.name, "Jane Specimen"); assert.equal(g.id_country, "ZAF"); assert.equal(g.nationality, "SOUTH AFRICAN");
  assert.equal(g.id_issue, "2009-03-30"); assert.equal(g.id_expiry, "2019-03-29"); assert.equal(g.id_details?.["authority"], "DEPT OF HOME AFFAIRS");
});

test("unclear passport characters are flagged, never guessed", () => {
  // The reader took filler marks for letters and a zero for the letter O, as on the sample picture.
  const noisy = `Passport / Passeport REPUBLIC OF SOUTH AFRICA\nM00000001\nSPECIMEN\nE> JANE\n| PMZAFSPECIMEN<<KJANE<<KLLLLLLLLLLLLLLLLLKLLKKLKLKL\n\\ M0O00000015ZAF8001014F190329080010149999082<30 @ signature`;
  const r = parsePassport(noisy, [], TODAY);
  assert.equal(r.found, true);
  assert.equal(val(r, "number"), "M00000001"); assert.equal(val(r, "surname"), "SPECIMEN");
  assert.equal(val(r, "given_names"), "JANE"); assert.equal(state(r, "given_names"), "check");
  assert.equal(val(r, "dob"), "1980-01-01"); assert.equal(val(r, "expiry"), "2019-03-29"); assert.equal(val(r, "sex"), "F");
  assert.equal(state(r, "issue"), "missing"); assert.equal(state(r, "authority"), "missing");
  const split = parsePassport("JANE\nPMZAFSPECIMEN<K<KJANE<KLL<<LLLLLLLLLLLLLLLLLLL\nM000000015ZAF8001014F19032908001014999082<30", [], TODAY);
  assert.equal(val(split, "surname"), "SPECIMEN"); assert.equal(val(split, "given_names"), "JANE"); assert.equal(state(split, "given_names"), "check");
  assert.equal(parsePassport("Thank you for staying with us\nRoom 204", [], TODAY).found, false);
});

const LICENCE = `DRIVING LICENCE
THE UNITED REPUBLIC OF TANZANIA
1. Family name
MLINGI
2. Given names
CASTO ALOYCE
3. Date of birth
07/02/1994
4a. Date of issue 4b. Date of expiry
28/10/2019 27/10/2024
4c. Issuing authority
TANZANIA REVENUE AUTHORITY
8. Permanent place of residence
Arusha
9. Categories of Vehicles
D
5 Licence number
4005537367
7 Signature`;

test("driving licence fields are read from under their labels", () => {
  const r = parseDrivingLicence(LICENCE, [], TODAY);
  assert.equal(r.found, true);
  assert.deepEqual(values(r), { surname: "MLINGI", given_names: "CASTO ALOYCE", dob: "1994-02-07", issue: "2019-10-28", expiry: "2024-10-27", authority: "TANZANIA REVENUE AUTHORITY", residence: "Arusha", categories: "D", number: "4005537367" });
  assert.equal(state(r, "categories"), "check");
  const g = guestFromDoc("driving", values(r), LICENCE);
  assert.equal(g.id_type, "driving"); assert.equal(g.id_number, "4005537367"); assert.equal(g.name, "Casto Aloyce Mlingi"); assert.equal(g.residence, "Arusha");
  assert.equal(g.id_issue, "2019-10-28"); assert.equal(g.id_expiry, "2024-10-27"); assert.equal(g.id_country, "TZA"); assert.equal(g.id_details?.["vehicle_categories"], "D"); assert.equal(g.sex, undefined);
});

test("a licence with unread lines leaves them empty and flags a lone date", () => {
  const r = parseDrivingLicence("DRIVING LICENCE\n1. (Famiyname\n3 MLINGI =\n4a. {Date of issue 4b.cuate of expil\n3 | 28/10/2019 |\n8. Permanent place of residence\nBR =r remy\n9 [Categories of Vehicles,", [], TODAY);
  assert.equal(r.found, true); assert.equal(val(r, "surname"), "MLINGI");
  assert.equal(val(r, "issue"), "2019-10-28"); assert.equal(state(r, "issue"), "check"); assert.equal(state(r, "expiry"), "missing");
  assert.equal(state(r, "residence"), "missing"); assert.equal(state(r, "number"), "missing"); assert.equal(state(r, "given_names"), "missing");
  assert.equal(parseDrivingLicence("Receipt 4005537367 total 5000", [], TODAY).found, false);
});

test("a value is marked on the picture where its own words sit, not on its label", () => {
  const w = (text: string, x0: number) => ({ text, confidence: 90, bbox: { x0, y0: 10, x1: x0 + 40, y1: 30 } });
  const words = [w("Given", 0), w("names", 50), w("CASTO", 100), w("ALOYCE", 150)];
  assert.deepEqual(valueBox("CASTO ALOYCE", words), { x0: 100, y0: 10, x1: 190, y1: 30 });
  assert.equal(valueBox("MLINGI", words), null);
});
