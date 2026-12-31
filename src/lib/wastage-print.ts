import { DOC_CSS, esc, money } from "./print-css";
import { wasteSummary, wasteTotals, type WasteGroup } from "./wastage";

const CSS = `${DOC_CSS}
.head{text-align:center;margin-bottom:8px}.head .shop{font-size:17px;font-weight:700}.head .title{font-size:14px;font-weight:700;color:#14532d;margin-top:2px}
section{margin-top:14px}
.meta{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid #000;padding:3px 0}
thead th{border-bottom:1px dashed #000;border-top:1px dashed #000}
tfoot td{border-top:1px dashed #000;font-weight:700}
.note{margin-top:6px}.end{margin-top:14px;text-align:center;letter-spacing:1px}`;

/** What the sheet does to the stock or its value: lost is negative, found is positive (shown with a plus). */
const adj = (n: number) => (n === 0 ? "0" : n < 0 ? `-${money(-n)}` : `+${money(n)}`);
const when = (at: number) => new Date(at).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit", hour12: true }).replace(",", "");
const typeOf = (g: WasteGroup) => (g.kind === "stocktake" ? "STOCK TAKE" : "WASTAGE");
/** For a stock take the cost is a net result: a loss when stock is short, a gain when stock was found. */
const resultOf = (g: WasteGroup) => (g.kind === "wastage" ? `Total wastage cost: <b>TZS ${money(g.cost)}</b>` : g.cost >= 0 ? `Net stock loss: <b>TZS ${money(g.cost)}</b>` : `Net stock gain: <b>TZS ${money(-g.cost)}</b>`);

function sheet(g: WasteGroup): string {
  const take = g.kind === "stocktake";
  const rows = g.lines.map((l) => `<tr><td>${l.code ? `<span class="mono">${esc(l.code)}</span> - ` : ""}${esc(l.name)}</td>${take ? `<td class="r">${l.system ?? ""}</td><td class="r">${l.counted ?? ""}</td>` : ""}<td class="r">${adj(-l.pieces)}</td><td class="r">${adj(-l.cost)}</td><td class="r">${adj(-l.retail)}</td><td>${typeOf(g)}</td><td>${esc(l.reason)}</td><td>${esc(l.by)}</td></tr>`).join("");
  return `<section><div class="meta"><span>Adjust Number: <b>${esc(g.label)}</b></span><span>Adjust Date: <b>${esc(when(g.at))}</b></span></div>
<table><thead><tr><th class="l">Product code &amp; description</th>${take ? `<th class="r">System</th><th class="r">Counted</th>` : ""}<th class="r">Pcs</th><th class="r">Value @ C.P</th><th class="r">S.P. value</th><th class="l">Adjustment type</th><th class="l">Reason</th><th class="l">Auth. by</th></tr></thead>
<tbody>${rows}</tbody>
<tfoot><tr><td>Total (${g.lines.length} ${g.lines.length === 1 ? "item" : "items"})</td>${take ? "<td></td><td></td>" : ""}<td class="r">${adj(-g.pieces)}</td><td class="r">${adj(-g.cost)}</td><td class="r">${adj(-g.retail)}</td><td colspan="3"></td></tr></tfoot></table>
<div class="note">${resultOf(g)} &nbsp;·&nbsp; Selling value: TZS ${money(Math.abs(g.retail))}</div></section>`;
}

const heading = (groups: WasteGroup[]) => {
  const kinds = new Set(groups.map((g) => g.kind));
  return kinds.size > 1 ? "Miscellaneous Issues · Wastage and stock take" : kinds.has("stocktake") ? "Miscellaneous Issues · Stock take adjustments" : "Miscellaneous Issues · Wastage";
};

/**
 * Sheets as a printable report, like a stock-adjustment ("Miscellaneous Issues") sheet: one block per
 * sheet with its number and date, the items at cost and selling value, and a total. Wastage and stock-take
 * sheets can be printed together; several sheets get a grand total, and a mix shows each kind and the net loss.
 */
export function wasteReportDocument(groups: WasteGroup[], ctx: { storeName?: string; period?: string }): string {
  const t = wasteTotals(groups), sum = wasteSummary(groups);
  const mixed = sum.wastage.sheets > 0 && sum.stocktake.sheets > 0;
  const detail = mixed
    ? `Wastage cost: <b>TZS ${money(sum.wastage.cost)}</b> &nbsp;·&nbsp; Stock take ${sum.stocktake.cost >= 0 ? "loss" : "gain"}: <b>TZS ${money(Math.abs(sum.stocktake.cost))}</b> &nbsp;·&nbsp; ${sum.loss >= 0 ? "Total loss" : "Net gain"}: <b>TZS ${money(Math.abs(sum.loss))}</b> &nbsp;·&nbsp; Selling value: TZS ${money(Math.abs(sum.lossRetail))}`
    : `Pieces: <b>${adj(-t.pieces)}</b> &nbsp;·&nbsp; ${groups[0]?.kind === "stocktake" ? (t.cost >= 0 ? "Net stock loss" : "Net stock gain") : "Total wastage cost"}: <b>TZS ${money(Math.abs(t.cost))}</b> &nbsp;·&nbsp; Selling value: TZS ${money(Math.abs(t.retail))}`;
  const grand = groups.length > 1 ? `<section><div class="meta"><span><b>Grand total</b> (${groups.length} sheets, ${t.lines} items)</span><span></span></div><div class="note">${detail}</div></section>` : "";
  const title = groups.length === 1 ? groups[0].label : mixed ? "Wastage and stock take report" : groups[0]?.kind === "stocktake" ? "Stock take report" : "Wastage report";
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>
<div class="head"><div class="shop">${esc(ctx.storeName)}</div><div class="title">${heading(groups)}</div>${ctx.period ? `<div>${esc(ctx.period)}</div>` : ""}</div>
${groups.map(sheet).join("")}${grand}
<div class="sign"><p>Recorded by</p><p>Checked by</p><p>Approved by</p></div>
<div class="end">********** End of Report **********</div>
</body></html>`;
}

/** One line per item, for a spreadsheet. Pieces, cost and selling value are what was lost, so stock found in a stock take is negative. */
export function wasteCsv(groups: WasteGroup[]): string {
  const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const head = ["Sheet", "Type", "Date", "Code", "Item", "System", "Counted", "Pieces", "Cost", "Selling value", "Reason", "Recorded by"];
  const lines = groups.flatMap((g) => g.lines.map((l) => [g.label, typeOf(g), new Date(g.at).toISOString().slice(0, 16).replace("T", " "), l.code, l.name, l.system ?? "", l.counted ?? "", l.pieces, l.cost, l.retail, l.reason, l.by]));
  return [head, ...lines].map((r) => r.map(q).join(",")).join("\n");
}
