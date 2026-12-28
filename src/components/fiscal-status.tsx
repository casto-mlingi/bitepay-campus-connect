import { CheckCircle2, CircleAlert, PlugZap } from "lucide-react";
import { Link } from "@tanstack/react-router";

/**
 * Where the store stands for TRA: TIN, VAT registration (VRN) and the fiscal
 * device link. BitePay does not send receipts to TRA yet, so it says so plainly:
 * until it is connected, the store keeps issuing fiscal receipts on its EFD/VFD.
 */
export function FiscalStatus({ tin, vrn, mode = "inclusive" }: { tin: string; vrn: string; mode?: "none" | "inclusive" | "exclusive" }) {
  const items = [
    { ok: !!tin.trim(), title: "TIN", text: tin.trim() ? tin.trim() : "Add your TIN above." },
    { ok: !!vrn.trim(), title: "VAT registration (VRN)", text: !vrn.trim() ? "No VRN: no VAT is counted or claimed. Add it if the business is VAT registered." : mode === "none" ? "VAT is switched off: sales carry no VAT." : mode === "exclusive" ? "VAT 18% is added at the till on standard items." : "VAT 18% is included in your prices and shown on the VAT report." },
  ];
  return (
    <div className="rounded-xl border p-4 text-sm space-y-3">
      <p className="font-semibold">Fiscal receipts (EFD/VFD)</p>
      <ul className="grid gap-2">
        {items.map((i) => (
          <li key={i.title} className="flex items-start gap-2">
            {i.ok ? <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" /> : <CircleAlert className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />}
            <span className="min-w-0 break-words"><b>{i.title}:</b> {i.text}</span>
          </li>
        ))}
        <li className="flex items-start gap-2">
          <PlugZap className="w-4 h-4 mt-0.5 shrink-0 text-muted-foreground" />
          <span><b>Fiscal device link:</b> Add your EFD in <b>Settings → Fiscal machines</b>. Until a machine answers with a receipt number, BitePay does not call a sale fiscal, so keep issuing fiscal receipts on your EFD or VFD.</span>
        </li>
      </ul>
      <p className="text-xs text-muted-foreground">Set the TRA tax code of each item in <Link to="/inventory" search={{ tab: "menu", production: "recipes", pots: "active" }} className="underline">Inventory</Link> (A = standard 18%). See the monthly <Link to="/finance" hash="vat" className="underline">VAT report</Link> in Finance → Reports.</p>
    </div>
  );
}
