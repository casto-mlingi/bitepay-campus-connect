import { code128 } from "./code128";

/** The GC420t prints 8 dots per mm (203 dpi) across a 4.09 in head of 832 dots. */
const DOTS_PER_MM = 8;
const HEAD = 832;

export type EplSize = { widthMm: number; heightMm: number; gapMm: number };
/** A common 60 x 40 mm die-cut label with a 3 mm gap. Each shop measures its own roll and types it in. */
export const DEFAULT_SIZE: EplSize = { widthMm: 60, heightMm: 40, gapMm: 3 };

const between = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));

/** Label size in printer dots; the printer must be told the real size or the design runs over onto the next label. */
export function eplDots(size: EplSize) {
  return {
    width: Math.min(HEAD, Math.round(between(size.widthMm, 30, 104) * DOTS_PER_MM)),
    height: Math.round(between(size.heightMm, 25, 150) * DOTS_PER_MM),
    gap: Math.round(between(size.gapMm, 0, 10) * DOTS_PER_MM),
  };
}

const MARGIN = 10;
// Resident EPL2 fonts: character advance and height in dots at 1x.
export const EPL_FONTS = { pitch: { 2: 12, 3: 14, 4: 16, 5: 36 }, height: { 2: 16, 3: 20, 4: 24, 5: 48 } } as const;
type Font = keyof typeof EPL_FONTS.pitch;
const PITCH = EPL_FONTS.pitch;
const HEIGHT = EPL_FONTS.height;
/** Room the printer's own human-readable digits take under a barcode. */
export const BARCODE_TEXT = 24;

const ascii = (s: string) => s.normalize("NFKD").replace(/[^\x20-\x7e]/g, "");
const quote = (s: string) => s.replace(/[\\"]/g, "\\$&");

/** Largest of the given font sizes that fits; the last one is cut to length. */
function fit(text: string, sizes: [Font, number][], room: number) {
  for (const [font, mult] of sizes) if (text.length * PITCH[font] * mult <= room) return { font, mult, text };
  const [font, mult] = sizes[sizes.length - 1];
  return { font, mult, text: text.slice(0, Math.floor(room / (PITCH[font] * mult))) };
}

/** Splits a long product name into at most two lines. */
export function wrap(name: string, perLine: number): string[] {
  const lines = [""];
  for (const word of name.split(/\s+/).filter(Boolean)) {
    const next = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
    if (next.length <= perLine || !lines[lines.length - 1]) lines[lines.length - 1] = next;
    else lines.push(word);
  }
  return lines.length > 2 ? [lines[0], lines.slice(1).join(" ")] : lines;
}

export type EplLabel = { shop: string; name: string; price: number; barcode: string; copies: number };

/**
 * Where this shop's GC420t starts printing: about 3.5 mm (28 dots) below the top edge of the label,
 * so the design is made shorter by that much instead of running off the bottom.
 */
export const DEFAULT_OFFSET = { x: 0, y: -28 };

/**
 * EPL2 for one product; `P` repeats it, one per physical label.
 * `dx` moves it right. `dy` moves it down; a negative `dy` means the printer starts too low, so the design is
 * made that much shorter (nothing can be printed above the first line) and the bottom stays on the label.
 * `frame` also draws a box around the design, to see how it sits on the real label.
 */
export function eplLabel(l: EplLabel, dx = 0, dy = 0, size: EplSize = DEFAULT_SIZE, frame = false): string {
  const { width: W, height: form, gap } = eplDots(size);
  const room = W - 2 * MARGIN;
  const ox = Math.max(-MARGIN, Math.min(120, Math.round(dx) || 0));
  const oy = Math.max(0, Math.min(120, Math.round(dy) || 0));
  const lost = Math.min(80, Math.max(0, -(Math.round(dy) || 0)), Math.max(0, form - 200));
  const H = form - lost;
  const out = ["", "N", `q${W}`, `Q${form},${gap}`];
  const text = (y: number, t: { font: Font; mult: number; text: string }, x?: number) => {
    const left = x ?? Math.max(MARGIN, Math.floor((W - t.text.length * PITCH[t.font] * t.mult) / 2));
    out.push(`A${left + ox},${y + oy},0,${t.font},${t.mult},${t.mult},N,"${quote(t.text)}"`);
  };
  if (frame) out.push(`X${Math.max(0, ox + 1)},${Math.max(0, oy + 1)},3,${W - 2 + ox},${H - 2 + oy}`);

  // Shop name, with a rule under it.
  const shop = fit(ascii(l.shop).toUpperCase(), [[4, 1], [3, 1], [2, 1]], room);
  text(MARGIN, shop);
  const rule = MARGIN + HEIGHT[shop.font] + 4;
  out.push(`LO${MARGIN + ox},${rule + oy},${room},2`);

  // Barcode sits at the bottom, with the printer's own digits under it.
  const code = ascii(l.barcode);
  const modules = code128(code).length;
  const barH = Math.round(between(H * 0.18, 40, 70));
  const barY = H - MARGIN - barH - BARCODE_TEXT;

  // The middle: product name and price, as big as the room between them allows.
  const top = rule + 8, free = barY - 6 - top;
  const name = ascii(l.name).toUpperCase();
  const price = l.price.toLocaleString("en-US");
  const nameSizes: [Font, number][] = [[4, 2], [4, 1], [3, 1]];
  // The price: the biggest digits that fit beside "TSh"; font 4 is the narrower fallback for very long prices.
  const priceSizes: [Font, number][] = [[5, 2], [5, 1], [4, 2], [4, 1]];
  const widthOf = ([f, m]: [Font, number]) => 56 + price.length * PITCH[f] * m;
  const fits = priceSizes.filter((p) => widthOf(p) <= room);
  const plan = (pr: [Font, number], [font, mult]: [Font, number]) => {
    const lines = wrap(name, Math.floor(room / (PITCH[font] * mult)));
    const ok = lines.every((s) => s.length * PITCH[font] * mult <= room);
    const nameH = lines.length * HEIGHT[font] * mult + (lines.length - 1) * 4;
    const priceH = HEIGHT[pr[0]] * pr[1];
    return { lines, font, mult, ok, nameH, pr, priceH, total: nameH + 6 + priceH };
  };
  const choices = (fits.length ? fits : [priceSizes[3]]).flatMap((p) => nameSizes.map((n) => plan(p, n)));
  // A name too long for two lines at any size is cut in the smallest font, and the price keeps its size.
  const pick = choices.find((c) => c.ok && c.total <= free) ?? (fits.length ? fits : [priceSizes[3]]).map((p) => plan(p, [3, 1])).find((c) => c.total <= free) ?? plan(priceSizes[3], [3, 1]);
  const pad = Math.max(0, Math.floor((free - pick.total) / 3));
  let y = top + pad;
  for (const line of pick.lines) { text(y, fit(line, [[pick.font, pick.mult]], room)); y += HEIGHT[pick.font] * pick.mult + 4; }
  y += 2 + pad;
  const left = Math.max(MARGIN, Math.floor((W - widthOf(pick.pr)) / 2));
  text(y + pick.priceH - HEIGHT[4], { font: 4, mult: 1, text: "TSh" }, left);
  text(y, { font: pick.pr[0], mult: pick.pr[1], text: price }, left + 56);

  const narrow = Math.max(1, Math.min(3, Math.floor(room / (modules + 20))));
  const x = Math.max(MARGIN, Math.floor((W - modules * narrow) / 2));
  const set = /^(\d\d)+$/.test(code) ? "1C" : "1B";
  if (modules) out.push(`B${x + ox},${barY + oy},0,${set},${narrow},${narrow},${barH},B,"${quote(code)}"`);
  out.push(`P${Math.max(1, Math.floor(l.copies))}`, "");
  return out.join("\n");
}

/** Makes the printer measure its labels and gap again (EPL "xa" AutoSense). It feeds a few labels. */
export const EPL_AUTOSENSE = "\nxa\n";

export const BRIDGE = "http://localhost:9110/print";

/** Hands the commands to the helper on this computer, which sends them raw to the Windows printer. */
export async function sendToZebra(epl: string): Promise<string> {
  try {
    const res = await fetch(BRIDGE, { method: "POST", headers: { "Content-Type": "text/plain" }, body: epl });
    return res.ok ? "" : await res.text();
  } catch {
    return "The Zebra helper is not running on this computer";
  }
}
