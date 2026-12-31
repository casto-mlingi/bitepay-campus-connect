import { grnLabel, lineValue, linePieces, pieceCost, type GoodsReceipt } from "./grn";
import { DOC_CSS, esc, money } from "./print-css";

export type GrnPrintContext = {
  storeName?: string; tin?: string; vrn?: string;
  /** Barcode per item id, and the name of whoever saved the receipt. */
  barcodes: ReadonlyMap<string, string | undefined>;
  receivedBy?: string;
};

const CSS = `${DOC_CSS}
.top{display:flex;justify-content:space-between;gap:16px;border-bottom:2px solid #000;padding-bottom:6px}
.shop{font-size:18px;font-weight:700}
.doc{text-align:right}.doc .no{font-size:20px;font-weight:700;font-family:Consolas,"Courier New",monospace}
.facts{padding:8px 0}
table.lines th,table.lines td{border:1px solid #000}
.totals{margin:8px 0 0 auto;width:230px;text-align:right}
.totals .grand{border-top:1px solid #000;font-weight:700;font-size:13px}`;

/**
 * A whole GRN as one printable page. Printed on its own (not by hiding the app), so there are no blank pages,
 * and a long receipt simply continues on the next page with its header row repeated.
 */
export function grnPrintDocument(grn: GoodsReceipt, ctx: GrnPrintContext): string {
  const linesTotal = grn.lines.reduce((n, l) => n + lineValue(l), 0);
  const facts: [string, string | undefined][] = [
    ["Supplier", grn.supplier], ["Received", new Date(grn.received_at).toLocaleDateString()],
    ["Supplier invoice no.", grn.invoice_no], ["Supplier receipt no.", grn.supplier_receipt_no],
    ["Order no.", grn.order_no], ["Status", grn.status.toUpperCase()],
  ];
  const heads = ["#", "Item / barcode", "Expiry", "Packs", "Pieces", "Cost per piece", "Amount (TZS)"];
  const rows = grn.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.name)}<div class="mono">${esc(ctx.barcodes.get(l.item_id) ?? "")}</div></td><td>${esc(l.expiry_date ?? "-")}</td><td class="r">${l.packs} × ${l.pack_size}</td><td class="r">${linePieces(l)}</td><td class="r">${money(pieceCost(l))}</td><td class="r">${money(lineValue(l))}</td></tr>`).join("");
  const pieces = grn.lines.reduce((n, l) => n + linePieces(l), 0);
  const label = grnLabel(grn);
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(label)}</title><style>${CSS}</style></head><body>
<div class="top"><div><div class="shop">${esc(ctx.storeName)}</div>${ctx.tin ? `<div>TIN ${esc(ctx.tin)}</div>` : ""}${ctx.vrn ? `<div>VRN ${esc(ctx.vrn)}</div>` : ""}</div>
<div class="doc"><div class="b">GOODS RECEIVED NOTE</div><div class="no">${esc(label)}</div></div></div>
<div class="grid facts">${facts.filter(([, v]) => v).map(([k, v]) => `<div><b>${esc(k)}:</b> ${esc(v)}</div>`).join("")}</div>
<table class="lines"><thead><tr>${heads.map((h) => `<th class="l">${h}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>
<div class="totals"><div>${grn.lines.length} items, ${pieces} pieces</div><div>Lines total: ${money(linesTotal)}</div>${grn.vat_amount ? `<div>VAT: ${money(grn.vat_amount)}</div>` : ""}<div class="grand">Total: TZS ${money(grn.gross_total ?? linesTotal)}</div></div>
<div class="sign"><p>Received by: ${esc(ctx.receivedBy ?? "")}</p><p>Checked by</p><p>Supplier / driver</p></div>
</body></html>`;
}
