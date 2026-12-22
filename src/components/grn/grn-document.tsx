import { useStore } from "@/lib/store";
import { grnLabel, lineValue, linePieces, pieceCost, type GoodsReceipt } from "@/lib/grn";

/** Paper copy of a GRN; only shown when printing. */
export function GrnDocument({ grn }: { grn: GoodsReceipt }) {
  const { store, profiles, products } = useStore();
  const money = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });
  const linesTotal = grn.lines.reduce((n, l) => n + lineValue(l), 0);
  const facts: [string, string | undefined][] = [
    ["Supplier", grn.supplier], ["Received", new Date(grn.received_at).toLocaleDateString()],
    ["Supplier invoice no.", grn.invoice_no], ["Supplier receipt no.", grn.supplier_receipt_no],
    ["Order no.", grn.order_no], ["Status", grn.status.toUpperCase()],
  ];
  const cell = "border border-black px-1 py-0.5";
  return (
    <div id="grn-doc" className="hidden print:block text-black bg-white text-[11px]">
      <div className="flex justify-between border-b-2 border-black pb-2">
        <div><p className="text-lg font-bold">{store?.name}</p>{store?.tin_number && <p>TIN {store.tin_number}</p>}{store?.vrn_number && <p>VRN {store.vrn_number}</p>}</div>
        <div className="text-right"><p className="font-bold">GOODS RECEIVED NOTE</p><p className="text-xl font-mono font-bold">{grnLabel(grn)}</p></div>
      </div>
      <div className="grid grid-cols-2 gap-x-6 py-2">{facts.filter(([, v]) => v).map(([k, v]) => <p key={k}><b>{k}:</b> {v}</p>)}</div>
      <table className="w-full border-collapse">
        <thead><tr>{["#", "Item / barcode", "Expiry", "Packs", "Pieces", "Cost per piece", "Amount (TZS)"].map((h) => <th key={h} className={`${cell} text-left`}>{h}</th>)}</tr></thead>
        <tbody>{grn.lines.map((l, i) => <tr key={l.id} className="break-inside-avoid">
          <td className={cell}>{i + 1}</td><td className={cell}>{l.name}<div className="font-mono">{products.find((p) => p.id === l.item_id)?.barcode}</div></td>
          <td className={cell}>{l.expiry_date ?? "-"}</td><td className={`${cell} text-right`}>{l.packs} × {l.pack_size}</td><td className={`${cell} text-right`}>{linePieces(l)}</td>
          <td className={`${cell} text-right`}>{money(pieceCost(l))}</td><td className={`${cell} text-right`}>{money(lineValue(l))}</td>
        </tr>)}</tbody>
      </table>
      <div className="ml-auto w-64 pt-2 text-right">
        <p>{grn.lines.length} items, {grn.lines.reduce((n, l) => n + linePieces(l), 0)} pieces</p>
        <p>Lines total: {money(linesTotal)}</p>
        {!!grn.vat_amount && <p>VAT: {money(grn.vat_amount)}</p>}
        <p className="font-bold text-sm border-t border-black">Total: TZS {money(grn.gross_total ?? linesTotal)}</p>
      </div>
      <div className="grid grid-cols-3 gap-6 mt-12">{[`Received by: ${profiles.find((p) => p.id === grn.created_by)?.full_name ?? grn.created_by_name ?? ""}`, "Checked by", "Supplier / driver"].map((s) => <p key={s} className="border-t border-black pt-1">{s}</p>)}</div>
    </div>
  );
}
