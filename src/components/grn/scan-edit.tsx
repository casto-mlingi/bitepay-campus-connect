import { useState } from "react";
import { useStore, type Product } from "@/lib/store";
import { useHardwareScanner } from "@/lib/use-hardware-scanner";
import { scanBeep, scanErrorBeep } from "@/lib/scan-feedback";
import { BarcodeScannerModal } from "@/components/barcode-scanner-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const FIELDS = [["name", "Name"], ["barcode", "Barcode"], ["sku", "SKU"], ["category", "Category"], ["price", "Selling price (TZS)"], ["pack_size", "Pieces per pack"], ["qty", "Counted quantity"]] as const;
type Form = Record<(typeof FIELDS)[number][0], string>;

/** Scan an item, change what is wrong, save once. */
export function ScanEdit() {
  const { products, store, hasStaffRole, can, availablePlates, updateProduct, adjustStock } = useStore();
  const [code, setCode] = useState(""), [item, setItem] = useState<Product | null>(null), [f, setF] = useState<Form | null>(null);
  const [camera, setCamera] = useState(false), [msg, setMsg] = useState("");
  const allowed = hasStaffRole("supervisor") && can("inventory.edit");
  const mine = products.filter((p) => p.store_id === store?.id && !p.archived_at);
  const find = (raw: string) => {
    const c = raw.trim().toLowerCase();
    if (!c) return;
    const p = mine.find((x) => x.barcode?.toLowerCase() === c || x.sku?.toLowerCase() === c || x.name.toLowerCase() === c);
    setCamera(false); setCode("");
    if (!p) { scanErrorBeep(); setItem(null); setMsg(`No item found for ${raw}`); return; }
    scanBeep(); setMsg(""); setItem(p);
    setF({ name: p.name, barcode: p.barcode ?? "", sku: p.sku ?? "", category: p.category, price: String(p.price), pack_size: String(p.pack_size ?? ""), qty: String(availablePlates(p.id) ?? 0) });
  };
  useHardwareScanner(find, allowed && !camera);
  if (!allowed) return null;

  const save = () => {
    if (!item || !f) return;
    const price = Number(f.price), qty = Number(f.qty), barcode = f.barcode.trim();
    if (!f.name.trim() || !Number.isSafeInteger(price) || price <= 0 || !Number.isSafeInteger(qty) || qty < 0) { setMsg("Check the name, price and quantity"); return; }
    if (barcode && mine.some((p) => p.id !== item.id && (p.barcode === barcode || p.sku === barcode))) { setMsg("Another item already uses this barcode"); return; }
    if (!window.confirm(`Save changes to ${item.name}?`)) return;
    updateProduct(item.id, { name: f.name.trim(), barcode: barcode || undefined, sku: f.sku.trim() || undefined, category: f.category.trim(), price, pack_size: Number(f.pack_size) || undefined });
    if (qty !== (availablePlates(item.id) ?? 0)) {
      const res = adjustStock([{ productId: item.id, counted: qty }], "Stock take correction");
      if (!res.ok) { setMsg(res.reason); return; }
    }
    setMsg(`${f.name} saved`); setItem(null); setF(null);
  };

  return (
    <div className="mt-4 border rounded-xl p-3 space-y-2">
      <h3 className="font-semibold">Scan and edit item</h3>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); find(code); }}>
        <Input placeholder="Scan, or type barcode, SKU or full name" value={code} onChange={(e) => setCode(e.target.value)} />
        <Button type="submit" variant="outline">Find</Button>
        <Button type="button" variant="outline" onClick={() => setCamera(true)}>Camera</Button>
      </form>
      {item && f && <div className="grid sm:grid-cols-2 gap-2">
        {FIELDS.map(([k, label]) => <label key={k} className="text-xs">{label}<Input className="h-10 text-sm" inputMode={["price", "pack_size", "qty"].includes(k) ? "numeric" : "text"} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>)}
        <div className="flex items-end gap-2"><Button className="flex-1" onClick={save}>Save</Button><Button variant="outline" onClick={() => { setItem(null); setF(null); }}>Cancel</Button></div>
      </div>}
      {msg && <p role="status" className="text-sm">{msg}</p>}
      {camera && <BarcodeScannerModal title="Scan item" onClose={() => setCamera(false)} onScan={find} />}
    </div>
  );
}
