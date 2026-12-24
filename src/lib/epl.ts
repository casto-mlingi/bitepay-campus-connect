import { code128 } from "./code128";

/** 3 x 2 in die-cut label on a 203 dpi Zebra GC420t. */
export const EPL = { width: 609, height: 406, margin: 16, gap: 24 };
const SAFE = EPL.width - 2 * EPL.margin;
// Character advance in dots for the EPL2 resident fonts used here.
const PITCH = { 2: 12, 3: 14, 4: 16, 5: 36 } as const;
type Font = keyof typeof PITCH;

const ascii = (s: string) => s.normalize("NFKD").replace(/[^\x20-\x7e]/g, "");
const quote = (s: string) => s.replace(/[\\"]/g, "\\$&");

/** Largest of the given font sizes that fits; the last one is cut to length. */
function fit(text: string, sizes: [Font, number][]) {
  for (const [font, mult] of sizes) if (text.length * PITCH[font] * mult <= SAFE) return { font, mult, text };
  const [font, mult] = sizes[sizes.length - 1];
  return { font, mult, text: text.slice(0, Math.floor(SAFE / (PITCH[font] * mult))) };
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

/** EPL2 for one product; `P` repeats it, one per physical label. `dx`/`dy` nudge alignment. */
export function eplLabel(l: EplLabel, dx = 0, dy = 0): string {
  const clamp = (n: number) => Math.max(-EPL.margin, Math.min(EPL.margin, Math.round(n) || 0));
  const ox = clamp(dx), oy = clamp(dy);
  const out = ["", "N", `q${EPL.width}`, `Q${EPL.height},${EPL.gap}`];
  const text = (y: number, t: { font: Font; mult: number; text: string }, x?: number) => {
    const left = x ?? Math.max(EPL.margin, Math.floor((EPL.width - t.text.length * PITCH[t.font] * t.mult) / 2));
    out.push(`A${left + ox},${y + oy},0,${t.font},${t.mult},${t.mult},N,"${quote(t.text)}"`);
  };
  text(18, fit(ascii(l.shop).toUpperCase(), [[4, 1], [3, 1], [2, 1]]));
  out.push(`LO${EPL.margin + ox},${48 + oy},${SAFE},2`);
  const name = ascii(l.name).toUpperCase();
  const big = name.length <= 36 && wrap(name, 18).every((s) => s.length <= 18);
  wrap(name, big ? 18 : 36).forEach((line, i) => text(58 + i * (big ? 50 : 28), fit(line, big ? [[4, 2]] : [[4, 1], [3, 1]])));

  const price = l.price.toLocaleString("en-US");
  const mult = price.length * PITCH[5] * 2 + 56 <= SAFE ? 2 : 1;
  const left = Math.floor((EPL.width - (56 + price.length * PITCH[5] * mult)) / 2);
  text(mult === 2 ? 232 : 184, { font: 4, mult: 1, text: "TSh" }, left);
  text(160, { font: 5, mult, text: price }, left + 56);

  const code = ascii(l.barcode);
  const modules = code128(code).length;
  const narrow = Math.max(1, Math.min(3, Math.floor(SAFE / (modules + 20))));
  const x = Math.max(EPL.margin, Math.floor((EPL.width - modules * narrow) / 2));
  const set = /^(\d\d)+$/.test(code) ? "1C" : "1B";
  if (modules) out.push(`B${x + ox},${262 + oy},0,${set},${narrow},${narrow},92,B,"${quote(code)}"`);
  out.push(`P${Math.max(1, Math.floor(l.copies))}`, "");
  return out.join("\n");
}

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
