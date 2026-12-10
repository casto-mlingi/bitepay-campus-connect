/**
 * Reads the printed fields of a Tanzanian national ID (NIDA) card out of OCR text.
 * Nothing is guessed: a field that cannot be read stays empty and is flagged for the staff member.
 * Reading a card never proves it is genuine.
 */
export type FieldState = "ok" | "check" | "missing";
export type NidaKey = "nida_number" | "given_names" | "last_name" | "dob" | "sex" | "expiry";
export type NidaField = { value: string; state: FieldState; note?: string };
export type NidaScan = { found: boolean; fields: Record<NidaKey, NidaField>; /** null when the expiry date was not read. */ expired: boolean | null };
export type OcrWord = { text: string; confidence: number; bbox?: { x0: number; y0: number; x1: number; y1: number } };
/** A small part of the picture read again on its own, limited to the characters that field can contain. */
export type NidaRegion = { key: NidaKey; rect: { left: number; top: number; width: number; height: number }; whitelist: string; /** Reader layout mode: one line, or one word for the single sex letter. */ mode: "7" | "8" };

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const SW_MONTHS: Record<string, number> = { MEI: 5, AGO: 8, OKT: 10, DES: 12 };
const LOW_CONFIDENCE = 70;

export const nidaDigits = (s: string) => s.replace(/\D/g, "");

function isoDate(y: number, m: number, d: number): string | null {
  if (!(y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Birth date carried in the first eight digits of a NIDA number, or null when they are not a real date. */
export function nidaBirthDate(number: string): string | null {
  const d = nidaDigits(number);
  if (d.length !== 20) return null;
  return isoDate(Number(d.slice(0, 4)), Number(d.slice(4, 6)), Number(d.slice(6, 8)));
}

/** A NIDA number has 20 digits (8-5-5-2) and starts with the holder's birth date. */
export function isNidaNumber(number: string, today = new Date().toISOString().slice(0, 10)): boolean {
  const born = nidaBirthDate(number);
  return born != null && born <= today;
}

/** Writes a 20-digit NIDA number with its hyphens; anything else is returned trimmed. */
export function formatNida(number: string): string {
  const d = nidaDigits(number);
  return d.length === 20 && !/[A-Za-z]/.test(number) ? `${d.slice(0, 8)}-${d.slice(8, 13)}-${d.slice(13, 18)}-${d.slice(18)}` : number.trim();
}

/** "04 FEB 1994", "04/02/1994" or "1994-02-04" to 1994-02-04. */
export function parseCardDate(text: string): string | null {
  const t = text.toUpperCase();
  const iso = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) return isoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const m = t.match(/\b(\d{1,2})[\s./-]+([A-Z]{3,9}|\d{1,2})[\s./-]+(\d{4})\b/);
  if (!m) return null;
  const mid = m[2] ?? "";
  const month = /^\d+$/.test(mid) ? Number(mid) : (MONTHS.indexOf(mid.slice(0, 3)) + 1 || SW_MONTHS[mid.slice(0, 3)] || 0);
  return isoDate(Number(m[3]), month, Number(m[1]));
}

/** 1994-02-04 to "04 Feb 1994" for people to read. */
export function readableDate(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  const name = MONTHS[Number(m[2]) - 1] ?? "";
  return `${m[3]} ${name.charAt(0)}${name.slice(1).toLowerCase()} ${m[1]}`;
}

export function sexLabel(v: string): string { return v === "M" ? "Male" : v === "F" ? "Female" : ""; }

/** Kiswahili labels sit beside the printed value; the English twin sits on the line under it. Spaces are often lost by the reader. */
const SW = { last: /JINA\s*LA\s*MWISHO/, given: /^\W*JINA(?![A-Z])/, dob: /KUZAL[A-Z]*/, sex: /JINSI/, expiry: /MATUMIZ[A-Z]*/ };
const EN = { last: /LAST\s*NAME|SURNAME/, given: /GIVEN\s*NAMES?/, dob: /DATE\s*OF\s*BIRTH/, sex: /\bSEX\b/, expiry: /EXPIRY(\s*DATE)?/ };
type LabelKey = keyof typeof SW;
const KEYS: LabelKey[] = ["last", "given", "dob", "sex", "expiry"];

function labelOn(line: string, set: Record<LabelKey, RegExp>): { key: LabelKey; rest: string } | null {
  const upper = line.toUpperCase();
  for (const key of KEYS) { const m = upper.match(set[key]); if (m && m.index != null) return { key, rest: line.slice(m.index + m[0].length) }; }
  return null;
}

/** Text that may hold the value for the Kiswahili label on line i: the rest of that line, then the line under it. */
function valueTexts(lines: string[], i: number, key: LabelKey, rest: string): string[] {
  const next = lines[i + 1];
  if (next == null || labelOn(next, SW)) return [rest];
  const en = labelOn(next, EN);
  return en ? (en.key === key ? [rest, en.rest] : [rest]) : [rest, next];
}

function confidenceOf(token: string, words: OcrWord[]): number | null {
  const hit = words.filter((w) => w.text.toUpperCase().includes(token.toUpperCase()));
  return hit.length ? Math.min(...hit.map((w) => w.confidence)) : null;
}

function lowConfidence(value: string, words: OcrWord[]): boolean {
  if (!words.length) return false;
  return value.split(/[\s-]+/).filter(Boolean).some((tok) => { const c = confidenceOf(tok, words); return c != null && c < LOW_CONFIDENCE; });
}


const PRINTED = new Set("JINA LA MWISHO GIVEN NAME NAMES LAST SURNAME TAREHE YA KUZALIWA DATE BIRTH JINSI SEX SAINI SIGNATURE WA MATUMIZI EXPIRY JAMHURI MUUNGANO TANZANIA KITAMBULISHO CHA TAIFA THE UNITED REPUBLIC CITIZEN IDENTITY CARD".split(" "));

/** Names are printed in capitals; stray marks around them are read as short or lower-case scraps and are left out. */
function nameFrom(texts: string[], words: OcrWord[]): NidaField | null {
  for (const text of texts) for (const seg of text.split(/[|[\]<>{}()«»:;=_]/)) {
    const toks = seg.split(/\s+/).map((t) => t.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, "")).filter(Boolean);
    const run: string[] = [];
    let rest = 0;
    for (const t of toks) {
      if (rest === 0 && run.length < 4 && /^[A-Z][A-Z'’-]{2,}$/.test(t) && !PRINTED.has(t)) run.push(t);
      else if (run.length === 0) continue;
      else rest += /^[A-Z]+$/.test(t) ? 1 : 0.01;
    }
    let unsure = rest >= 1;
    while (run.length > 1) { const c = confidenceOf(run[run.length - 1] ?? "", words); if (c != null && c < 50) { run.pop(); unsure = true; } else break; }
    if (!run.length) continue;
    const value = run.join(" ");
    return { value, state: unsure || lowConfidence(value, words) ? "check" : "ok" };
  }
  return null;
}

function allDates(text: string): string[] {
  const out: string[] = [];
  for (const m of text.toUpperCase().matchAll(/\d{1,2}[\s./-]+(?:[A-Z]{3,9}|\d{1,2})[\s./-]+\d{4}|\d{4}-\d{2}-\d{2}/g)) { const d = parseCardDate(m[0]); if (d) out.push(d); }
  return out;
}

function sexFrom(text: string): "M" | "F" | null {
  const tok = text.replace(/[^A-Za-z ]/g, " ").split(/\s+/).find((w) => /^(M|F|ME|KE|MALE|FEMALE)$/.test(w));
  return tok ? (tok === "M" || tok === "ME" || tok === "MALE" ? "M" : "F") : null;
}

/** Only the 8-5-5-2 shape that opens with a real birth date counts as the NIDA number. */
function numberFrom(text: string, words: OcrWord[], today: string): NidaField | null {
  const upper = text.toUpperCase();
  const shapes = [/([0-9OISB]{8})\s?[-–—]\s?([0-9OISB]{5})\s?[-–—]\s?([0-9OISB]{5})\s?[-–—]\s?([0-9OISB]{2})(?![0-9])/g, /(?<![A-Z0-9])([0-9OISB]{8})[\s.]?([0-9OISB]{5})[\s.]?([0-9OISB]{5})[\s.]?([0-9OISB]{2})(?![A-Z0-9])/g];
  for (const shape of shapes) for (const m of upper.matchAll(shape)) {
    const raw = `${m[1]}${m[2]}${m[3]}${m[4]}`;
    const fixed = raw.replace(/O/g, "0").replace(/I/g, "1").replace(/S/g, "5").replace(/B/g, "8");
    if (raw.replace(/\D/g, "").length < 16 || !isNidaNumber(fixed, today)) continue;
    const value = formatNida(fixed);
    const crowded = /[0-9]/.test(upper.charAt((m.index ?? 0) - 1));
    const unclear = fixed !== raw || crowded;
    return { value, state: unclear || lowConfidence(value, words) ? "check" : "ok", ...(unclear ? { note: "Some digits were unclear. Compare with the card." } : {}) };
  }
  return null;
}

const missing = (): NidaField => ({ value: "", state: "missing" });

function finish(fields: Record<NidaKey, NidaField>, labels: number, today: string): NidaScan {
  const born = fields.nida_number.value ? nidaBirthDate(fields.nida_number.value) : null;
  if (born) {
    if (!fields.dob.value) fields.dob = { value: born, state: "check", note: "Taken from the NIDA number. Compare with the card." };
    else if (fields.dob.value !== born) {
      fields.dob = { ...fields.dob, state: "check", note: "Does not match the NIDA number. Compare with the card." };
      fields.nida_number = { ...fields.nida_number, state: "check" };
    }
  }
  if (fields.expiry.value && fields.dob.value && fields.expiry.value <= fields.dob.value) fields.expiry = { ...fields.expiry, state: "check", note: "Compare with the card." };
  return { found: fields.nida_number.value !== "" || labels >= 2, fields, expired: fields.expiry.value ? fields.expiry.value < today : null };
}

export function parseNidaCard(text: string, words: OcrWord[] = [], today = new Date().toISOString().slice(0, 10)): NidaScan {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const fields: Record<NidaKey, NidaField> = { nida_number: missing(), given_names: missing(), last_name: missing(), dob: missing(), sex: missing(), expiry: missing() };
  const number = numberFrom(text, words, today);
  if (number) fields.nida_number = number;
  const born = number ? nidaBirthDate(number.value) : null;
  let labels = /KITAMBULISHO|CITIZEN\s*IDENTITY/.test(text.toUpperCase()) ? 1 : 0;
  const seen = new Set<LabelKey>();
  const take = (key: LabelKey, texts: string[]) => {
    if (key === "last" || key === "given") {
      const k = key === "last" ? "last_name" : "given_names";
      if (fields[k].state === "missing") { const v = nameFrom(texts, words); if (v) fields[k] = v; }
    } else if (key === "dob") {
      if (fields.dob.state !== "missing") return;
      const dates = texts.flatMap(allDates).filter((d) => d <= today);
      const d = dates.find((x) => x === born) ?? dates[0];
      if (d) fields.dob = { value: d, state: "ok" };
    } else if (key === "expiry") {
      if (fields.expiry.state !== "missing") return;
      const d = texts.flatMap(allDates)[0];
      if (d) fields.expiry = { value: d, state: "ok" };
    } else if (fields.sex.state === "missing") {
      for (const t of texts) { const v = sexFrom(t); if (v) { fields.sex = { value: v, state: "ok" }; break; } }
    }
  };
  lines.forEach((line, i) => { const l = labelOn(line, SW); if (l) { if (!seen.has(l.key)) { seen.add(l.key); labels++; } take(l.key, valueTexts(lines, i, l.key, l.rest)); } });
  // English labels are only a fallback for a field the Kiswahili line did not give.
  lines.forEach((line) => { if (labelOn(line, SW)) return; const l = labelOn(line, EN); if (l) take(l.key, [l.rest]); });
  return finish(fields, labels, today);
}

/** Where each line sits on the card, in percent of the card (left, top, width, height), following the hotel's card guide. */
export const CARD_ZONES: Record<NidaKey, [number, number, number, number]> = {
  nida_number: [3, 20.5, 54.5, 8.5], given_names: [11, 29.5, 30.5, 8.5], last_name: [26.5, 41.5, 15, 8.5],
  dob: [35.5, 54, 25, 9.5], sex: [10.5, 65, 12.5, 9.5], expiry: [38, 88, 26, 8.5],
};
const DATE_CHARS = "0123456789ABCDEFGJLMNOPRSTUVY ";
const WHITELIST: Record<NidaKey, string> = { nida_number: "0123456789-", given_names: "ABCDEFGHIJKLMNOPQRSTUVWXYZ '-", last_name: "ABCDEFGHIJKLMNOPQRSTUVWXYZ '-", dob: DATE_CHARS, sex: "MFKE", expiry: DATE_CHARS };

/**
 * Parts of the picture worth reading a second time for lines that did not come through: first beside the printed label,
 * then, when the card was lined up in the camera frame (`card` is where it sits in the picture), at the line's place on the card.
 */
export function nidaRegions(scan: NidaScan, words: OcrWord[], width: number, height: number, card?: { x: number; y: number; w: number; h: number }): NidaRegion[] {
  const anchor = (re: RegExp) => words.find((w) => w.bbox && re.test(w.text.toUpperCase()))?.bbox;
  const out: NidaRegion[] = [];
  const add = (key: NidaKey, left: number, top: number, w: number, h: number) => {
    const l = Math.max(0, Math.round(left)), t = Math.max(0, Math.round(top));
    const rw = Math.min(width - l, Math.round(w)), rh = Math.min(height - t, Math.round(h));
    if (rw > 8 && rh > 8) out.push({ key, rect: { left: l, top: t, width: rw, height: rh }, whitelist: WHITELIST[key], mode: key === "sex" ? "8" : "7" });
  };
  const beside = (key: NidaKey, re: RegExp, span: number) => {
    const a = anchor(re); if (!a) return;
    const h = a.y1 - a.y0;
    add(key, a.x1 + h * 0.2, a.y0 - h * 0.7, h * span, h * 2.4);
  };
  const lost = (k: NidaKey) => scan.fields[k].state === "missing";
  if (lost("nida_number")) { const a = anchor(/^\W*JINA\W*$/); if (a) { const h = a.y1 - a.y0; add("nida_number", a.x0 - h, a.y0 - h * 3.4, h * 30, h * 3.2); } }
  if (lost("dob")) beside("dob", /KUZAL/, 16);
  if (lost("sex")) beside("sex", /^\W*JINSI/, 7);
  if (lost("expiry")) beside("expiry", /MATUMIZ/, 18);
  if (card) for (const key of Object.keys(CARD_ZONES) as NidaKey[]) {
    if (!lost(key)) continue;
    const [l, t, w, h] = CARD_ZONES[key];
    add(key, card.x + ((l + 0.7) / 100) * card.w, card.y + ((t + 1) / 100) * card.h, ((w - 1.4) / 100) * card.w, ((h - 2) / 100) * card.h);
  }
  return out;
}

/** Adds what a second, focused read found. These values are always marked for checking. */
export function applyRegion(scan: NidaScan, key: NidaKey, text: string, today = new Date().toISOString().slice(0, 10)): NidaScan {
  const fields = { ...scan.fields };
  if (fields[key].state !== "missing") return scan;
  if (key === "nida_number") { const n = numberFrom(text, [], today); if (n) fields.nida_number = { ...n, state: "check" }; }
  else if (key === "given_names" || key === "last_name") { const v = nameFrom([text], []); if (v) fields[key] = { value: v.value, state: "check" }; }
  else if (key === "sex") { const v = sexFrom(text); if (v && text.replace(/[^MFKE]/g, "").length <= 2) fields.sex = { value: v, state: "check" }; }
  else { const d = allDates(text)[0]; if (d && (key === "expiry" || d <= today)) fields[key] = { value: d, state: "check" }; }
  return finish(fields, scan.found ? 2 : 0, today);
}
