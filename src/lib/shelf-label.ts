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
  promo: ".head,.code{display:none}.price{font-size:var(--big);flex:1;display:flex;align-items:center;justify-content:center;gap:1mm}svg{flex:0 0 25%}",
  compact: ".head{display:none}",
  sticker: ".head,.price{display:none}",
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

export function labelHtml(items: LabelItem[], size: LabelSize, shop: string, logo?: string, template: Template = "standard") {
  void size; // only sizes the on-screen preview
  const label = (i: LabelItem) => `<div class="l"><div class="head">${logo ? `<div class="logo"></div>` : ""}<div class="shop">${esc(shop)}</div></div>
<div class="name">${esc(i.name)}</div><div class="price"><small>TSh</small> ${i.price.toLocaleString("en-US")}</div>${bars(i.barcode)}<div class="code">${esc(i.barcode)}</div></div>`;
  return `<!doctype html><meta charset="utf-8"><title>Shelf labels</title><style>
@page{margin:0}:root{--u:min(100vh,75vw)}*{box-sizing:border-box;margin:0}body{font-family:"Arial Narrow",Arial,sans-serif;font-weight:700;color:#000}
.l{--big:min(40vh,19vw);width:calc(100vw - 3mm);height:calc(100vh - 3mm);margin:1.5mm auto;padding:1mm;display:flex;flex-direction:column;text-align:center;overflow:hidden;border:.4mm solid #000;border-radius:2mm}
.l:not(:last-child){break-after:page}.head{display:flex;height:22%;border-bottom:.4mm solid #000;align-items:center}.logo{width:34%;height:100%;border-right:.4mm solid #000;padding:.5mm}.logo{background:url("${esc(logo ?? "")}") center/contain no-repeat content-box;filter:grayscale(1);print-color-adjust:exact;-webkit-print-color-adjust:exact}
.shop{flex:1;font-size:calc(var(--u) * .09);white-space:nowrap;overflow:hidden;text-transform:uppercase}.name{font-size:calc(var(--u) * .11);line-height:1.1;max-height:2.2em;overflow:hidden;text-transform:uppercase}
.price{font-size:min(24vh,18vw);line-height:1;font-weight:900;white-space:nowrap}.price small{font-size:55%}svg{flex:1;min-height:0;max-height:35vh;width:100%;margin:auto 0}.code{font-size:calc(var(--u) * .08);letter-spacing:.3mm}${STYLES[template]}
</style>${items.map((i) => label(i).repeat(i.copies)).join("")}`;
}
