import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { shiftTotals, transferTotals } from "@/lib/shift-controls";
import { settlementCash } from "@/lib/return-cases";
import { useEffect, useMemo, useState } from "react";
import { Boxes, ClipboardCheck, Play, Square, CheckCircle2, ArrowLeftRight, Printer, Zap } from "lucide-react";
import { useStore, formatTZS, type Shift, type ShiftStockLine } from "@/lib/store";
import { StaffShell } from "@/components/staff-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { productDepartment } from "@/lib/pack-units";
import { validHandover } from "@/lib/shift-controls";
import { isRetail } from "@/lib/business-rules";
import { storeFeatures } from "@/lib/store-modules";
import { stockCountEnabled, canAutofillCount, shiftMovedProductIds, autofillCountLines } from "@/lib/shift-stock";
import { ShiftSoFar, ShiftPaymentsCard, CloseShiftCard, ShiftReportModal, OpenShiftsNotice, ShiftsToCount, lossText } from "@/components/retail-shift";
import { KitchenDisposalSummary } from "@/components/kitchen-disposal-summary";
import { disposalSummary } from "@/lib/pot-closure";
import { useT } from "@/lib/i18n";
import { Modal } from "@/components/ui/modal";
import { lossCharges, shortage, unresolvedLosses, type LossBasis, type LossDisposition } from "@/lib/staff-debts";

export const Route = createFileRoute("/shift")({
  component: ShiftPage,
  head: () => ({ meta: [{ title: "Shift & Z-Report — BytePay Staff" }, { name: "description", content: "Open a shift with float, close with counted cash and mobile totals — per-tender Z-report with variance." }, { property: "og:title", content: "Shift & Z-Report — BytePay Staff" }, { property: "og:description", content: "Open a shift with float, close with counted cash and mobile totals — per-tender Z-report with variance." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
});

function ShiftPage() {
  const { currentUser, sessionReady, activeShift, openShift, closeShift, profiles, isOnline, sync, store, orders, transactions, purchases, expenses, vendorPayments, fundTransfers, riderHandovers, returnRecords } = useStore();
  const expectedCash = activeShift ? shiftTotals(activeShift.id, activeShift.opening_float,
    [...orders, ...riderHandovers.map((h) => ({ shift_id: h.shift_id, cash_delta: h.amount, bank_delta: 0 })), ...settlementCash(returnRecords)], transactions,
    [...purchases.filter((p) => !p.on_credit).map((p) => ({ shift_id: p.shift_id, amount: p.total_cost, method: p.payment_method })), ...expenses.map((p) => ({ shift_id: p.shift_id, amount: p.amount, method: p.payment_method })), ...vendorPayments]).expected_cash + transferTotals(activeShift.id, fundTransfers).cash : 0;
  const navigate = useNavigate();
  const [float, setFloat] = useState<number>(50000);
  const [countedCash, setCountedCash] = useState<number>(0);
  const [countedMobile, setCountedMobile] = useState<number>(0);
  const [retained, setRetained] = useState(0);
  const [drop, setDrop] = useState(0);
  const [witness, setWitness] = useState("");
  const [witnessPin, setWitnessPin] = useState("");
  const [closing, setClosing] = useState(false);
  const [denominations, setDenominations] = useState<Record<number, number>>({});
  const [report, setReport] = useState<Shift | null>(null);
  const [reportPrinted, setReportPrinted] = useState(true);
  const retail = isRetail(store?.business_type);
  const [opening, setOpening] = useState(false);
  const [notes, setNotes] = useState<string>("");
  const [toast, setToast] = useState<string>("");
  const [lossOpen, setLossOpen] = useState(false);

  useEffect(() => {
    if (sessionReady && !currentUser) navigate({ to: "/" });
    else if (currentUser && currentUser.role !== "staff") navigate({ to: "/dashboard" });
  }, [currentUser, navigate]);

  const show = (m: string) => { setToast(m); setTimeout(() => setToast(""), 2200); };

  const doOpen = async () => {
    if (opening) return;
    setOpening(true);
    try {
      // Another device may already hold this cashier's shift: look before opening a second one.
      if (isOnline) await sync.pullNow().catch(() => {});
      const s = openShift(float);
      if (!s) show(retail ? "You already have an open shift, or could not open one" : "Could not open shift"); else show(`Shift ${s.id} opened with float ${formatTZS(float)}`);
    } finally { setOpening(false); }
  };

  const doClose = async () => {
    if (unresolvedLosses(activeShift?.stock_counts ?? []).length > 0) { setLossOpen(true); return; }
    setClosing(true);
    try {
      const closed = await closeShift({ counted_cash: countedCash, counted_mobile: countedMobile, retained_float: retained, cash_drop: drop, witness_id: witness, witness_pin: witnessPin, notes });
      setReport(closed); setReportPrinted(true); setWitnessPin(""); setNotes("");
    } catch (e) { show(e instanceof Error ? e.message : "Could not confirm handover"); }
    finally { setClosing(false); }
  };

  if (!currentUser || currentUser.role !== "staff") return null;

  return (
    <StaffShell active="shift">
      <div className="mb-6 flex items-end justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2"><ClipboardCheck className="w-7 h-7 text-primary" /> Shift & Z-Report</h1>
          <p className="text-muted-foreground">{retail ? "Close your shift. The manager counts the cash." : "Cash counts & witnessed handovers"}</p>
        </div>
        {activeShift ? (
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700 bg-emerald-100 px-3 py-1.5 rounded-full">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> Shift open · {activeShift.cashier_name}{activeShift.opened_on ? ` · ${activeShift.opened_on}` : ""} · {new Date(activeShift.opened_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </span>
        ) : (
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground bg-muted px-3 py-1.5 rounded-full">
            <span className="w-2 h-2 rounded-full bg-muted-foreground" /> No active shift
          </span>
        )}
      </div>

      <OpenShiftsNotice />
      {retail && <ShiftsToCount />}

      {!activeShift ? (
        <div className="bg-surface border rounded-2xl p-6 max-w-lg">
          <h2 className="font-bold text-lg flex items-center gap-2"><Play className="w-5 h-5 text-primary" /> Open new shift</h2>
          <p className="text-sm text-muted-foreground mt-1">Cash already in the drawer at the start of this shift.</p>
          <label className="block mt-4">
            <span className="text-xs font-semibold text-muted-foreground uppercase">Opening float (TZS)</span>
            <Input type="number" value={float || ""} onChange={(e) => setFloat(Number(e.target.value) || 0)} className="mt-1 h-11" />
          </label>
          <Button onClick={doOpen} disabled={float < 0 || opening} className="w-full mt-4 h-11 bg-primary">
            <Play className="w-4 h-4 mr-2" /> {opening ? "Checking…" : "Open Shift"}
          </Button>
          <PastShifts onSelect={(s) => { setReportPrinted(true); setReport(s); }} />
        </div>
      ) : retail ? (
        // On a phone the close form comes right after the summary (and the stock count, when it is on); past shifts last.
        <div className="grid lg:grid-cols-[1fr_400px] gap-4 lg:gap-6 pb-4 lg:items-start">
          <div className="lg:col-start-1"><ShiftSoFar shift={activeShift} /></div>
          <div className="lg:col-start-1"><ShiftPaymentsCard shift={activeShift} /></div>
          {stockCountEnabled(store, true) && <div className="lg:col-start-1"><StockCount onSaved={show} /></div>}
          <div className="lg:col-start-2 lg:row-start-1 lg:row-span-4 lg:sticky lg:top-24">
            {activeShift.cashier_id === currentUser.id
              ? <CloseShiftCard shift={activeShift} onToast={show} onLossNeeded={() => setLossOpen(true)} onClosed={(closed, printed) => { setReport(closed); setReportPrinted(printed); }} />
              : <aside className="bg-surface border rounded-2xl p-5 h-fit text-sm text-muted-foreground">This shift belongs to {activeShift.cashier_name}. Only the shift cashier closes it.</aside>}
          </div>
          <div className="lg:col-start-1"><PastShifts onSelect={(s) => { setReportPrinted(true); setReport(s); }} /></div>
        </div>
      ) : (
        <div className="grid lg:grid-cols-[1fr_400px] gap-6 pb-4">
          <div className="space-y-4">
            <h2 className="font-bold text-lg">Drawer count</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">{[10000, 5000, 2000, 1000, 500, 200, 100, 50].map((value) => <label key={value} className="block"><span className="text-sm text-muted-foreground">{value.toLocaleString()} ×</span><Input aria-label={`${value} denomination count`} inputMode="numeric" type="number" min={0} step={1} value={denominations[value] || ""} placeholder="0" onChange={(e) => { const next = { ...denominations, [value]: Math.max(0, Math.floor(Number(e.target.value) || 0)) }; setDenominations(next); setCountedCash(Object.entries(next).reduce((sum, [note, qty]) => sum + Number(note) * qty, 0)); }} /></label>)}</div>
            <StockCount onSaved={show} />
            <PastShifts onSelect={(s) => { setReportPrinted(true); setReport(s); }} />
          </div>

          <aside className="bg-surface border rounded-2xl p-5 h-fit lg:sticky lg:top-24">
            <h3 className="font-bold flex items-center gap-2"><Square className="w-5 h-5 text-primary" /> Close Shift</h3>
            <p className="text-xs text-muted-foreground mt-1">Physical cash and confirmed mobile receipts</p>

            <div className="mt-4 space-y-3">
              <label className="block">
                <span className="text-xs text-muted-foreground">Counted cash in drawer (TZS)</span>
                <span className="block text-sm font-semibold">System expects: {formatTZS(expectedCash)}</span>
                <Input type="number" value={countedCash || ""} onChange={(e) => setCountedCash(Number(e.target.value) || 0)} className="mt-1" />

              </label>
              <label className="block">
                <span className="text-xs text-muted-foreground">Counted mobile money total (TZS)</span>
                <Input type="number" value={countedMobile || ""} onChange={(e) => setCountedMobile(Number(e.target.value) || 0)} className="mt-1" />

              </label>
              <label className="block"><span className="text-xs text-muted-foreground">Float left in drawer</span><Input aria-label="Float left in drawer" inputMode="numeric" type="number" min={0} value={retained || ""} onChange={(e) => setRetained(Math.max(0, Math.round(Number(e.target.value) || 0)))} /></label>
              <label className="block"><span className="text-xs text-muted-foreground">Cash handed to manager / safe</span><Input aria-label="Cash handed to manager" inputMode="numeric" type="number" min={0} value={drop || ""} onChange={(e) => setDrop(Math.max(0, Math.round(Number(e.target.value) || 0)))} /></label>
              {countedCash > 0 && (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => { setDrop(countedCash); setRetained(0); }}>All to manager</Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => { setRetained(countedCash); setDrop(0); }}>Leave all in drawer</Button>
                  {countedCash > retained && retained > 0 && <Button type="button" size="sm" variant="outline" onClick={() => setDrop(countedCash - retained)}>Rest to manager</Button>}
                </div>
              )}
              {countedCash !== retained + drop && <p className="text-xs text-destructive">Float + manager cash must equal {formatTZS(countedCash)} (now {formatTZS(retained + drop)})</p>}
              <label className="block"><span className="text-xs text-muted-foreground">Receiving cashier or manager</span><select aria-label="Handover witness" className="w-full min-h-12 rounded-lg border bg-background px-3 text-sm" value={witness} onChange={(e) => setWitness(e.target.value)}><option value="">Select staff member</option>{profiles.filter((p) => p.role === "staff" && !p.disabled && p.id !== currentUser.id && p.staff_role !== "waiter" && p.staff_pin).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></label>
              <label className="block"><span className="text-xs text-muted-foreground">Receiver’s staff PIN</span><Input aria-label="Receiver staff PIN" type="password" autoComplete="off" inputMode="numeric" value={witnessPin} onChange={(e) => setWitnessPin(e.target.value)} /></label>
              <label className="block">
                <span className="text-xs text-muted-foreground">Notes (optional)</span>
                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="mt-1 w-full px-3 py-2 rounded-lg border bg-background text-sm" placeholder="Explain variance if any…" />
              </label>
            </div>
            {!closing && (() => {
              const need = !isOnline ? "You are offline — connect to the internet to close the shift." : countedCash !== retained + drop ? "Split the counted cash between drawer float and manager." : !witness ? "Choose who is receiving the handover." : !witnessPin ? "Enter the receiver's staff PIN." : !validHandover(countedCash, retained, drop, countedMobile) ? "Check the amounts — they must be whole positive numbers." : "";
              return need ? <p className="mt-3 text-xs text-warning-foreground bg-warning/15 rounded-lg px-3 py-2">{need}</p> : null;
            })()}
            <Button onClick={doClose} disabled={closing || !isOnline || !witness || !witnessPin || !validHandover(countedCash, retained, drop, countedMobile)} variant="destructive" className="w-full mt-4 h-12">
              <Square className="w-4 h-4 mr-2" /> {closing ? "Confirming…" : "Confirm handover"}
            </Button>
          </aside>
        </div>
      )}

      {lossOpen && <LossDialog onClose={() => setLossOpen(false)} onDone={() => { setLossOpen(false); show(retail ? "Loss decisions saved · tap Close shift" : "Loss decisions saved · tap Confirm handover"); }} />}
      {report && (retail ? <ShiftReportModal shift={report} alreadyPrinted={reportPrinted} onClose={() => setReport(null)} /> : <ShiftReport shift={report} onClose={() => setReport(null)} />)}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-foreground text-background px-4 py-2.5 rounded-xl shadow-xl flex items-center gap-2 text-sm font-medium">
          <CheckCircle2 className="w-4 h-4 text-success" /> {toast}
        </div>
      )}
    </StaffShell>
  );
}

function StockCount({ onSaved }: { onSaved: (m: string) => void }) {
  const { products, orders, availablePlates, activeShift, saveShiftStockCount, store, currentUser } = useStore();
  const retail = isRetail(store?.business_type);
  const enabled = stockCountEnabled(store, retail);
  const canAutofill = canAutofillCount(store, currentUser?.staff_role);
  const saved = activeShift?.stock_counts ?? [];
  const [counts, setCounts] = useState<Record<string, number | undefined>>(() => Object.fromEntries(saved.map((l) => [l.product_id, l.counted])));
  // Autofill audit marks per product: kept only while the copied number is unchanged.
  const [marks, setMarks] = useState<Record<string, { by: string; at: number } | undefined>>(() => Object.fromEntries(saved.filter((l) => l.is_autofilled && l.autofilled_by && l.autofilled_at).map((l) => [l.product_id, { by: l.autofilled_by!, at: l.autofilled_at! }])));
  const [q, setQ] = useState("");
  const [scope, setScope] = useState<"shift" | "counter" | "all">(retail ? "shift" : "counter");
  // Shops list only what moved this shift, so a 17,000-item catalog never loads here.
  const movedIds = useMemo(() => activeShift ? shiftMovedProductIds(activeShift.id, orders) : [], [activeShift, orders]);
  const items = useMemo(() => {
    const byId = new Map(products.map((p) => [p.id, p]));
    const pool = scope === "shift" ? movedIds.map((id) => byId.get(id)).filter((p): p is NonNullable<typeof p> => !!p) : products.filter((p) => !p.archived_at && (scope === "all" || productDepartment(p) !== "food"));
    return pool.map((p) => ({ p, expected: availablePlates(p.id) })).filter((x): x is { p: typeof x.p; expected: number } => x.expected !== null);
  }, [products, movedIds, scope, availablePlates]);
  if (!enabled) return <section className="bg-surface border rounded-2xl p-4"><h2 className="font-bold text-lg flex items-center gap-2"><Boxes className="w-5 h-5 text-primary" /> Stock count</h2><p className="text-sm text-muted-foreground mt-1">Stock count is off for this store — close the shift with the cash drawer count only. The owner can turn it on in Settings.</p></section>;
  const shown = items.filter((x) => x.p.name.toLowerCase().includes(q.toLowerCase()));
  const lineFor = (p: { id: string; name: string }, expected: number): ShiftStockLine => {
    const counted = counts[p.id]!;
    const mark = marks[p.id];
    return mark ? { product_id: p.id, name: p.name, expected, counted, is_autofilled: true, autofilled_by: mark.by, autofilled_at: mark.at } : { product_id: p.id, name: p.name, expected, counted };
  };
  const save = () => {
    const lines: ShiftStockLine[] = items.filter((x) => counts[x.p.id] !== undefined).map((x) => lineFor(x.p, x.expected));
    if (lines.length === 0) return onSaved("Enter at least one counted quantity");
    if (!saveShiftStockCount(lines)) return onSaved("Stock count not saved — autofill needs the manager's permission");
    onSaved(`Stock count saved · ${lines.length} item(s)`);
  };
  const autofill = () => {
    if (!currentUser || !shown.length) return;
    if (!window.confirm(`Copy the system quantity into ${shown.length} item(s)? Each line will be marked as autofilled by ${currentUser.full_name}, not physically counted.`)) return;
    const now = Date.now();
    const filled = autofillCountLines(shown.map((x) => ({ product_id: x.p.id, name: x.p.name, expected: x.expected })), currentUser.id, now);
    setCounts((c) => ({ ...c, ...Object.fromEntries(filled.map((l) => [l.product_id, l.counted])) }));
    setMarks((m) => ({ ...m, ...Object.fromEntries(filled.map((l) => [l.product_id, { by: currentUser.id, at: now }])) }));
  };
  const edit = (id: string, value: number | undefined) => {
    setCounts((c) => ({ ...c, [id]: value }));
    if (marks[id] && value !== counts[id]) setMarks((m) => ({ ...m, [id]: undefined }));
  };
  const scopes = (retail ? [["shift", "Sold this shift"], ["counter", "Drinks & counter items"]] : [["shift", "Sold this shift"], ["counter", "Drinks & counter items"], ["all", "All items"]]) as [typeof scope, string][];
  return (
    <section className="bg-surface border rounded-2xl p-4">
      <h2 className="font-bold text-lg flex items-center gap-2"><Boxes className="w-5 h-5 text-primary" /> Stock count</h2>
      <p className="text-xs text-muted-foreground">Count items on the shelf. Differences appear on the handover report.</p>
      <Input placeholder="Search item…" value={q} onChange={(e) => setQ(e.target.value)} className="mt-3" />
      <div className="mt-3 flex flex-wrap gap-2">{scopes.map(([k, l]) => <button key={k} type="button" onClick={() => setScope(k)} className={`h-10 px-4 rounded-full text-sm font-semibold border ${scope === k ? "bg-foreground text-background border-foreground" : "bg-surface border-border"}`}>{l}</button>)}</div>
      {canAutofill && shown.length > 0 && <Button type="button" variant="outline" onClick={autofill} className="w-full mt-3 h-11"><Zap className="w-4 h-4 mr-2" />Autofill System Quantity</Button>}
      {shown.length === 0 && <p className="mt-3 text-sm text-muted-foreground">{scope === "shift" ? "Nothing sold on this shift yet." : "No items in this view."}</p>}
      <ul className="mt-3 divide-y max-h-96 overflow-y-auto">
        {shown.slice(0, 200).map(({ p, expected }) => { const c = counts[p.id]; const diff = c === undefined ? null : c - expected; return (
          <li key={p.id} className="flex items-center gap-3 py-2">
            <div className="flex-1 min-w-0"><div className="font-medium truncate">{p.name}</div><div className="text-xs text-muted-foreground">System: {expected}{diff !== null && <span className={diff === 0 ? " text-success" : " text-destructive font-semibold"}> · {diff === 0 ? "OK" : diff > 0 ? `+${diff}` : diff}</span>}{marks[p.id] && <span className="ml-1 font-semibold text-amber-700">· Autofilled</span>}</div></div>
            <Input aria-label={`${p.name} counted`} inputMode="numeric" type="number" min={0} className="w-24 h-11" placeholder="Count" value={c ?? ""} onChange={(e) => edit(p.id, e.target.value === "" ? undefined : Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
          </li>); })}
      </ul>
      {shown.length > 200 && <p className="text-xs text-muted-foreground mt-2">Showing 200 of {shown.length.toLocaleString()} — search to find an item.</p>}
      <Button onClick={save} className="w-full mt-3 h-11">Save stock count</Button>
      {activeShift?.stock_counted_at && <p className="text-xs text-muted-foreground mt-2">Last saved {new Date(activeShift.stock_counted_at).toLocaleTimeString()}</p>}
    </section>
  );
}

function PastShifts({ onSelect }: { onSelect: (shift: Shift) => void }) {
  const { shifts } = useStore();
  const closed = shifts.filter((s) => s.closed_at);
  if (closed.length === 0) return null;
  return (
    <div className="mt-6 border-t pt-4">
      <div className="text-xs uppercase tracking-wider text-muted-foreground font-semibold mb-2">Past shifts</div>
      <ul className="space-y-1.5 text-sm">
        {closed.slice(0, 5).map((s) => (
          <li key={s.id} className="flex items-center justify-between p-2 rounded-lg bg-muted/40">
            <div>
              <div className="font-semibold">{s.cashier_name} · <span className="font-mono text-xs">{s.id}</span></div>
              <div className="text-xs text-muted-foreground">{new Date(s.opened_at).toLocaleString()} → {s.closed_at ? new Date(s.closed_at).toLocaleTimeString() : "—"}</div>
            </div>
            <div className="text-right text-xs">
              <Button variant="ghost" size="sm" onClick={() => onSelect(s)} aria-label={`View report ${s.id}`}><Printer className="w-4 h-4" /> Report</Button>
              {s.verified_close && !s.counted_at
                ? <div className="text-muted-foreground">Cash not counted yet</div>
                : <div>Cash Δ <span className={Math.abs(s.cash_variance ?? 0) === 0 ? "text-success" : "text-destructive"}>{formatTZS(s.cash_variance ?? 0)}</span></div>}
              {(s.mobile_variance ?? 0) !== 0 && <div>Mob Δ <span className="text-destructive">{formatTZS(s.mobile_variance ?? 0)}</span></div>}
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex items-center gap-1 text-xs text-muted-foreground"><ArrowLeftRight className="w-3 h-3" /> Reconcile daily against bank statement.</div>
    </div>
  );
}

function ShiftReport({ shift, onClose }: { shift: Shift; onClose: () => void }) {
  const { cookedCommodityBatches, cookedCommodityUsages, store, orders } = useStore();
  const mine = orders.filter((o) => o.shift_id === shift.id);
  const total = (list: typeof mine) => list.reduce((n, o) => n + o.total_amount, 0);
  const sold = total(mine.filter((o) => !o.is_reversal)), returned = -total(mine.filter((o) => o.is_reversal));
  const voids = shift.voids ?? [];
  const summary: [string, number][] = [["Sales", sold], ["Returns and refunds", returned], ["Net sales", sold - returned],
    ...Object.entries(mine.reduce<Record<string, number>>((m, o) => { const k = o.tender === "mobile" ? o.pay_channel ?? "Mobile money" : "Cash"; if (o.cash_paid) m[k] = (m[k] ?? 0) + o.cash_paid; return m; }, {})).map(([k, v]): [string, number] => [`Paid by ${k}`, v]), ["Voided items value", voids.reduce((n, v) => n + v.price * v.qty, 0)],
    ...voids.map((v): [string, number] => [`Void ${new Date(v.at).toLocaleTimeString()} · ${v.name} × ${v.qty}`, v.price * v.qty])];
  const kitchenOn = storeFeatures(store).kitchen;
  const { t } = useT();
  const kitchen = disposalSummary(cookedCommodityBatches, cookedCommodityUsages, shift.opened_at, (shift.closed_at ?? Date.now()) + 1);
  const fields: [string, number][] = [...summary, ["Starting drawer cash", shift.opening_float], ["Expected cash", shift.expected_cash ?? (shift.counted_cash ?? 0) - (shift.cash_variance ?? 0)], ["Counted cash", shift.counted_cash ?? 0], ["Shortage / surplus", shift.cash_variance ?? 0], ["Float left in drawer", shift.retained_float ?? 0], ["Handed to manager / safe", shift.cash_drop ?? 0], ["Expected mobile", shift.expected_mobile ?? (shift.counted_mobile ?? 0) - (shift.mobile_variance ?? 0)], ["Counted mobile", shift.counted_mobile ?? 0], ["Mobile difference", shift.mobile_variance ?? 0]];
  const stock = shift.stock_counts ?? [];
  const print = () => { const w = window.open("", "_blank"); if (!w) return; const text = ["BytePay — Shift handover", shift.id, `Cashier: ${shift.cashier_name}`, `Receiver: ${shift.witness_name ?? "Legacy report — no witness"}`, `Closed: ${new Date(shift.closed_at ?? 0).toLocaleString()}`, ...fields.map(([label, value]) => `${label}: ${value.toLocaleString()}`), ...kitchen.map((s) => `${t("Kitchen closure summary")}: ${t("Wastage")} ${s.waste} ${s.unit}; ${t("Safe Carry-Over")} ${s.carry} ${s.unit}`), ...(stock.length ? ["Stock count (counted/system, difference):", ...stock.map((l) => `${l.name}: ${l.counted}/${l.expected} (${l.counted - l.expected})${l.is_autofilled ? " [AUTOFILLED, not counted]" : ""}${l.disposition ? ` — ${lossText(l)}` : ""}`)] : []), shift.notes ?? ""].join("\n"); w.document.title = "BytePay Shift Handover"; const pre = w.document.createElement("pre"); pre.textContent = text; w.document.body.appendChild(pre); w.print(); };
  return <Modal title="Shift handover report" onClose={onClose} size="lg"><p className="text-sm text-muted-foreground break-all">{shift.id}</p><p className="mt-3 text-sm">Cashier: {shift.cashier_name}<br />Receiver: {shift.witness_name ?? "Not recorded"}</p><dl className="mt-4 space-y-2">{fields.map(([label, value]) => <div key={label} className="flex justify-between gap-4 text-sm"><dt>{label}</dt><dd className={value < 0 ? "text-destructive font-bold" : "font-semibold"}>{value.toLocaleString()}</dd></div>)}</dl>{shift.notes && <p className="mt-3 text-sm">{shift.notes}</p>}{stock.length > 0 && <div className="mt-4 border-t pt-3"><h3 className="font-semibold text-sm">Stock count</h3><dl className="mt-2 space-y-1">{stock.map((l) => <div key={l.product_id} className="flex flex-wrap justify-between gap-x-4 text-sm"><dt>{l.name} <span className="text-muted-foreground">({l.counted}/{l.expected})</span>{l.is_autofilled && <span className="ml-1 text-xs font-semibold text-amber-700">Autofilled</span>}</dt><dd className={l.counted - l.expected < 0 ? "text-destructive font-bold" : "font-semibold"}>{l.counted - l.expected}</dd>{l.disposition && <p className="basis-full text-xs text-muted-foreground">{lossText(l)}</p>}</div>)}</dl></div>}{kitchenOn && <KitchenDisposalSummary from={shift.opened_at} until={(shift.closed_at ?? Date.now()) + 1} />}<div className="mt-5 flex gap-2"><Button onClick={print}><Printer className="w-4 h-4 mr-2" />Print report</Button><Button variant="outline" onClick={onClose}>Close</Button></div></Modal>;
}

type Decision = { disposition: LossDisposition; basis: LossBasis; waiter: string; reason: string };
function LossDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { activeShift, products, profiles, resolveStockLosses } = useStore();
  const storeId = activeShift?.store_id;
  const roleOf = (p: (typeof profiles)[number]) => p.memberships?.find((m) => m.store_id === storeId)?.staff_role ?? (p.store_id === storeId ? p.staff_role : undefined);
  const staff = profiles.filter((p) => p.role === "staff" && !p.disabled && roleOf(p));
  const waiters = staff.filter((p) => roleOf(p) === "waiter");
  const team = staff.filter((p) => p.id === activeShift?.cashier_id || roleOf(p) === "waiter");
  const approvers = staff.filter((p) => (roleOf(p) === "owner" || roleOf(p) === "supervisor") && p.staff_pin);
  const lines = activeShift?.stock_counts ?? [];
  const short = lines.filter((l) => shortage(l) > 0);
  const [d, setD] = useState<Record<string, Decision>>(() => Object.fromEntries(short.map((l) => [l.product_id, { disposition: "cashier", basis: "retail", waiter: "", reason: "" }])));
  const [approver, setApprover] = useState("");
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  if (!activeShift) return null;
  const cashier = { id: activeShift.cashier_id, name: activeShift.cashier_name };
  const calc = (l: ShiftStockLine) => {
    const x = d[l.product_id]; const p = products.find((q) => q.id === l.product_id);
    const who = x.disposition === "cashier" ? [cashier] : x.disposition === "waiter" ? waiters.filter((w) => w.id === x.waiter).map((w) => ({ id: w.id, name: w.full_name })) : x.disposition === "team" ? team.map((w) => ({ id: w.id, name: w.full_name })) : [];
    return { ...lossCharges(shortage(l), p?.cost_price ?? 0, p?.price ?? 0, x.disposition, x.basis, who), p };
  };
  const set = (id: string, patch: Partial<Decision>) => setD((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  const totalCharged = short.reduce((s, l) => s + calc(l).charges.reduce((a, c) => a + c.amount, 0), 0);
  const save = () => {
    const next = lines.map((l) => { if (shortage(l) === 0) return l; const x = d[l.product_id]; const r = calc(l); return { ...l, disposition: x.disposition, basis: x.disposition === "spoilage" ? "cost" as const : x.basis, reason: x.reason.trim() || undefined, loss_amount: r.total, charges: r.charges }; });
    if (short.some((l) => d[l.product_id].disposition === "spoilage" && !d[l.product_id].reason.trim())) return setErr("Write a short reason for each spoilage write-off");
    const res = resolveStockLosses(next, approver, pin);
    if (!res.ok) return setErr(res.reason);
    onDone();
  };
  const opts: [LossDisposition, string][] = [["spoilage", "Spoilage / breakage (store pays, at cost)"], ["cashier", `Charge cashier (${cashier.name})`], ["waiter", "Charge a waiter"], ["team", `Split across shift team (${team.length})`]];
  return <Modal title="Missing stock found" onClose={onClose} size="lg" dismissOnBackdrop={false}>
    <p className="text-sm text-muted-foreground">{short.length} item(s) are short. A supervisor or the owner decides who pays before the shift can close.</p>
    <ul className="mt-3 space-y-3">{short.map((l) => { const x = d[l.product_id]; const r = calc(l); return <li key={l.product_id} className="border rounded-lg p-3">
      <div className="flex justify-between gap-2"><span className="font-semibold">{l.name}</span><span className="text-destructive font-bold">−{shortage(l)}</span></div>
      <p className="text-xs text-muted-foreground">Cost {formatTZS(r.p?.cost_price ?? 0)} · Price {formatTZS(r.p?.price ?? 0)} each</p>
      <div className="mt-2 space-y-1.5">{opts.map(([v, label]) => <label key={v} className="flex items-center gap-2 text-sm min-h-9"><input type="radio" name={`d-${l.product_id}`} checked={x.disposition === v} onChange={() => set(l.product_id, { disposition: v })} className="w-4 h-4 accent-primary" />{label}</label>)}</div>
      {x.disposition === "spoilage" && <Input className="mt-2" placeholder="Reason, e.g. dropped bottle" value={x.reason} onChange={(e) => set(l.product_id, { reason: e.target.value })} />}
      {x.disposition === "waiter" && <select aria-label="Waiter" className="mt-2 w-full min-h-11 rounded-lg border bg-background px-3 text-sm" value={x.waiter} onChange={(e) => set(l.product_id, { waiter: e.target.value })}><option value="">Select waiter</option>{waiters.map((w) => <option key={w.id} value={w.id}>{w.full_name}</option>)}</select>}
      {x.disposition !== "spoilage" && <div className="mt-2 flex gap-2">{(["retail", "cost"] as const).map((b) => <button key={b} type="button" onClick={() => set(l.product_id, { basis: b })} className={`flex-1 min-h-10 rounded-lg border text-sm ${x.basis === b ? "bg-primary text-primary-foreground border-primary" : "bg-background"}`}>{b === "retail" ? "Selling price" : "Cost price"}</button>)}</div>}
      <p className="mt-2 text-sm font-semibold">{x.disposition === "spoilage" ? `Store write-off ${formatTZS(r.total)}` : r.charges.length ? r.charges.map((c) => `${c.name}: ${formatTZS(c.amount)}`).join(" · ") : "Choose who pays"}</p>
    </li>; })}</ul>
    <div className="mt-4 space-y-2">
      <select aria-label="Approver" className="w-full min-h-11 rounded-lg border bg-background px-3 text-sm" value={approver} onChange={(e) => setApprover(e.target.value)}><option value="">Approved by (supervisor / owner)</option>{approvers.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select>
      <Input aria-label="Approver PIN" type="password" inputMode="numeric" autoComplete="off" placeholder="Approver PIN" value={pin} onChange={(e) => setPin(e.target.value)} />
    </div>
    {err && <p className="mt-2 text-sm text-destructive">{err}</p>}
    <div className="mt-4 flex gap-2"><Button variant="outline" onClick={onClose} className="flex-1 h-11">Recount</Button><Button onClick={save} disabled={!approver || !pin} className="flex-1 h-11">Save · staff owe {formatTZS(totalCharged)}</Button></div>
  </Modal>;
}
