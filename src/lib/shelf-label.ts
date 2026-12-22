import { code128 } from "./code128";

export type LabelItem = { name: string; price: number; barcode: string; copies: number };
export type LabelSize = { width: number; height: number };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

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

export function labelHtml(items: LabelItem[], size: LabelSize, shop: string, logo?: string) {
  const { width: w, height: h } = size;
  const label = (i: LabelItem) => `<div class="l"><div class="head">${logo ? `<div class="logo"><img src="${esc(logo)}"></div>` : ""}<div class="shop">${esc(shop)}</div></div>
<div class="name">${esc(i.name)}</div><div class="price"><small>TSh</small> ${i.price.toLocaleString("en-US")}</div>${bars(i.barcode)}<div class="code">${esc(i.barcode)}</div></div>`;
  return `<!doctype html><meta charset="utf-8"><title>Shelf labels</title><style>
@page{size:${w}mm ${h}mm;margin:0}*{box-sizing:border-box;margin:0}body{font-family:"Arial Narrow",Arial,sans-serif;font-weight:700;color:#000}
.l{width:${w}mm;height:${h - 0.5}mm;padding:1mm;display:flex;flex-direction:column;text-align:center;overflow:hidden;break-after:page;border:.4mm solid #000;border-radius:2mm}
.head{display:flex;height:22%;border-bottom:.4mm solid #000;align-items:center}.logo{width:34%;height:100%;border-right:.4mm solid #000;padding:.5mm}.logo img{width:100%;height:100%;object-fit:contain;filter:grayscale(1)}
.shop{flex:1;font-size:${h * 0.09}mm;white-space:nowrap;overflow:hidden;text-transform:uppercase}.name{font-size:${h * 0.085}mm;line-height:1.1;max-height:2.2em;overflow:hidden;text-transform:uppercase}
.price{font-size:${Math.min(h * 0.24, w * 0.15)}mm;line-height:1;font-weight:900;white-space:nowrap}.price small{font-size:55%}svg{flex:1;min-height:0;width:100%}.code{font-size:${h * 0.07}mm;letter-spacing:.3mm}
</style>${items.map((i) => label(i).repeat(i.copies)).join("")}`;
}
