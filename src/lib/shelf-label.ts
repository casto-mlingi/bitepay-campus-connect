import { code128 } from "./code128";

export type LabelItem = { name: string; price: number; barcode: string; copies: number };
export type LabelSize = { width: number; height: number };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

type Priced = { price: number; price_log?: { old: number; price: number; by: string; at: number }[] };
/** Sets a new price and keeps who changed it and when (last 20 changes). */
export function repriced<T extends Priced>(p: T, price: number, by: string): T {
  return price === p.price ? p : { ...p, price, price_log: [...(p.price_log ?? []), { old: p.price, price, by, at: Date.now() }].slice(-20) };
}

export const TEMPLATES = { standard: "Shelf label", promo: "Large price", compact: "Compact shelf", sticker: "Barcode sticker" } as const;
export type Template = keyof typeof TEMPLATES;
const STYLES: Record<Template, string> = {
  standard: "",
  promo: ".head,.code{display:none}.l>.pr{flex:1;display:flex;align-items:center;justify-content:center}.price{display:flex;align-items:center;gap:1mm}svg{flex:0 0 25%}",
  compact: ".head{display:none}",
  sticker: ".head,.pr{display:none}",
};

/** Internal codes are nine digits, like 000001591; they are not GS1 numbers. */
export function nextBarcodes(used: string[], count: number): string[] {
  const taken = new Set(used);
  let n = used.reduce((m, c) => (/^\d{9}$/.test(c) && c.startsWith("000") ? Math.max(m, Number(c)) : m), 0);
  const out: string[] = [];
  while (out.length < count) { const code = String(++n).padStart(9, "0"); if (!taken.has(code)) out.push(code); }
  return out;
}

function bars(code: string) {
  const m = code128(code);
  const rects = [...m.matchAll(/1+/g)].map((r) => `<rect x="${r.index! + 10}" width="${r[0].length}" height="1"/>`).join("");
  return `<svg viewBox="0 0 ${m.length + 20} 1" preserveAspectRatio="none" shape-rendering="crispEdges">${rects}</svg>`;
}

/** Letter widths of Arial Bold in 1/1000 em, which is the wide font a shop PC falls back to when it has no narrow one. */
const ADV: Record<string, number> = { ...Object.fromEntries([..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((c, n) => [c, [722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611][n]])), ...Object.fromEntries([..."0123456789"].map((c) => [c, 556])), " ": 278, ".": 278, ",": 278, "-": 333, "/": 278, "&": 722, "%": 889, "(": 333, ")": 333, "+": 584, ":": 333, "'": 238 };
const em = (text: string) => [...text.toUpperCase()].reduce((a, c) => a + (ADV[c] ?? 722), 0) / 1000;
/**
 * Font size that keeps text inside its box, whatever the printer page size or font: the box is a size container (cqw = 1% of its width),
 * so the size is worked out against the real printed width. With `lines` > 1 the text may wrap, and its longest word must still fit.
 */
function fit(text: string, base: string, lines = 1, extra = 0) {
  const longest = Math.max(...text.trim().split(/\s+/).map(em));
  const need = Math.max(Math.max(longest, ((em(text) + extra) * (lines > 1 ? 1.15 : 1)) / lines) * 1.04, 1);
  return `min(${base},calc(100cqw / ${need.toFixed(2)}))`;
}

export function labelHtml(items: LabelItem[], size: LabelSize, shop: string, logo?: string, template: Template = "standard") {
  void size; // only sizes the on-screen preview
  const big = template === "promo" ? "var(--big)" : "min(24vh,18vw)";
  const label = (i: LabelItem) => `<div class="l"><div class="head">${logo ? `<div class="logo"></div>` : ""}<div class="shop"><span style="font-size:${fit(shop, "calc(var(--u) * .09)")}">${esc(shop)}</span></div></div>
<div class="nm"><div class="name" style="font-size:${fit(i.name, "calc(var(--u) * .11)", 2)}">${esc(i.name)}</div></div><div class="pr"><div class="price" style="font-size:${fit("", big, 1, em("TSh") * 0.55 + em(" ") + em(i.price.toLocaleString("en-US")))}"><small>TSh</small> ${i.price.toLocaleString("en-US")}</div></div>${bars(i.barcode)}<div class="code">${esc(i.barcode)}</div></div>`;
  return `<!doctype html><meta charset="utf-8"><title>Shelf labels</title><style>
@page{margin:0}:root{--u:min(100vh,75vw)}*{box-sizing:border-box;margin:0}body{font-family:"Arial Narrow","Liberation Sans Narrow","Helvetica Neue",Arial,sans-serif;font-weight:700;color:#000}
.l{--big:min(40vh,19vw);width:calc(100vw - 3mm);height:calc(100vh - 4.5mm);margin:1.5mm auto 0;padding:1mm;display:flex;flex-direction:column;text-align:center;overflow:hidden;border:.4mm solid #000;border-radius:2mm}
.l:not(:last-child){break-after:page}.l>*:not(svg){flex:none}.head{display:flex;height:22%;border-bottom:.4mm solid #000;align-items:center}.logo{width:34%;height:100%;border-right:.4mm solid #000;padding:.5mm}.logo{background:url("${esc(logo ?? "")}") center/contain no-repeat content-box;filter:grayscale(1);print-color-adjust:exact;-webkit-print-color-adjust:exact}
.shop{flex:1;min-width:0;padding:0 1mm;container-type:inline-size;font-size:calc(var(--u) * .09);white-space:nowrap;overflow:hidden;text-transform:uppercase}.nm,.pr{container-type:inline-size}.name{font-size:calc(var(--u) * .11);line-height:1.1;max-height:2.2em;overflow:hidden;overflow-wrap:anywhere;text-transform:uppercase}
.price{font-size:min(24vh,18vw);line-height:1;font-weight:900;white-space:nowrap}.price small{font-size:55%}svg{flex:1;min-height:0;max-height:35vh;width:100%;margin:auto 0}.code{font-size:calc(var(--u) * .08);letter-spacing:.3mm}${STYLES[template]}
</style>${items.map((i) => label(i).repeat(i.copies)).join("")}`;
}

/** Where a product's shelf label stands: never printed, printed at the current price, or printed at an old price. */
export type LabelStatus = "none" | "printed" | "outdated";
type Labelled = { price: number; label_price?: number; label_printed_at?: number };
export const labelStatus = (p: Labelled): LabelStatus => (p.label_price == null ? "none" : p.label_price === p.price ? "printed" : "outdated");

export type LabelFilter = "pending" | "printed" | "missing" | "all";
/** How long a printed product stays on the "Need a new label" list, marked as printed. */
export const KEEP_PRINTED_MS = 24 * 60 * 60 * 1000;
/**
 * The products one filter shows. A product whose label was printed stays on the "Need a new label" list, marked as
 * printed, for a day (and for the rest of this visit), so it does not vanish the moment the label comes out. Every
 * printed product can always be found under "Printed labels", newest first.
 */
export function labelList<T extends Labelled & { id: string; barcode?: string }>(products: readonly T[], filter: LabelFilter, stay: ReadonlySet<string> = new Set(), now = Date.now()): T[] {
  if (filter === "all") return [...products];
  if (filter === "missing") return products.filter((p) => !p.barcode);
  if (filter === "printed") return products.filter((p) => labelStatus(p) === "printed").sort((a, b) => (b.label_printed_at ?? 0) - (a.label_printed_at ?? 0));
  return products.filter((p) => labelStatus(p) !== "printed" || stay.has(p.id) || (p.label_printed_at != null && now - p.label_printed_at < KEEP_PRINTED_MS));
}
