import { squarePhoto } from "@/components/bulk-photos";
import { ScanEdit } from "./scan-edit";
import { StockCount } from "./stock-count";
import { ShelfLabels } from "./shelf-labels";
import { PriceCalc } from "./price-calc";
import { grnPrintDocument } from "@/lib/grn-print";
import { printHtml } from "@/lib/print-frame";
import { ExpiryPanel } from "./expiry-panel";
import { defaultExpiry } from "@/lib/expiry";
import { WastagePanel } from "./wastage-panel";
import { uploadImage } from "@/lib/images.functions";
import { useMemo, useState } from "react";
import { AlertTriangle, ArrowDown, Camera, ArrowUp, CheckCircle2, FileSpreadsheet, PackagePlus, Printer, RotateCcw, ScanLine, Search, Trash2, Undo2 } from "lucide-react";
import { useStore, formatTZS, type GoodsReceipt, type GrnLine, type Product } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Paged } from "@/components/paged";
import { BarcodeScannerModal } from "@/components/barcode-scanner-modal";
import { useHardwareScanner } from "@/lib/use-hardware-scanner";
import { scanBeep, scanErrorBeep } from "@/lib/scan-feedback";
import { isRetail } from "@/lib/business-rules";
import { PACK_UNITS } from "@/lib/pack-units";
import { grnTotals, grnVariance, lineValue, linePieces, pieceCost, postBlock, markupMargin, priceChange, remainingByItem, grnLabel, nextGrnNo, prefillPackPrice, type PaidFrom, type VatMode } from "@/lib/grn";
import { Modal } from "@/components/ui/modal";
import { ReturnedGoods } from "@/components/grn/returned-goods";
import { openCases } from "@/lib/return-cases";

/**
 * Suppliers & GRN (Inventory tab): receive supplier goods without a PO.
 * Drafts save without touching stock or money; posting is final and can only
 * be undone by a return to supplier or a reversal (manager PIN + reason).
 */
type Section = "receive" | "received" | "returned" | "prices" | "labels";

export function GrnPanel() {
  const { can, goodsReceipts, returnCases, returnRecords } = useStore();
  const waitingReturns = openCases(returnCases, returnRecords).length;
  const [section, setSection] = useState<Section>("receive");
  const [editing, setEditing] = useState<GoodsReceipt | null>(null);
  const pending = goodsReceipts.reduce((n, g) => n + (g.price_requests ?? []).filter((r) => r.status === "pending").length, 0);
  const sections: [Section, string][] = [["receive", "Receive goods"], ["received", "Received goods"], ["returned", `Returned goods${waitingReturns ? ` (${waitingReturns})` : ""}`], ["labels", "Shelf labels"], ...(can("grn.approve") ? [["prices", `Price approvals${pending ? ` (${pending})` : ""}`] as [Section, string]] : [])];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {sections.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setSection(k)} className={`h-11 px-4 rounded-full text-sm font-semibold border ${section === k ? "bg-foreground text-background border-foreground" : "bg-surface border-border"}`}>{label}</button>
        ))}
      </div>
      {section === "receive" && <GrnForm key={editing?.id ?? "new"} initial={editing} onDone={() => { setEditing(null); setSection("received"); }} />}
      {section === "received" && <><ExpiryPanel />
      <ScanEdit />
      <StockCount />
      <WastagePanel />
      <GrnList onContinue={(g) => { setEditing(g); setSection("receive"); }} /></>}
      {section === "returned" && <ReturnedGoods />}
      {section === "prices" && <PriceApprovals />}
      {section === "labels" && <ShelfLabels />}
    </div>
  );
}

const newId = () => crypto.randomUUID();
const today = () => new Date(new Date().toDateString()).getTime();
const fmtQty = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 3 });
const fmtCost = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** Money box that keeps exactly what is typed ("12." and "12.5" survive) and allows up to 2 decimals (cents). */
function CentsInput({ value, onValue, label, className }: { value: number; onValue: (n: number) => void; label: string; className?: string }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <Input aria-label={label} inputMode="decimal" className={className} value={text ?? String(value)}
      onFocus={(e) => { setText(String(value)); e.target.select(); }}
      onBlur={() => setText(null)}
      onChange={(e) => {
        const [whole, ...rest] = e.target.value.replace(/,/g, "").replace(/[^\d.]/g, "").split(".");
        const clean = rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole;
        setText(clean);
        onValue(Math.max(0, Number(clean) || 0));
      }} />
  );
}
const dateInput = (ms?: number) => (ms ? new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 10) : "");
const fromDateInput = (v: string) => (v ? new Date(`${v}T00:00:00`).getTime() : undefined);
const box = "bg-surface border rounded-2xl p-4";
const lbl = "text-xs font-semibold text-muted-foreground";

/** Purchase price history of one item: newest first (date, supplier, cost per piece). */
function PriceHistory({ itemId }: { itemId: string }) {
  const { purchases } = useStore();
  const rows = useMemo(() => purchases.filter((p) => (p.product_id ?? p.raw_id) === itemId && !p.vat_line && !p.return_id && p.qty > 0).sort((a, b) => b.date - a.date).slice(0, 8), [purchases, itemId]);
  if (!rows.length) return <p className="text-xs text-muted-foreground">No earlier purchases.</p>;
  return (
    <table className="text-xs w-full max-w-md"><tbody>{rows.map((p) => (
      <tr key={p.id}><td className="pr-3 py-0.5">{new Date(p.date).toLocaleDateString()}</td><td className="pr-3">{p.supplier}</td><td className="pr-3 text-right font-mono">{fmtQty(p.qty)} pcs</td><td className="text-right font-mono">{fmtCost(p.total_cost / p.qty)}/pc</td></tr>
    ))}</tbody></table>
  );
}

/** Last received cost per piece of each item (newest positive receipt row). */
function useLastCosts() {
  const { purchases } = useStore();
  return useMemo(() => {
    const m = new Map<string, { cost: number; date: number; supplier: string }>();
    for (const p of [...purchases].sort((a, b) => b.date - a.date)) {
      if (p.vat_line || p.qty <= 0 || p.return_id) continue;
      const id = p.product_id ?? p.raw_id;
      if (id && !m.has(id)) m.set(id, { cost: p.total_cost / p.qty, date: p.date, supplier: p.supplier });
    }
    return m;
  }, [purchases]);
}

type Item = { id: string; name: string; barcode?: string; sku?: string; price?: number; pack_unit?: string; pack_size?: number; kind: "product" | "raw"; unit?: string };

function GrnForm({ initial, onDone }: { initial: GoodsReceipt | null; onDone: () => void }) {
  const { store, currentUser, products, rawMaterials, vendors, goodsReceipts, purchases, activeShift, profiles, can, availablePlates, saveGoodsReceiptDraft, postGoodsReceipt, checkApproverPin, saveVendor } = useStore();
  const retail = isRetail(store?.business_type);
  const lastCosts = useLastCosts();
  const defaultVat: VatMode = store?.grn_vat_inclusive ? "inclusive" : "exclusive";
  const [g, setG] = useState<GoodsReceipt>(() => initial ?? {
    id: newId(), store_id: store?.id ?? "", status: "draft", supplier: "", invoice_no: "", received_at: today(), vat_mode: defaultVat, paid_from: "credit",
    lines: [], created_by: currentUser?.id ?? "", created_by_name: currentUser?.full_name ?? "", created_at: Date.now(), updated_at: Date.now(),
  });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [q, setQ] = useState("");
  const [scanOpen, setScanOpen] = useState(false);
  const [quickAdd, setQuickAdd] = useState<{ barcode: string } | null>(null);
  const [approving, setApproving] = useState(false);
  const set = (patch: Partial<GoodsReceipt>) => setG((cur) => ({ ...cur, ...patch, ...(patch.lines || "invoice_total" in patch || patch.vat_mode ? { override_by: undefined, override_reason: undefined } : {}) }));

  const items: Item[] = useMemo(() => [
    ...products.filter((p) => !p.archived_at).map((p) => ({ id: p.id, name: p.name, barcode: p.barcode, sku: p.sku, price: p.price, pack_unit: p.pack_unit, pack_size: p.pack_size, kind: "product" as const, unit: p.unit })),
    ...(retail ? [] : rawMaterials.filter((r) => !r.converted_product_id).map((r) => ({ id: r.id, name: r.name, pack_unit: r.pack_unit, pack_size: r.pack_size, kind: "raw" as const, unit: r.unit }))),
  ], [products, rawMaterials, retail]);
  const byCode = useMemo(() => { const m = new Map<string, Item>(); for (const i of items) { if (i.barcode) m.set(i.barcode.trim().toLowerCase(), i); if (i.sku) m.set(i.sku.trim().toLowerCase(), i); } return m; }, [items]);
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return items.filter((i) => i.name.toLowerCase().includes(s) || i.barcode === q.trim() || i.sku?.toLowerCase() === s).slice(0, 12);
  }, [items, q]);

  /** Last pack used for this item from this supplier (else the item's own pack). */
  const lastPack = (item: Item) => {
    const key = g.vendor_id ?? g.supplier.trim().toLowerCase();
    for (const r of goodsReceipts) {
      if ((r.vendor_id ?? r.supplier.trim().toLowerCase()) !== key) continue;
      const l = r.lines.find((x) => x.item_id === item.id);
      if (l) return { pack_size: l.pack_size, pack_unit: l.pack_unit, pack_price: l.pack_price };
    }
    return { pack_size: item.pack_size && item.pack_size > 1 ? item.pack_size : 1, pack_unit: item.pack_unit, pack_price: 0 };
  };
  const addItem = (item: Item) => {
    const existing = g.lines.find((l) => l.item_id === item.id);
    if (existing) set({ lines: g.lines.map((l) => (l.id === existing.id ? { ...l, packs: l.packs + 1 } : l)) });
    else { const p = lastPack(item); const last = lastCosts.get(item.id); if (last) p.pack_price = prefillPackPrice(last.cost, p.pack_size, g.vat_mode, !!store?.vrn_number?.trim()); set({ lines: [...g.lines, { id: newId().slice(0, 8), item_id: item.id, expiry_date: defaultExpiry(item.id, products.find((p) => p.id === item.id)?.category ?? "", goodsReceipts), name: item.name, packs: 1, pack_size: p.pack_size, pack_unit: p.pack_unit, pack_price: p.pack_price, discount: 0 }] }); }
    setQ("");
  };
  const [added, setAdded] = useState("");
  const scan = (raw: string) => {
    const code = raw.trim().toLowerCase();
    const hit = byCode.get(code);
    if (hit) { addItem(hit); scanBeep(); setAdded(`Added: ${hit.name}`); return; }
    scanErrorBeep();
    setQuickAdd({ barcode: raw.trim() });
  };
  useHardwareScanner((code) => scan(code), !scanOpen && !quickAdd && !approving);
  const setLine = (id: string, patch: Partial<GrnLine>) => set({ lines: g.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) });

  const totals = grnTotals(g.lines, g.vat_mode);
  const variance = grnVariance(g, totals);
  const legacy = purchases;
  const block = postBlock(g, { others: goodsReceipts, legacy, hasActiveShift: !!activeShift, alreadyPosted: false });
  const approvers = profiles.filter((p) => p.role === "staff" && !p.disabled && (p.memberships?.some((m) => m.store_id === store?.id && (m.staff_role === "owner" || m.staff_role === "supervisor")) || (p.store_id === store?.id && (p.staff_role === "owner" || p.staff_role === "supervisor"))));
  const claimsVat = !!store?.vrn_number?.trim();

  const chooseSupplier = (value: string) => {
    const v = vendors.find((x) => x.id === value);
    if (v) set({ vendor_id: v.id, supplier: v.name, terms_days: v.terms_days });
    else set({ vendor_id: undefined, supplier: "" });
  };
  const saveDraft = () => {
    let row = g;
    if (!g.vendor_id && g.supplier.trim()) { const v = saveVendor({ name: g.supplier.trim(), terms_days: g.terms_days ?? 0 }); if (v) row = { ...g, vendor_id: v.id }; }
    const r = saveGoodsReceiptDraft(row);
    setG(row);
    setMsg(r.ok ? { ok: true, text: "Draft saved — stock and money not changed yet." } : { ok: false, text: r.reason ?? "Could not save" });
  };
  const post = () => {
    if (block) { setMsg({ ok: false, text: block }); return; }
    if (!window.confirm(`Post GRN ${g.invoice_no} from ${g.supplier} for ${formatTZS(totals.gross)}? Stock and the supplier bill will be recorded and the GRN can no longer be edited.`)) return;
    let row = g;
    if (!g.vendor_id && g.supplier.trim()) { const v = saveVendor({ name: g.supplier.trim(), terms_days: g.terms_days ?? 0 }); if (v) row = { ...g, vendor_id: v.id }; }
    const r = postGoodsReceipt({ ...row, paid_from: "credit" });
    if (!r.ok) { setMsg({ ok: false, text: r.reason ?? "Could not post" }); return; }
    window.alert(`GRN posted.${r.pendingPrices ? ` ${r.pendingPrices} selling price change(s) wait for a supervisor's approval.` : ""}`);
    onDone();
  };

  return (
    <div className="space-y-4">
      {/* 1. Invoice header */}
      <section className={box}>
        <h2 className="font-bold text-lg">Supplier invoice <span className="font-mono text-primary">{grnLabel(initial?.grn_no ? initial : { id: g.id, grn_no: nextGrnNo(goodsReceipts, g.store_id) })}</span></h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-3">
          <label className="text-sm"><div className={lbl}>Supplier *</div>
            <select aria-label="Supplier" className="h-11 w-full rounded-lg border bg-background px-2" value={g.vendor_id ?? ""} onChange={(e) => chooseSupplier(e.target.value)}>
              <option value="">New supplier…</option>
              {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
            {!g.vendor_id && <Input className="mt-2 h-11" placeholder="Supplier name" value={g.supplier} onChange={(e) => set({ supplier: e.target.value })} />}
          </label>
          <label className="text-sm"><div className={lbl}>Supplier receipt no.</div><Input className="h-11" value={g.supplier_receipt_no ?? ""} onChange={(e) => set({ supplier_receipt_no: e.target.value })} /></label>
          <label className="text-sm"><div className={lbl}>Order no. (if any)</div><Input className="h-11" value={g.order_no ?? ""} onChange={(e) => set({ order_no: e.target.value })} /></label>
          <label className="text-sm"><div className={lbl}>Invoice number *</div><Input className="h-11" value={g.invoice_no} onChange={(e) => set({ invoice_no: e.target.value })} placeholder="e.g. INV-0042" /></label>
          <label className="text-sm"><div className={lbl}>Invoice date</div><Input type="date" className="h-11" value={dateInput(g.invoice_date)} onChange={(e) => set({ invoice_date: fromDateInput(e.target.value) })} /></label>
          <label className="text-sm"><div className={lbl}>Received on</div><Input type="date" className="h-11" value={dateInput(g.received_at)} onChange={(e) => set({ received_at: fromDateInput(e.target.value) ?? today() })} /></label>
          <label className="text-sm"><div className={lbl}>Invoice prices</div>
            <select aria-label="Invoice prices" className="h-11 w-full rounded-lg border bg-background px-2" value={g.vat_mode} onChange={(e) => set({ vat_mode: e.target.value as VatMode })}>
              <option value="exclusive">Exclusive of VAT (VAT 18% added)</option>
              <option value="inclusive">Inclusive of VAT</option>
              <option value="none">No VAT on this invoice</option>
            </select>
          </label>
          
          <label className="text-sm"><div className={lbl}>Pay within (days)</div><Input type="number" min={0} className="h-11" value={g.terms_days ?? 0} onChange={(e) => set({ terms_days: Math.max(0, Math.round(Number(e.target.value) || 0)) })} /></label>
          <label className="text-sm"><div className={lbl}>Invoice total (as printed) *</div><Input inputMode="numeric" className="h-11 font-mono" value={g.invoice_total ?? ""} onChange={(e) => { const v = e.target.value.replace(/[^\d]/g, ""); set({ invoice_total: v === "" ? undefined : Number(v) }); }} placeholder="TZS" /></label>
        </div>
        {!claimsVat && g.vat_mode !== "none" && <p className="text-xs text-muted-foreground mt-2">This store has no VRN, so VAT paid is counted as part of the stock cost.</p>}
      </section>

      {/* 2. Items */}
      <section className={box}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-bold text-lg flex-1">Items received</h2>
          <Button type="button" variant="outline" className="h-11" onClick={() => setQuickAdd({ barcode: "" })}><PackagePlus className="w-4 h-4 mr-2" />New item</Button>
        </div>
        <div className="relative mt-3 flex gap-2">
          <Search className="w-4 h-4 absolute left-3 top-3.5 text-muted-foreground" />
          <Input className="pl-9 h-11" placeholder="Find item by name, SKU or barcode" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && q.trim()) { e.preventDefault(); if (byCode.has(q.trim().toLowerCase())) scan(q); else if (matches[0]) addItem(matches[0]); } }} />
          <Button type="button" variant="outline" className="h-11 shrink-0" onClick={() => setScanOpen(true)}><ScanLine className="w-4 h-4 mr-2" />Scan</Button>
          {matches.length > 0 && (
            <ul className="absolute z-20 top-full mt-1 w-full bg-background border rounded-xl shadow-lg max-h-72 overflow-y-auto">
              {matches.map((i) => <li key={i.id}><button type="button" className="w-full text-left px-3 py-2 hover:bg-muted text-sm" onClick={() => addItem(i)}>{i.name}{i.barcode ? <span className="text-muted-foreground"> · {i.barcode}</span> : null}<span className="float-right font-semibold">In stock: {fmtQty((i.kind === "product" ? availablePlates(i.id) : rawMaterials.find((r) => r.id === i.id)?.stock) ?? 0)}</span></button></li>)}
            </ul>
          )}
        </div>

        {g.lines.length === 0 ? <p className="text-sm text-muted-foreground mt-4">Scan or search to add the items on the invoice.</p> : (
          <div className="mt-4 space-y-3">
            {g.lines.map((l) => {
              const prod = products.find((p) => p.id === l.item_id);
              const stock = prod ? availablePlates(prod.id) : rawMaterials.find((r) => r.id === l.item_id)?.stock ?? null;
              const cost = pieceCost(l);
              const last = lastCosts.get(l.item_id);
              const change = priceChange(cost, last?.cost ?? null);
              const sell = l.new_price ?? prod?.price ?? 0;
              const mm = markupMargin(sell, cost);
              const target = store?.retail_markup_percentage;
              const low = target != null && mm.markup != null && mm.markup < target;
              return (
                <div key={l.id} className="border rounded-xl p-3 grid gap-3 md:grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,1fr))_auto] md:items-end">
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{l.name}</div>
                    <div className="text-xs text-muted-foreground">In stock: {stock == null ? "—" : fmtQty(stock)}{last ? ` · Last cost ${fmtCost(last.cost)}/pc (${last.supplier})` : " · First purchase"}</div>
                  </div>
                  <label className="text-sm"><div className={lbl}>Packs received</div><Input inputMode="decimal" className="h-11" value={l.packs} onChange={(e) => setLine(l.id, { packs: Math.max(0, Number(e.target.value) || 0) })} /></label>
                  <label className="text-sm"><div className={lbl}>Pieces per pack</div>
                    <div className="flex gap-1">
                      <Input inputMode="decimal" className="h-11" value={l.pack_size} onChange={(e) => setLine(l.id, { pack_size: Math.max(0, Number(e.target.value) || 0) })} />
                      <select aria-label="Pack unit" className="h-11 rounded-lg border bg-background px-1 text-xs" value={l.pack_unit ?? ""} onChange={(e) => setLine(l.id, { pack_unit: e.target.value || undefined })}>
                        <option value="">pcs</option>{PACK_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                      </select>
                    </div>
                  </label>
                  <label className="text-sm"><div className={lbl}>Price per pack</div><DecimalInput value={l.pack_price} onValue={(v) => setLine(l.id, { pack_price: v })} />{last && <PreviousCost before={prefillPackPrice(last.cost, l.pack_size, g.vat_mode, claimsVat)} now={l.pack_price} />}</label>
                  <label className="text-sm"><div className={lbl}>Discount (TZS)</div><DecimalInput value={l.discount} onValue={(v) => setLine(l.id, { discount: v })} /></label>
                  <label className="text-sm"><div className={lbl}>Expiry date</div><Input type="date" className="h-11" value={l.expiry_date ?? ""} onChange={(e) => setLine(l.id, { expiry_date: e.target.value })} /></label>
                  <button type="button" aria-label={`Remove ${l.name}`} onClick={() => set({ lines: g.lines.filter((x) => x.id !== l.id) })} className="h-11 w-11 rounded-lg border flex items-center justify-center justify-self-end"><Trash2 className="w-4 h-4" /></button>
                  <div className="md:col-span-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm bg-muted/50 rounded-lg px-3 py-2">
                    <span><b className="font-mono">{fmtQty(linePieces(l))}</b> pcs into stock</span>
                    <span>Cost/pc <b className="font-mono">{fmtCost(cost)}</b></span>
                    {change.direction === "up" && <span className="text-destructive font-semibold inline-flex items-center gap-1"><ArrowUp className="w-3.5 h-3.5" />{change.pct!.toFixed(1)}% higher than last time</span>}
                    {change.direction === "down" && <span className="text-success font-semibold inline-flex items-center gap-1"><ArrowDown className="w-3.5 h-3.5" />{Math.abs(change.pct!).toFixed(1)}% lower than last time</span>}
                    <span>Line <b className="font-mono">{formatTZS(lineValue(l))}</b></span>
                    {prod && <>
                      <label className="inline-flex items-center gap-2">Selling price
                        <Input inputMode="numeric" className="h-9 w-28 font-mono" value={l.new_price ?? prod.price} onChange={(e) => { const v = Math.round(Number(e.target.value.replace(/[^\d]/g, "")) || 0); setLine(l.id, { new_price: v && v !== prod.price ? v : undefined }); }} />
                      </label>
                      <PriceCalc cost={cost} price={sell} onPrice={(v) => setLine(l.id, { new_price: v && v !== prod.price ? v : undefined })} />
                      <span className={low ? "text-warning font-semibold" : "text-muted-foreground"}>Markup {mm.markup == null ? "—" : `${mm.markup.toFixed(1)}%`} · Margin {mm.margin == null ? "—" : `${mm.margin.toFixed(1)}%`}{low ? ` (below ${target}% target)` : ""}</span>
                      {l.new_price != null && !can("grn.approve") && <span className="text-xs text-muted-foreground">New price needs a supervisor's approval; the old price stays until then.</span>}
                    </>}
                  </div>
                  <details className="md:col-span-6 text-sm"><summary className="cursor-pointer text-xs font-semibold text-muted-foreground">Purchase price history</summary><div className="mt-1"><PriceHistory itemId={l.item_id} /></div></details>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Totals & reconciliation */}
      <section className={box}>
        <h2 className="font-bold text-lg">Check against the invoice</h2>
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3 text-sm">
          <div><dt className={lbl}>Items total</dt><dd className="font-mono font-bold text-lg">{formatTZS(totals.linesTotal)}</dd></div>
          <div><dt className={lbl}>VAT 18%</dt><dd className="font-mono font-bold text-lg">{formatTZS(totals.vat)}</dd></div>
          <div><dt className={lbl}>To pay</dt><dd className="font-mono font-bold text-lg">{formatTZS(totals.gross)}</dd></div>
          <div><dt className={lbl}>Difference from invoice</dt><dd className={`font-mono font-bold text-lg ${variance === 0 ? "text-success" : "text-destructive"}`}>{g.invoice_total == null ? "—" : formatTZS(variance)}</dd></div>
        </dl>
        {g.invoice_total != null && variance !== 0 && (
          <div className="mt-3 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">
            <div className="font-semibold flex items-center gap-2"><AlertTriangle className="w-4 h-4" />Invoice total and items do not match ({formatTZS(variance)}).</div>
            {g.override_by ? <p className="mt-1">Approved: {g.override_reason}</p> : <>
              <p className="mt-1 text-muted-foreground">Fix the items, or ask a supervisor to approve the difference with their PIN and a reason.</p>
              <Button type="button" variant="outline" className="mt-2 h-10" onClick={() => setApproving(true)}>Supervisor approval</Button>
            </>}
          </div>
        )}
        {msg && <p className={`mt-3 text-sm font-semibold ${msg.ok ? "text-success" : "text-destructive"}`}>{msg.text}</p>}
        <div className="mt-4 flex flex-wrap gap-2 justify-end">
          <Button type="button" variant="outline" className="h-11" onClick={saveDraft}>Save draft</Button>
          <Button type="button" className="h-11" onClick={post} disabled={!!block}><CheckCircle2 className="w-4 h-4 mr-2" />Post GRN</Button>
        </div>
        {block && g.lines.length > 0 && <p className="text-xs text-muted-foreground mt-2 text-right">{block}</p>}
      </section>

      {added && <p role="status" className="fixed bottom-20 left-1/2 -translate-x-1/2 z-40 rounded-full bg-foreground text-background px-4 py-2 text-sm font-semibold shadow-lg">{added}</p>}
      {scanOpen && <BarcodeScannerModal continuous title="Scan items received" onClose={() => setScanOpen(false)} onScan={(c) => scan(c)} />}
      {quickAdd && <QuickAddDialog barcode={quickAdd.barcode} onClose={() => setQuickAdd(null)} onAdded={(p) => { setQuickAdd(null); addItem({ id: p.id, name: p.name, barcode: p.barcode, price: p.price, pack_unit: p.pack_unit, pack_size: p.pack_size, kind: "product" }); }} />}
      {approving && <PinDialog title="Approve invoice difference" approvers={approvers} needReason onClose={() => setApproving(false)} onConfirm={(approver_id, pin, reason) => {
        const r = checkApproverPin(approver_id, pin);
        if (!r.ok) return r.reason ?? "Not approved";
        setG((cur) => ({ ...cur, override_by: approver_id, override_reason: reason }));
        setApproving(false);
        return null;
      }} />}
    </div>
  );
}

function QuickAddDialog({ barcode, onClose, onAdded }: { barcode: string; onClose: () => void; onAdded: (p: Product) => void }) {
  const { quickAddProduct, store } = useStore();
  const retail = isRetail(store?.business_type);
  const [costText, setCostText] = useState("");
  const [f, setF] = useState({ name: "", barcode, price: "", pack_unit: "", pack_size: "", category: "", department: retail ? "" : "resale" });
  const [err, setErr] = useState("");
  const [photo, setPhoto] = useState<{ preview: string; url?: string; busy: boolean } | null>(null);
  const takePhoto = async (file?: File | null) => {
    if (!file) return;
    try {
      const data = await squarePhoto(file);
      setPhoto({ preview: data, busy: true });
      const { url } = await uploadImage({ data: { dataUrl: data } });
      setPhoto({ preview: data, url, busy: false });
    } catch {
      setPhoto(null);
      setErr("Could not upload the photo. Check the internet, or save the item without it.");
    }
  };
  const save = () => {
    if (photo?.busy) { setErr("Wait for the photo to finish uploading"); return; }
    const price = Math.round(Number(f.price.replace(/[^\d]/g, "")));
    if (!f.name.trim() || !(price > 0)) { setErr("Enter the name and a selling price"); return; }
    const p = quickAddProduct({ name: f.name, price, image: photo?.url, barcode: f.barcode, category: f.category, department: f.department || undefined, pack_unit: (f.pack_unit || undefined) as never, pack_size: Number(f.pack_size) || undefined });
    if (!p) { setErr("Could not add — the barcode may already belong to another item"); return; }
    onAdded(p);
  };
  return (
    <Dialog title="New item" onClose={onClose}>
      {barcode && <p className="text-sm text-muted-foreground">Barcode {barcode} is not in your items yet. Add it now — it starts at zero stock and this GRN brings it in.</p>}
      <div className="grid gap-3 mt-3">
        <div className="flex items-center gap-3">
          <label className="relative size-16 shrink-0 rounded-lg border-2 border-dashed grid place-items-center cursor-pointer overflow-hidden bg-muted text-muted-foreground" title="Photo of the item">
            {photo ? <img src={photo.preview} alt="" className="size-full object-cover" /> : <Camera className="size-6" />}
            {photo?.busy && <span className="absolute inset-0 grid place-items-center bg-black/40 text-white text-[10px]">Uploading…</span>}
            <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void takePhoto(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <span className="text-xs text-muted-foreground">Optional: take a photo of the item. It shows on the till and the online shop.</span>
        </div>
        <Input className="h-11" placeholder="Item name *" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <Input className="h-11" placeholder="Barcode" value={f.barcode} onChange={(e) => setF({ ...f, barcode: e.target.value })} />
        <Input className="h-11" inputMode="decimal" placeholder="Cost per piece (TZS), for markup or margin" value={costText} onChange={(e) => setCostText(e.target.value.replace(/[^\d.]/g, ""))} />
        <div className="flex gap-3"><PriceCalc cost={Number(costText) || 0} price={Number(f.price.replace(/[^\d]/g, "")) || 0} onPrice={(v) => setF((c) => ({ ...c, price: String(v) }))} /></div>
        <Input className="h-11" inputMode="numeric" placeholder="Selling price per piece (TZS) *" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} />
        <div className="grid grid-cols-2 gap-2">
          <select aria-label="Supplier pack" className="h-11 rounded-lg border bg-background px-2" value={f.pack_unit} onChange={(e) => setF({ ...f, pack_unit: e.target.value })}><option value="">No pack</option>{PACK_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}</select>
          <Input className="h-11" inputMode="numeric" placeholder="Pieces per pack" value={f.pack_size} onChange={(e) => setF({ ...f, pack_size: e.target.value })} />
        </div>
        <Input className="h-11" placeholder="Category (e.g. Beverages)" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} />
        <select aria-label="POS section" className="h-11 rounded-lg border bg-background px-2" value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })}>
          {retail && <option value="">No POS section</option>}<option value="resale">Resale</option><option value="drinks">Drinks</option>{!retail && <option value="food">Food</option>}
        </select>
      </div>
      {err && <p className="text-sm text-destructive mt-2">{err}</p>}
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" className="h-11" onClick={onClose}>Cancel</Button><Button className="h-11" onClick={save}>Add item</Button></div>
    </Dialog>
  );
}

function Dialog({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <Modal title={title} onClose={onClose} size="lg">
      {children}
    </Modal>
  );
}

type Approver = { id: string; full_name: string };
function PinDialog({ title, approvers, needReason, onClose, onConfirm, children }: { title: string; approvers: Approver[]; needReason?: boolean; onClose: () => void; onConfirm: (approver_id: string, pin: string, reason: string) => string | null; children?: React.ReactNode }) {
  const [approver, setApprover] = useState(approvers[0]?.id ?? "");
  const [pin, setPin] = useState("");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const confirm = () => {
    if (needReason && !reason.trim()) { setErr("Write the reason"); return; }
    const e = onConfirm(approver, pin, reason.trim());
    if (e) setErr(e);
  };
  return (
    <Dialog title={title} onClose={onClose}>
      {children}
      <div className="grid gap-3 mt-3">
        <select aria-label="Approver" className="h-11 rounded-lg border bg-background px-2" value={approver} onChange={(e) => setApprover(e.target.value)}>
          {approvers.length === 0 && <option value="">No supervisor or owner in this store</option>}
          {approvers.map((a) => <option key={a.id} value={a.id}>{a.full_name}</option>)}
        </select>
        <Input type="password" inputMode="numeric" className="h-11" placeholder="Approver PIN" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} />
        {needReason && <Input className="h-11" placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} />}
      </div>
      {err && <p className="text-sm text-destructive mt-2">{err}</p>}
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" className="h-11" onClick={onClose}>Cancel</Button><Button className="h-11" onClick={confirm}>Approve</Button></div>
    </Dialog>
  );
}

const STATUS_LABEL: Record<GoodsReceipt["status"], string> = { draft: "Draft", posted: "Posted", reversed: "Reversed" };
const STATUS_CLS: Record<GoodsReceipt["status"], string> = { draft: "bg-slate-100 text-slate-700", posted: "bg-emerald-100 text-emerald-700", reversed: "bg-rose-100 text-rose-700" };
const PAID_LABEL: Record<PaidFrom, string> = { bank: "Bank", drawer: "Shift drawer", safe: "Safe", credit: "Pay later" };

function GrnList({ onContinue }: { onContinue: (g: GoodsReceipt) => void }) {
  const { goodsReceipts, deleteGrnDraft, can } = useStore();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"all" | GoodsReceipt["status"]>("all");
  const [open, setOpen] = useState<GoodsReceipt | null>(null);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return goodsReceipts.filter((g) => !g.deleted && (status === "all" || g.status === status) && (!s || grnLabel(g).toLowerCase().includes(s) || g.supplier.toLowerCase().includes(s) || g.invoice_no.toLowerCase().includes(s) || new Date(g.received_at).toLocaleDateString().includes(s)));
  }, [goodsReceipts, q, status]);
  const exportExcel = async () => {
    const XLSX = await import("xlsx");
    const rows = shown.flatMap((g) => g.lines.map((l) => ({ GRN: grnLabel(g), Status: STATUS_LABEL[g.status], Supplier: g.supplier, Invoice: g.invoice_no, Received: new Date(g.received_at).toLocaleDateString(), Item: l.name, Packs: l.packs, "Pieces/pack": l.pack_size, "Pack price": l.pack_price, Discount: l.discount, "Line value": lineValue(l), Payment: PAID_LABEL[g.paid_from], "Invoice total": g.invoice_total ?? "" })));
    const ws = XLSX.utils.json_to_sheet(rows); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "GRN");
    XLSX.writeFile(wb, `grn-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };
  if (open) return <GrnDetail grn={goodsReceipts.find((g) => g.id === open.id) ?? open} onBack={() => setOpen(null)} onContinue={onContinue} />;
  return (
    <section className={box}>
      <div className="flex flex-wrap gap-2 items-center">
        <Input className="h-11 flex-1 min-w-48" placeholder="Search GRN number, supplier, invoice or date" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Status" className="h-11 rounded-lg border bg-background px-2" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="all">All</option><option value="draft">Draft</option><option value="posted">Posted</option><option value="reversed">Reversed</option>
        </select>
        <Button variant="outline" className="h-11" onClick={exportExcel}><FileSpreadsheet className="w-4 h-4 mr-2" />Excel</Button>
      </div>
      {shown.length === 0 ? <p className="text-sm text-muted-foreground mt-4">No goods received yet.</p> : (
        <Paged items={shown}>{(page) => (
          <ul className="divide-y mt-3">
            {page.map((g) => {
              const t = grnTotals(g.lines, g.vat_mode);
              return (
                <li key={g.id} className="flex items-center gap-2">
                  <button type="button" onClick={() => setOpen(g)} className="w-full text-left py-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${STATUS_CLS[g.status]}`}>{STATUS_LABEL[g.status]}</span>
                    <span className="font-semibold flex-1 min-w-40">{grnLabel(g)} · {g.supplier} · {g.invoice_no || "—"}</span>
                    <span className="text-sm text-muted-foreground">{new Date(g.received_at).toLocaleDateString()} · {g.lines.length} item(s) · {PAID_LABEL[g.paid_from]}</span>
                    <span className="font-mono font-bold">{formatTZS(g.gross_total ?? t.gross)}</span>
                    {g.duplicate_suspect && <span className="text-xs font-semibold text-destructive">Possible duplicate invoice</span>}
                    {(g.returns?.length ?? 0) > 0 && g.status === "posted" && <span className="text-xs text-muted-foreground">{g.returns!.length} return(s)</span>}
                  </button>
                  {g.status === "draft" && can("grn.receive") && <Button size="icon" variant="ghost" aria-label={`Delete draft ${grnLabel(g)}`} onClick={() => { if (window.confirm(`Delete draft ${grnLabel(g)}?`)) deleteGrnDraft(g.id); }}><Trash2 className="w-4 h-4 text-destructive" /></Button>}
                </li>
              );
            })}
          </ul>
        )}</Paged>
      )}
    </section>
  );
}

function GrnDetail({ grn, onBack, onContinue }: { grn: GoodsReceipt; onBack: () => void; onContinue: (g: GoodsReceipt) => void }) {
  const { purchases, profiles, store, products, returnGoodsToSupplier, availablePlates, receiveExchange, can } = useStore();
  const [mode, setMode] = useState<null | "return" | "reverse">(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const t = grnTotals(grn.lines, grn.vat_mode);
  const rows = purchases.filter((p) => p.goods_receipt_id === grn.id);
  const left = remainingByItem(rows);
  const approvers = profiles.filter((p) => p.role === "staff" && !p.disabled && (p.memberships?.some((m) => m.store_id === store?.id && (m.staff_role === "owner" || m.staff_role === "supervisor")) || (p.store_id === store?.id && (p.staff_role === "owner" || p.staff_role === "supervisor"))));
  const name = (id?: string) => profiles.find((p) => p.id === id)?.full_name ?? "—";
  return (
    <section className={box} id="grn-print">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Button variant="outline" className="h-10" onClick={onBack}>← Back</Button>
        <span className="flex-1" />
        {grn.status === "draft" && <Button className="h-10" onClick={() => onContinue(grn)}>Continue draft</Button>}
        {grn.status === "posted" && <>
          <Button variant="outline" className="h-10" onClick={() => setMode("return")}><Undo2 className="w-4 h-4 mr-2" />Return to supplier</Button>
          <Button variant="outline" className="h-10 text-destructive" onClick={() => setMode("reverse")}><RotateCcw className="w-4 h-4 mr-2" />Reverse GRN</Button>
        </>}
        <Button variant="outline" className="h-10" onClick={() => printHtml(grnPrintDocument(grn, { storeName: store?.name, tin: store?.tin_number, vrn: store?.vrn_number, barcodes: new Map(products.map((p) => [p.id, p.barcode])), receivedBy: profiles.find((p) => p.id === grn.created_by)?.full_name ?? grn.created_by_name ?? "" }))}><Printer className="w-4 h-4 mr-2" />Print</Button>
      </div>
      <h2 className="font-bold text-xl mt-3">Goods Received Note {grnLabel(grn)}</h2>
      <dl className="grid sm:grid-cols-3 gap-2 mt-2 text-sm">
        <div><dt className={lbl}>Supplier</dt><dd className="font-semibold">{grn.supplier}</dd></div>
        <div><dt className={lbl}>Invoice</dt><dd className="font-semibold">{grn.invoice_no}{grn.invoice_date ? ` · ${new Date(grn.invoice_date).toLocaleDateString()}` : ""}</dd></div>
        <div><dt className={lbl}>Status</dt><dd><span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${STATUS_CLS[grn.status]}`}>{STATUS_LABEL[grn.status]}</span></dd></div>
        <div><dt className={lbl}>Received on</dt><dd>{new Date(grn.received_at).toLocaleDateString()}</dd></div>
        <div><dt className={lbl}>Payment</dt><dd>{PAID_LABEL[grn.paid_from]}</dd></div>
        <div><dt className={lbl}>Posted by</dt><dd>{grn.posted_by_name ?? "—"}{grn.posted_at ? ` · ${new Date(grn.posted_at).toLocaleString()}` : ""}</dd></div>
      </dl>
      {grn.duplicate_suspect && <p className="mt-2 text-sm font-semibold text-destructive">This invoice number was also posted on another device. Check both GRNs and reverse the copy.</p>}
      <div className="overflow-x-auto mt-3">
        <table className="w-full text-sm">
          <thead className="text-xs text-muted-foreground border-b"><tr className="text-left"><th className="py-2 pr-2">Item</th><th className="pr-2 text-right">Packs</th><th className="pr-2 text-right">Pcs/pack</th><th className="pr-2 text-right">Pieces</th><th className="pr-2 text-right">Pack price</th><th className="pr-2 text-right">Discount</th><th className="pr-2 text-right">Cost/pc</th><th className="text-right">Line</th></tr></thead>
          <tbody className="divide-y">{grn.lines.map((l) => <tr key={l.id}><td className="py-2 pr-2">{l.name}</td><td className="pr-2 text-right font-mono">{fmtQty(l.packs)}</td><td className="pr-2 text-right font-mono">{fmtQty(l.pack_size)}</td><td className="pr-2 text-right font-mono">{fmtQty(linePieces(l))}</td><td className="pr-2 text-right font-mono">{formatTZS(l.pack_price)}</td><td className="pr-2 text-right font-mono">{formatTZS(l.discount)}</td><td className="pr-2 text-right font-mono">{fmtCost(pieceCost(l))}</td><td className="text-right font-mono">{formatTZS(lineValue(l))}</td></tr>)}</tbody>
        </table>
      </div>
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 text-sm">
        <div><dt className={lbl}>Items total</dt><dd className="font-mono font-bold">{formatTZS(t.linesTotal)}</dd></div>
        <div><dt className={lbl}>VAT</dt><dd className="font-mono font-bold">{formatTZS(grn.vat_amount ?? t.vat)}</dd></div>
        <div><dt className={lbl}>Total</dt><dd className="font-mono font-bold">{formatTZS(grn.gross_total ?? t.gross)}</dd></div>
        <div><dt className={lbl}>Invoice total</dt><dd className="font-mono font-bold">{grn.invoice_total == null ? "—" : formatTZS(grn.invoice_total)}</dd></div>
      </dl>
      <div className="hidden print:grid grid-cols-2 gap-8 mt-12 text-sm"><div className="border-t pt-1">Received by</div><div className="border-t pt-1">Checked by</div></div>
      {grn.override_by && <p className="mt-2 text-sm">Difference approved by {name(grn.override_by)}: {grn.override_reason}</p>}
      {(grn.returns ?? []).map((r) => (
        <div key={r.id} className="mt-3 rounded-xl border p-3 text-sm">
          <div className="font-semibold">{r.id === "rev" ? "Reversed" : "Returned to supplier"} · {new Date(r.at).toLocaleString()} · {formatTZS(r.lines.reduce((n, x) => n + x.cost, 0) + r.vat)}</div>
          <div className="text-muted-foreground">By {r.by_name}, approved by {name(r.approved_by)} — {r.reason}</div>
          <ul className="mt-1">{r.lines.map((x) => <li key={x.item_id}>{x.name}: {fmtQty(x.pieces)} pcs</li>)}</ul>
          {r.id !== "rev" && (r.exchanged_at ? <p className="font-semibold">Replacement received {new Date(r.exchanged_at).toLocaleString()}</p>
            : can("grn.receive") && <Button variant="outline" className="mt-2" onClick={() => { if (window.confirm("Have the replacement items arrived?")) { const res = receiveExchange(grn.id, r.id); if (!res.ok) window.alert(res.reason); } }}>Receive replacement</Button>)}
        </div>
      ))}
      {mode === "return" && (
        <PinDialog title="Return to supplier" approvers={approvers} needReason onClose={() => setMode(null)} onConfirm={(approver, pin, reason) => {
          const wanted = Object.entries(qty).map(([item_id, pieces]) => ({ item_id, pieces })).filter((w) => w.pieces > 0);
          const r = returnGoodsToSupplier(grn.id, wanted, reason, approver, pin);
          if (!r.ok) return r.reason ?? "Not saved";
          setMode(null); setQty({}); return null;
        }}>
          <p className="text-sm text-muted-foreground mt-1">Pieces going back to the supplier. Stock goes down; {grn.paid_from === "credit" ? "the supplier bill is reduced" : "the refund is recorded"}.</p>
          <ul className="mt-2 space-y-2">{[...left].filter(([, v]) => v.pieces > 0).map(([id, v]) => (
            <li key={id} className="flex items-center gap-2 text-sm"><span className="flex-1">{v.name} <span className="text-muted-foreground">(left {fmtQty(v.pieces)}, in stock {fmtQty(availablePlates(id) ?? 0)})</span></span>
              <Input inputMode="decimal" className="h-10 w-24" value={qty[id] ?? ""} onChange={(e) => setQty({ ...qty, [id]: Math.max(0, Number(e.target.value) || 0) })} placeholder="0" /></li>
          ))}</ul>
        </PinDialog>
      )}
      {mode === "reverse" && (
        <PinDialog title="Reverse GRN" approvers={approvers} needReason onClose={() => setMode(null)} onConfirm={(approver, pin, reason) => {
          const r = returnGoodsToSupplier(grn.id, "all", reason, approver, pin);
          if (!r.ok) return r.reason ?? "Not saved";
          setMode(null); return null;
        }}>
          <p className="text-sm text-muted-foreground mt-1">Everything still on this GRN is taken back out of stock and {grn.paid_from === "credit" ? "off the supplier bill" : "refunded"}. The GRN stays in history as Reversed.</p>
        </PinDialog>
      )}
    </section>
  );
}

function PriceApprovals() {
  const { goodsReceipts, decideGrnPrice, products } = useStore();
  const list = goodsReceipts.flatMap((g) => (g.price_requests ?? []).filter((r) => r.status === "pending").map((r) => ({ g, r })));
  if (!list.length) return <section className={box}><p className="text-sm text-muted-foreground">No selling price changes are waiting.</p></section>;
  return (
    <section className={box}>
      <ul className="divide-y">{list.map(({ g, r }) => {
        const now = products.find((p) => p.id === r.item_id)?.price ?? r.old_price;
        return (
          <li key={r.id} className="py-3 flex flex-wrap items-center gap-3">
            <div className="flex-1 min-w-48"><div className="font-semibold">{r.name}</div><div className="text-xs text-muted-foreground">{formatTZS(now)} → <b>{formatTZS(r.price)}</b> · asked by {r.requested_by_name} · GRN {g.invoice_no}</div></div>
            <Button variant="outline" className="h-10" onClick={() => decideGrnPrice(g.id, r.id, false)}>Reject</Button>
            <Button className="h-10" onClick={() => decideGrnPrice(g.id, r.id, true)}>Approve</Button>
          </li>
        );
      })}</ul>
    </section>
  );
}

/** Keeps what is typed, so "12." and "0.50" can be entered. */
function DecimalInput({ value, onValue }: { value: number; onValue: (v: number) => void }) {
  const [text, setText] = useState(value ? String(value) : "");
  const shown = Number(text) === value ? text : value ? String(value) : "";
  return <Input inputMode="decimal" className="h-11 font-mono" value={shown} onChange={(e) => {
    const t = e.target.value.replace(",", ".").replace(/[^\d.]/g, "");
    if (!/^\d*(\.\d{0,2})?$/.test(t)) return;
    setText(t); onValue(Number(t) || 0);
  }} />;
}

/** Last purchase price per pack, and whether the new one is higher or lower. */
function PreviousCost({ before, now }: { before: number; now: number }) {
  const diff = now - before;
  const pct = before > 0 ? Math.abs((diff / before) * 100).toFixed(1) : "0";
  return (
    <div className="mt-1 text-xs">
      Previous: TZS {before.toLocaleString()}
      {now > 0 && (Math.abs(diff) < 1 ? <span className="ml-1 text-muted-foreground">· no change</span>
        : <span className={`ml-1 font-semibold ${diff > 0 ? "text-destructive" : "text-success"}`}>· {diff > 0 ? "▲ up" : "▼ down"} {Math.abs(diff).toLocaleString(undefined, { maximumFractionDigits: 2 })} ({pct}%)</span>)}
    </div>
  );
}
