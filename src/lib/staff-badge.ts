import { code128 } from "./code128";

/** Prints a card-sized badge. The barcode only identifies; approvals still need the PIN. */
export function printBadge(name: string, code: string, shop: string, role: string, photo?: string) {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const bits = code128(code);
  const bars = [...bits.matchAll(/1+/g)].map((r) => `<rect x="${r.index! + 10}" width="${r[0].length}" height="1"/>`).join("");
  const frame = document.body.appendChild(document.createElement("iframe"));
  frame.style.cssText = "position:fixed;width:0;height:0;border:0";
  const w = frame.contentWindow!;
  w.document.write(`<style>@page{margin:4mm}body{margin:0;font-family:Arial,sans-serif;text-align:center}div{width:54mm;height:85mm;border:.4mm solid #000;border-radius:3mm;padding:3mm;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;gap:2mm}img{width:30mm;height:30mm;object-fit:cover;border-radius:2mm}svg{width:100%;height:16mm}</style>
<div><b>${esc(shop)}</b>${photo ? `<img src="${esc(new URL(photo, location.origin).href)}">` : ""}<b>${esc(name)}</b><span style="text-transform:capitalize">${esc(role)}</span><svg viewBox="0 0 ${bits.length + 20} 1" preserveAspectRatio="none">${bars}</svg><span>${esc(code)}</span></div>`);
  w.document.close();
  setTimeout(() => { w.focus(); w.print(); setTimeout(() => frame.remove(), 60_000); }, 700);
}
