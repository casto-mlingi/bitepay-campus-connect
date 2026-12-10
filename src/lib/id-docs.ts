/**
 * Reading rules for the guest documents other than the NIDA card: international passport, Tanzanian voter card (QR code)
 * and Tanzanian driving licence. Pure text rules, so they are testable without a camera.
 * Nothing is guessed: a field that cannot be read stays empty, and a reading never proves a document is genuine.
 */
import { parseCardDate, type FieldState, type OcrWord } from "./nida-ocr";
import type { IdType } from "./hotel";

export type DocType = "passport" | "voter" | "driving";
export type DocField = { value: string; state: FieldState; note?: string; /** Text as printed, used to mark the value on the picture. */ raw?: string; /** Reader confidence, 0 to 100. */ confidence?: number };
export type DocScan = { found: boolean; fields: Record<string, DocField>; reviewMessage?: string; metadata?: { qrTimestamp: string } };
export type DocFieldDef = { key: string; label: string; kind: "text" | "date" | "sex"; color: string };
/** What a scanned document hands to guest registration. Only fields the document carries are set. */
export type GuestScan = {
  id_type?: IdType; id_number?: string; name?: string; given_names?: string; last_name?: string; dob?: string; sex?: "M" | "F"; id_expiry?: string;
  id_issue?: string; nationality?: string; id_country?: string; residence?: string; id_details?: Record<string, string>;
};

export const isDocType = (t: string): t is DocType => t === "passport" || t === "voter" || t === "driving";
/** The four documents with a scanner of their own, in the order staff see them. */
export const SCAN_DOCS: { v: IdType; l: string }[] = [{ v: "nida", l: "Tanzania NIDA Card" }, { v: "passport", l: "International Passport" }, { v: "voter", l: "Tanzania Voter ID" }, { v: "driving", l: "Tanzania Driving Licence" }];

/** Fields shown for checking, in the order and colours of the hotel's document guides. */
export const DOC_FIELDS: Record<DocType, DocFieldDef[]> = {
  passport: [
    { key: "number", label: "Passport number", kind: "text", color: "#ef4444" }, { key: "type", label: "Passport type", kind: "text", color: "#22c55e" },
    { key: "country", label: "Country code", kind: "text", color: "#06b6d4" }, { key: "surname", label: "Surname", kind: "text", color: "#ec4899" },
    { key: "given_names", label: "Given names", kind: "text", color: "#7c3aed" }, { key: "nationality", label: "Nationality", kind: "text", color: "#0ea5e9" },
    { key: "dob", label: "Date of birth", kind: "date", color: "#eab308" }, { key: "sex", label: "Sex", kind: "sex", color: "#84cc16" },
    { key: "identity_no", label: "Identity number", kind: "text", color: "#14b8a6" }, { key: "issue", label: "Date of issue", kind: "date", color: "#f97316" },
    { key: "expiry", label: "Date of expiry", kind: "date", color: "#db2777" }, { key: "authority", label: "Issuing authority", kind: "text", color: "#2563eb" },
  ],
  voter: [
    { key: "first_name", label: "First name", kind: "text", color: "#ef4444" }, { key: "second_name", label: "Second name", kind: "text", color: "#2563eb" },
    { key: "last_name", label: "Last name", kind: "text", color: "#eab308" }, { key: "sex", label: "Sex (as on the card)", kind: "text", color: "#ec4899" },
    { key: "dob", label: "Date of birth", kind: "date", color: "#111827" }, { key: "region", label: "Home region", kind: "text", color: "#22c55e" },
    { key: "district", label: "District / council", kind: "text", color: "#14b8a6" }, { key: "ward", label: "Ward", kind: "text", color: "#7c3aed" },
    { key: "number", label: "Voter ID number", kind: "text", color: "#f97316" },
  ],
  driving: [
    { key: "surname", label: "Family name", kind: "text", color: "#ef4444" }, { key: "given_names", label: "Given names", kind: "text", color: "#2563eb" },
    { key: "dob", label: "Date of birth", kind: "date", color: "#eab308" }, { key: "issue", label: "Date of issue", kind: "date", color: "#111827" },
    { key: "expiry", label: "Date of expiry", kind: "date", color: "#111827" }, { key: "authority", label: "Issuing authority", kind: "text", color: "#7c3aed" },
    { key: "residence", label: "Permanent place of residence", kind: "text", color: "#22c55e" }, { key: "categories", label: "Categories of vehicles", kind: "text", color: "#14b8a6" },
    { key: "number", label: "Licence number", kind: "text", color: "#f97316" },
  ],
};
/** Names for the document-specific details kept with a registration. */
export const DETAIL_LABELS: Record<string, string> = {
  passport_type: "Passport type", identity_no: "Identity number", authority: "Issuing authority", sex_on_id: "Sex on the card",
  region: "Home region", district: "District / council", ward: "Ward", vehicle_categories: "Categories of vehicles",
};

const LOW_CONFIDENCE = 70;
const squash = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
const todayIso = () => new Date().toISOString().slice(0, 10);
const missing = (): DocField => ({ value: "", state: "missing" });
const blank = (type: DocType): Record<string, DocField> => Object.fromEntries(DOC_FIELDS[type].map((f) => [f.key, missing()]));

function confidenceOf(raw: string, words: OcrWord[]): number | undefined {
  const toks = raw.split(/\s+/).map(squash).filter(Boolean);
  const hits = words.filter((w) => { const t = squash(w.text); return t !== "" && toks.includes(t); });
  return hits.length ? Math.round(Math.min(...hits.map((w) => w.confidence))) : undefined;
}
/** A value that was read. `unsure` marks it for checking; otherwise a weak reading does. */
function read(value: string, raw: string | undefined, words: OcrWord[], unsure = false, note?: string): DocField {
  const c = raw ? confidenceOf(raw, words) : undefined;
  return { value, state: unsure || (c != null && c < LOW_CONFIDENCE) ? "check" : "ok", ...(raw ? { raw } : {}), ...(c != null ? { confidence: c } : {}), ...(note ? { note } : {}) };
}
/** Free text that the reader was very unsure of is left out rather than shown as a guess. */
const unreadable = (f: DocField) => f.confidence != null && f.confidence < 50;
function datesIn(text: string): { iso: string; raw: string }[] {
  const out: { iso: string; raw: string }[] = [];
  for (const m of text.toUpperCase().matchAll(/\d{1,2}[\s./-]+(?:[A-Z]{3,9}|\d{1,2})[\s./-]+\d{4}|\d{4}-\d{2}-\d{2}/g)) { const iso = parseCardDate(m[0]); if (iso) out.push({ iso, raw: m[0] }); }
  return out;
}
/** First run of printed words on a line: capitals only, or (for place names) words that start with a capital. */
function wordRun(text: string, stop: Set<string>, max: number, shape = /^[A-Z][A-Z'’-]{2,}$/): string {
  const run: string[] = [];
  for (const t of text.split(/\s+/)) {
    const w = t.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, "");
    if (shape.test(w) && !stop.has(w.toUpperCase())) { run.push(w); if (run.length === max) break; }
    else if (run.length) break;
  }
  return run.join(" ");
}
/** An authority name may hold short words such as OF. */
const AUTHORITY_WORD = /^[A-Z][A-Z'’-]+$/;
const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (c) => c.toUpperCase()).replace(/\s+/g, " ").trim();

/* ---------- Tanzanian voter card: eight personal values, a voter number and optional QR metadata ---------- */

const VOTER_KEYS = ["first_name", "second_name", "last_name", "sex", "dob", "region", "district", "ward"] as const;
export const isVoterNumber = (s: string) => /^T-\d{4}-\d{4}-\d{3}-\d$/.test(s.trim());
const QR_TIMESTAMP = /^\d{2}-(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-\d{2} \d{2}:\d{2}:\d{2}$/i;
const VOTER_REVIEW = "Please review the voter card details. The QR format is incomplete or unrecognized; check all nine fields against the card.";

/** The first eight values are personal fields; find the unique voter number, never infer it from its position. */
export function parseVoterQr(text: string, today = todayIso()): DocScan {
  const parts = text.trim().split(";").map((p) => p.trim());
  const fields = blank("voter");
  const numbers = parts.filter(isVoterNumber);
  const dob = parts[4] ?? "";
  const born = /^\d{2}([/-])\d{2}\1\d{4}$/.test(dob) ? parseCardDate(dob) : null;
  if (parts.length < 9 || !(numbers.length || born)) return { found: false, fields, reviewMessage: VOTER_REVIEW };
  VOTER_KEYS.forEach((k, i) => {
    const v = parts[i] ?? "";
    if (v && !isVoterNumber(v) && !QR_TIMESTAMP.test(v)) fields[k] = { value: v, state: "ok" };
  });
  fields["dob"] = born ? { value: born, state: born <= today ? "ok" : "check" } : missing();
  const number = numbers.length === 1 ? numbers[0] : undefined;
  if (number) fields["number"] = { value: number, state: "ok" };
  const extra = parts.slice(8);
  const timestamps = extra.filter((p) => QR_TIMESTAMP.test(p));
  const qrTimestamp = timestamps.length === 1 ? timestamps[0] : undefined;
  const recognized = (parts.length === 9 || parts.length === 10)
    && extra.every((p) => isVoterNumber(p) || QR_TIMESTAMP.test(p))
    && timestamps.length <= 1;
  const complete = recognized && number != null && DOC_FIELDS.voter.every((f) => fields[f.key]?.state === "ok");
  return { found: true, fields, ...(!complete ? { reviewMessage: VOTER_REVIEW } : {}), ...(qrTimestamp ? { metadata: { qrTimestamp } } : {}) };
}

/* ---------- International passport: machine-readable lines first, printed labels for the rest ---------- */

const digitFix = (s: string) => s.replace(/O/g, "0").replace(/[IL]/g, "1").replace(/S/g, "5").replace(/B/g, "8");
/** Check digit of a machine-readable field (weights 7, 3, 1). */
export function mrzCheckDigit(s: string): number {
  let sum = 0;
  [...s].forEach((ch, i) => { const v = /\d/.test(ch) ? Number(ch) : /[A-Z]/.test(ch) ? ch.charCodeAt(0) - 55 : 0; sum += v * ([7, 3, 1][i % 3] ?? 1); });
  return sum % 10;
}
function mrzDate(six: string, birth: boolean, today: string): string | null {
  const yy = Number(six.slice(0, 2)), now = Number(today.slice(0, 4));
  let year = 2000 + yy;
  if (birth ? year > now : year > now + 20) year -= 100;
  return parseCardDate(`${year}-${six.slice(2, 4)}-${six.slice(4, 6)}`);
}
const MRZ2 = /([A-Z0-9<]{6,12})([A-Z]{3})([0-9OISB]{6})([0-9OISB])([MFX<])([0-9OISB]{6})([0-9OISB])([A-Z0-9<]*)/;
const MRZ1 = /P([A-Z<])([A-Z]{3})([A-Z<]{4,})/;
const compact = (line: string) => line.replace(/\s+/g, "").replace(/[«‹{[(]/g, "<");
const PASSPORT_STOP = new Set(["PASSPORT", "PASSEPORT", "REPUBLIC", "REPUBLIQUE", "RÉPUBLIQUE", "UNITED", "THE", "TYPE", "CODE", "SURNAME", "NOM", "GIVEN", "NAMES", "NATIONALITY", "DATE", "BIRTH", "SEX", "SEXE", "AUTHORITY", "JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]);
const P_LABEL = {
  nationality: /NATIONALIT[YÉE]/i, issue: /DATE\s*OF\s*ISSUE|D[ÉE]LIVRANCE/i, authority: /AUTHORITY|AUTORIT[ÉE]/i, surname: /SURNAME/i, given: /GIVEN\s*NAMES?/i,
  dob: /DATE\s*OF\s*BIRTH|NAISSANCE/i, expiry: /DATE\s*OF\s*EXPIR|D['’]?EXPIRATION/i, sex: /\bSEX\b/i,
};

export function parsePassport(text: string, words: OcrWord[] = [], today = todayIso()): DocScan {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const fields = blank("passport");
  let at2 = -1, m2: RegExpMatchArray | null = null;
  lines.forEach((l, i) => {
    if (m2) return;
    const m = compact(l).match(MRZ2);
    if (m && mrzDate(digitFix(m[3] ?? ""), true, today) && mrzDate(digitFix(m[6] ?? ""), false, today)) { m2 = m; at2 = i; }
  });
  const mrz2 = m2 as RegExpMatchArray | null;
  let at1 = -1, m1: RegExpMatchArray | null = null;
  for (const i of [at2 - 1, ...lines.keys()]) {
    if (i < 0 || i === at2) continue;
    const c = compact(lines[i] ?? "");
    const m = c.includes("<") ? c.match(MRZ1) : null;
    if (m) { m1 = m; at1 = i; break; }
  }
  const printed = lines.filter((_, i) => i !== at1 && i !== at2);
  const printedWords = new Set(printed.flatMap((l) => l.split(/\s+/).map((t) => t.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, ""))).filter(Boolean));
  const printedDates = datesIn(printed.join("\n"));
  const dateRaw = (iso: string) => printedDates.find((d) => d.iso === iso)?.raw;
  /** Text after a printed label, then the line under it. */
  const after = (re: RegExp): string[] => {
    const out: string[] = [];
    printed.forEach((l, i) => { const m = l.match(re); if (m && m.index != null) { out.push(l.slice(m.index + m[0].length)); const next = printed[i + 1]; if (next) out.push(next); } });
    return out;
  };
  const labelDate = (re: RegExp) => { for (const t of after(re)) { const d = datesIn(t)[0]; if (d) return d; } return null; };
  const labelWords = (re: RegExp, max: number, shape?: RegExp) => { for (const t of after(re)) { const v = wordRun(t, PASSPORT_STOP, max, shape); if (v) return v; } return ""; };
  const numberToken = [...printedWords].find((w) => /^[A-Z]{1,3}\d{6,8}$/.test(w));

  if (mrz2) {
    const numPart = mrz2[1] ?? "";
    const num = numPart.length === 10 ? numPart.slice(0, 9).replace(/<+$/, "") : "";
    const cd = digitFix(numPart.slice(-1));
    const passes = (n: string) => n !== "" && String(mrzCheckDigit(n.padEnd(9, "<"))) === cd;
    const fixed = num.replace(/^([A-Z]{0,3})(.*)$/, (_, a: string, b: string) => a + digitFix(b));
    if (passes(num)) fields["number"] = read(num, num, words);
    else if (passes(fixed)) fields["number"] = read(fixed, fixed, words);
    else if (numberToken) fields["number"] = read(numberToken, numberToken, words, !passes(numberToken), passes(numberToken) ? undefined : "Does not match the machine-readable line. Compare with the passport.");
    else { const guess = numPart.slice(0, -1).replace(/</g, ""); if (guess) fields["number"] = read(guess, undefined, words, true, "Some characters were unclear. Compare with the passport."); }
    const code = mrz2[2] ?? "";
    const b6 = digitFix(mrz2[3] ?? ""), e6 = digitFix(mrz2[6] ?? "");
    const born = mrzDate(b6, true, today), ends = mrzDate(e6, false, today);
    if (born) fields["dob"] = read(born, dateRaw(born), words, String(mrzCheckDigit(b6)) !== digitFix(mrz2[4] ?? ""));
    if (ends) fields["expiry"] = read(ends, dateRaw(ends), words, String(mrzCheckDigit(e6)) !== digitFix(mrz2[7] ?? ""));
    const sx = mrz2[5];
    if (sx === "M" || sx === "F") fields["sex"] = read(sx, undefined, words);
    fields["country"] = read(code, printedWords.has(code) ? code : undefined, words);
    const personal = (mrz2[8] ?? "").split("<")[0] ?? "";
    if (personal.length >= 5 && /[1-9A-Z]/.test(personal)) fields["identity_no"] = read(personal, printedWords.has(personal) ? personal : undefined, words, !printedWords.has(personal));
    fields["nationality"] = read(code, undefined, words);
  }
  if (m1) {
    const type = `P${(m1[1] ?? "").replace("<", "")}`;
    fields["type"] = read(type, printedWords.has(type) ? type : undefined, words);
    if (m1[2]) fields["country"] = read(m1[2], printedWords.has(m1[2]) ? m1[2] : undefined, words);
    // A filler mark is often read as K, L or C; one standing alone between fillers is a filler too.
    const body = (m1[3] ?? "").replace(/<[KLC]{1,2}<(?=[A-Z<])/g, "<<"), cut = body.indexOf("<<");
    /** A name is trusted when the same word is printed on the page; a filler mark read as a letter is dropped when the printed word shows it. */
    const name = (part: string): DocField | null => {
      const toks = part.split("<").filter((t) => t !== "" && (printedWords.has(t) || !/^[KLC]+$/.test(t)));
      if (!toks.length) return null;
      let unsure = false;
      const out = toks.map((t) => {
        if (printedWords.has(t)) return t;
        unsure = true;
        return [...printedWords].find((w) => w.length >= 3 && w.length >= t.length - 1 && /^[A-Z]+$/.test(w) && t.includes(w)) ?? t;
      });
      return read(out.join(" "), out.join(" "), words, unsure);
    };
    if (cut > 0) {
      const sur = name(body.slice(0, cut)), given = name(body.slice(cut + 2).split("<<")[0] ?? "");
      if (sur) fields["surname"] = sur;
      if (given) fields["given_names"] = given;
    }
  }
  // Printed labels give what the machine-readable lines do not carry, and stand in for them when they could not be read.
  const nat = labelWords(P_LABEL.nationality, 3);
  const natRead = nat ? read(nat, nat, words) : null;
  // The country code from the machine-readable line is kept when the printed nationality is unclear.
  if (natRead && !unreadable(natRead) && (natRead.state === "ok" || !mrz2)) fields["nationality"] = natRead;
  const issue = labelDate(P_LABEL.issue);
  if (issue) fields["issue"] = read(issue.iso, issue.raw, words);
  const auth = labelWords(P_LABEL.authority, 6, AUTHORITY_WORD);
  const authRead = auth ? read(auth, auth, words) : null;
  if (authRead && !unreadable(authRead) && auth !== fields["country"]?.value && auth !== fields["type"]?.value) fields["authority"] = authRead;
  const fallback = (key: string, f: DocField | null) => { if (f && fields[key]?.state === "missing") fields[key] = { ...f, state: "check" }; };
  if (numberToken) fallback("number", read(numberToken, numberToken, words));
  const sur = labelWords(P_LABEL.surname, 3), given = labelWords(P_LABEL.given, 4);
  fallback("surname", sur ? read(sur, sur, words) : null);
  fallback("given_names", given ? read(given, given, words) : null);
  const born = labelDate(P_LABEL.dob), ends = labelDate(P_LABEL.expiry);
  fallback("dob", born && born.iso <= today ? read(born.iso, born.raw, words) : null);
  fallback("expiry", ends ? read(ends.iso, ends.raw, words) : null);
  const sexText = after(P_LABEL.sex).map((t) => t.trim().split(/\s+/)[0] ?? "").find((t) => t === "M" || t === "F");
  fallback("sex", sexText ? read(sexText, undefined, words) : null);
  const iss = fields["issue"], exp = fields["expiry"], dob = fields["dob"];
  if (iss?.value && ((exp?.value && iss.value >= exp.value) || (dob?.value && iss.value <= dob.value) || iss.value > today)) fields["issue"] = { ...iss, state: "check", note: "Compare with the passport." };
  return { found: mrz2 != null || (/PASS(E)?PORT/i.test(text) && numberToken != null), fields };
}

/* ---------- Tanzanian driving licence: numbered labels with the value printed under each ---------- */

const DL_LABELS: [string, RegExp][] = [
  ["surname", /FAM\w{0,4}NAME|SURNAME/], ["given_names", /GIVENNAMES?/], ["dob", /DATEOF\w?BIRTH/], ["issue", /DATEOFISSUE/], ["expiry", /OFEXPI/],
  ["authority", /ISSUINGAUTHORITY/], ["residence", /RESIDENCE/], ["categories", /CATEGOR/], ["number", /LICEN[CS]ENUMBER|LICEN[CS]ENO/],
];
const DL_STOP = new Set(["DRIVING", "LICENCE", "LICENSE", "THE", "UNITED", "REPUBLIC", "TANZANIA", "SIGNATURE"]);
const DL_AUTH_STOP = new Set(["DRIVING", "LICENCE", "LICENSE", "SIGNATURE"]);
const DL_PLACE_STOP = new Set(["SIGNATURE", "CATEGORIES", "VEHICLES", "LICENCE", "LICENSE", "NUMBER", "RESIDENCE", "PERMANENT", "PLACE"]);
const VEHICLE_CLASS = /^(A[1-3]?|B|C[1-3]?|D|E|F|G|H)$/;

export function parseDrivingLicence(text: string, words: OcrWord[] = [], today = todayIso()): DocScan {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const fields = blank("driving");
  const labelsOn = (l: string) => { const s = squash(l); return DL_LABELS.flatMap(([key, re]) => { const m = s.match(re); return m && m.index != null ? [{ key, at: m.index }] : []; }).sort((a, b) => a.at - b.at); };
  const all = lines.map(labelsOn);
  const isLabel = (i: number) => (all[i]?.length ?? 0) > 0;
  /** Lines under a label, up to the next label line. */
  const under = (i: number, n: number) => { const out: string[] = []; for (let j = i + 1; j <= i + n && j < lines.length && !isLabel(j); j++) out.push(lines[j] ?? ""); return out; };
  const set = (key: string, f: DocField | null) => { if (f && !unreadable(f) && fields[key]?.state === "missing") fields[key] = f; };
  const firstDate = (i: number) => { for (const t of [lines[i] ?? "", ...under(i, 2)]) { const d = datesIn(t); if (d.length) return d; } return []; };
  let seen = 0;
  lines.forEach((line, i) => {
    const found = all[i] ?? [];
    if (!found.length) return;
    seen += found.length;
    const keys = new Set(found.map((f) => f.key));
    if (keys.has("issue") && keys.has("expiry")) {
      const d = firstDate(i);
      const a = d[0], b = d[1];
      if (a && b) { set("issue", read(a.iso, a.raw, words)); set("expiry", read(b.iso, b.raw, words)); }
      else if (a) set(a.iso <= today ? "issue" : "expiry", read(a.iso, a.raw, words, true, "Only one of the two dates was read. Compare with the licence."));
    } else for (const k of ["dob", "issue", "expiry"]) if (keys.has(k)) { const d = firstDate(i)[0]; if (d && (k !== "dob" || d.iso <= today)) set(k, read(d.iso, d.raw, words)); }
    const main = found.find((f) => f.key !== "dob" && f.key !== "issue" && f.key !== "expiry")?.key;
    if (main === "surname" || main === "given_names") { for (const t of under(i, 2)) { const v = wordRun(t, DL_STOP, 4); if (v) { set(main, read(v, v, words)); break; } } }
    else if (main === "authority") { for (const t of under(i, 2)) { const v = wordRun(t, DL_AUTH_STOP, 5, AUTHORITY_WORD); if (v) { set(main, read(v, v, words)); break; } } }
    else if (main === "residence") { for (const t of under(i, 2)) { const v = wordRun(t, DL_PLACE_STOP, 4, /^[A-Z][A-Za-z'’-]{2,}$/); if (v) { set(main, read(v, v, words)); break; } } }
    else if (main === "categories") {
      for (const t of [lines[i + 1] ?? "", lines[i + 2] ?? ""]) {
        const c = t.split(/\s+/).map((x) => x.replace(/[.,;:]/g, "")).filter((x) => VEHICLE_CLASS.test(x));
        if (c.length) { set(main, read(c.join(", "), c.join(" "), words, true, "Compare with the licence.")); break; }
      }
    } else if (main === "number") {
      for (const t of [line, ...lines.slice(i + 1, i + 4)]) { const m = t.match(/(?<!\d)\d{9,11}(?!\d)/); if (m) { set(main, read(m[0], m[0], words)); break; } }
    }
  });
  if (fields["number"]?.state === "missing") { const m = text.match(/(?<![\d/-])\d{10}(?![\d/-])/); if (m) fields["number"] = read(m[0], m[0], words, true, "Compare with the licence."); }
  const iss = fields["issue"], exp = fields["expiry"];
  if (iss?.value && exp?.value && iss.value >= exp.value) { fields["issue"] = { ...iss, state: "check" }; fields["expiry"] = { ...exp, state: "check" }; }
  return { found: /DRIVINGLICEN[CS]E/.test(squash(text)) || seen >= 3, fields };
}

/* ---------- From checked values to the guest registration ---------- */

/** Turns the values the staff member confirmed into guest registration details. Empty values are left out. */
export function guestFromDoc(type: DocType, v: Record<string, string>, text = ""): GuestScan {
  const get = (k: string) => (v[k] ?? "").trim();
  const out: GuestScan = { id_type: type };
  const details: Record<string, string> = {};
  const put = <K extends keyof GuestScan>(k: K, val: GuestScan[K] | "") => { if (val) out[k] = val as GuestScan[K]; };
  const detail = (k: string, val: string) => { if (val) details[k] = val; };
  const names = (given: string, last: string) => { put("given_names", given.toUpperCase()); put("last_name", last.toUpperCase()); put("name", titleCase(`${given} ${last}`)); };
  put("id_number", get("number").toUpperCase());
  put("dob", get("dob"));
  if (type === "passport") {
    names(get("given_names"), get("surname"));
    const sx = get("sex"); if (sx === "M" || sx === "F") out.sex = sx;
    put("id_issue", get("issue")); put("id_expiry", get("expiry")); put("nationality", get("nationality")); put("id_country", get("country").toUpperCase());
    detail("passport_type", get("type")); detail("identity_no", get("identity_no")); detail("authority", get("authority"));
  } else if (type === "voter") {
    names([get("first_name"), get("second_name")].filter(Boolean).join(" "), get("last_name"));
    const sx = get("sex").toUpperCase();
    if (/^(ME|M|MALE|MME)$/.test(sx)) out.sex = "M"; else if (/^(KE|F|FEMALE|MKE)$/.test(sx)) out.sex = "F";
    detail("sex_on_id", get("sex")); detail("region", get("region")); detail("district", get("district")); detail("ward", get("ward"));
    put("residence", [get("ward"), get("district"), get("region")].filter(Boolean).join(", "));
    out.id_country = "TZA";
  } else {
    names(get("given_names"), get("surname"));
    put("id_issue", get("issue")); put("id_expiry", get("expiry")); put("residence", get("residence"));
    detail("authority", get("authority")); detail("vehicle_categories", get("categories"));
    if (/TANZANIA/i.test(text)) out.id_country = "TZA";
  }
  if (Object.keys(details).length) out.id_details = details;
  return out;
}

/** Where a read value sits on the picture, from the reader's word positions. */
export function valueBox(raw: string | undefined, words: OcrWord[]): { x0: number; y0: number; x1: number; y1: number } | null {
  const toks = (raw ?? "").split(/\s+/).map(squash).filter(Boolean);
  const placed = words.filter((w) => w.bbox && squash(w.text) !== "");
  if (!toks.length) return null;
  for (let i = 0; i + toks.length <= placed.length; i++) {
    if (!toks.every((t, j) => squash(placed[i + j]?.text ?? "") === t)) continue;
    const boxes = placed.slice(i, i + toks.length).flatMap((w) => (w.bbox ? [w.bbox] : []));
    return { x0: Math.min(...boxes.map((b) => b.x0)), y0: Math.min(...boxes.map((b) => b.y0)), x1: Math.max(...boxes.map((b) => b.x1)), y1: Math.max(...boxes.map((b) => b.y1)) };
  }
  return null;
}
