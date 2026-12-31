import { DOC_CSS, esc, money } from "./print-css";
import { wasteTotals, type WasteGroup } from "./wastage";

const CSS = `${DOC_CSS}
.head{text-align:center;margin-bottom:8px}.head .shop{font-size:17px;font-weight:700}.head .title{font-size:14px;font-weight:700;color:#14532d;margin-top:2px}
section{margin-top:14px}
.meta{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid #000;padding:3px 0}
thead th{border-bottom:1px dashed #000;border-top:1px dashed #000}
tfoot td{border-top:1px dashed #000;font-weight:700}
.note{margin-top:6px}.end{margin-top:14px;text-align:center;letter-spacing:1px}`;

const neg = (n: number) => (n ? `-${money(Math.abs(n))}` : "0");
const when = (at: number) => new Date(at).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit", hour12: true }).replace(",", "");

function sheet(g: WasteGroup): string {
  const rows = g.lines.map((l) => `<tr><td>${l.code ? `<span class="mono">${esc(l.code)}</span> - ` : ""}${esc(l.name)}</td><td class="r">${neg(l.pieces)}</td><td class="r">${neg(l.cost)}</td><td class="r">${neg(l.retail)}</td><td>WASTAGE</td><td>${esc(l.reason)}</td><td>${esc(l.by)}</td></tr>`).join("");
  return `<section><div class="meta"><span>Adjust Number: <b>${esc(g.label)}</b></span><span>Adjust Date: <b>${esc(when(g.at))}</b></span></div>
<table><thead><tr><th class="l">Product code &amp; description</th><th class="r">Pcs</th><th class="r">Value @ C.P</th><th class="r">S.P. value</th><th class="l">Adjustment type</th><th class="l">Reason</th><th class="l">Auth. by</th></tr></thead>
<tbody>${rows}</tbody>
<tfoot><tr><td>Total (${g.lines.length} ${g.lines.length === 1 ? "item" : "items"})</td><td class="r">${neg(g.pieces)}</td><td class="r">${neg(g.cost)}</td><td class="r">${neg(g.retail)}</td><td colspan="3"></td></tr></tfoot></table>
<div class="note">Total wastage cost: <b>TZS ${money(g.cost)}</b> &nbsp;·&nbsp; Selling value: TZS ${money(g.retail)}</div></section>`;
}

/**
 * Wastage sheets as a printable report, like a stock-adjustment ("Miscellaneous Issues") sheet: one block per
 * sheet with its number and date, the items at cost and selling value, and a total. Several sheets get a grand total.
 */
export function wasteReportDocument(groups: WasteGroup[], ctx: { storeName?: string; period?: string }): string {
  const t = wasteTotals(groups);
  const grand = groups.length > 1 ? `<section><div class="meta"><span><b>Grand total</b> (${groups.length} sheets, ${t.lines} items)</span><span></span></div><div class="note">Pieces: <b>${neg(t.pieces)}</b> &nbsp;·&nbsp; Total wastage cost: <b>TZS ${money(t.cost)}</b> &nbsp;·&nbsp; Selling value: TZS ${money(t.retail)}</div></section>` : "";
  const title = groups.length === 1 ? groups[0].label : "Wastage report";
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>
<div class="head"><div class="shop">${esc(ctx.storeName)}</div><div class="title">Miscellaneous Issues · Wastage</div>${ctx.period ? `<div>${esc(ctx.period)}</div>` : ""}</div>
${groups.map(sheet).join("")}${grand}
<div class="sign"><p>Recorded by</p><p>Checked by</p><p>Approved by</p></div>
<div class="end">********** End of Report **********</div>
</body></html>`;
}

/** One line per wasted item, for a spreadsheet. */
export function wasteCsv(groups: WasteGroup[]): string {
  const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const head = ["Sheet", "Date", "Code", "Item", "Pieces", "Cost", "Selling value", "Reason", "Recorded by"];
  const lines = groups.flatMap((g) => g.lines.map((l) => [g.label, new Date(g.at).toISOString().slice(0, 16).replace("T", " "), l.code, l.name, l.pieces, l.cost, l.retail, l.reason, l.by]));
  return [head, ...lines].map((r) => r.map(q).join(",")).join("\n");
}
