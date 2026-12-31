/**
 * Shared base for printed office documents (A4). The page margin comes from @page and the body adds its own
 * side padding, so letters are never cut at the edge even when a print dialog or a printer driver ignores @page.
 */
export const DOC_CSS = `@page{size:A4;margin:12mm 12mm}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#fff}
body{padding:0 5mm;font:11px/1.35 Arial,Helvetica,sans-serif;color:#000;-webkit-print-color-adjust:exact;print-color-adjust:exact}
table{width:100%;border-collapse:collapse}
thead{display:table-header-group}
tr,td,th{break-inside:avoid;page-break-inside:avoid}
th,td{padding:2px 4px;vertical-align:top}
.r{text-align:right}.l{text-align:left}.c{text-align:center}.mono{font-family:Consolas,"Courier New",monospace}.b{font-weight:700}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:1px 24px}
.sign{display:grid;grid-template-columns:1fr 1fr 1fr;gap:24px;margin-top:36px}
.sign p{border-top:1px solid #000;padding-top:3px;margin:0;break-inside:avoid}`;

export const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const money = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
