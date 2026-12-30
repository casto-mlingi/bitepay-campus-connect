import { useMemo, useState } from "react";
import { useStore, formatTZS } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ClipboardCheck, PackageCheck, Truck, Trash2 } from "lucide-react";
import { LOSS_REASONS, caseStatus, decisionByCase, openCases, purchaseSources, returnsReport, settlementByCase, type PurchaseSource, type ReturnCase, type ReturnDecision } from "@/lib/return-cases";
import { ReturnStatusChip } from "@/components/return-status";
import { useT } from "@/lib/i18n";

const num = (v: string) => (v.trim() === "" ? 0 : Number(v));
const dateKey = (t: number) => new Date(t).toLocaleDateString("en-CA");
const money = (n: number) => formatTZS(Math.round(n));

/** The GRN manager's inspection desk for goods customers brought back. */
export function ReturnedGoods() {
  const { t } = useT();
  const { returnCases, returnRecords, orders, can } = useStore();
  const waiting = useMemo(() => openCases(returnCases, returnRecords), [returnCases, returnRecords]);
  const decisions = useMemo(() => decisionByCase(returnRecords), [returnRecords]);
  const settlements = useMemo(() => settlementByCase(returnRecords), [returnRecords]);
  const claims = useMemo(() => [...decisions.values()].filter((d) => d.supplier_qty > 0 && !settlements.has(d.case_id)).sort((a, b) => a.created_at - b.created_at), [decisions, settlements]);
  const done = useMemo(() => returnCases.filter((c) => decisions.has(c.id)).sort((a, b) => (decisions.get(b.id)!.created_at) - (decisions.get(a.id)!.created_at)).slice(0, 12), [returnCases, decisions]);
  const report = useMemo(() => returnsReport(orders, returnRecords, 0, Date.now() + 1), [orders, returnRecords]);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl border p-2.5"><div className="text-xs text-muted-foreground">{t("Waiting for GRN check")}</div><div className="font-bold">{waiting.length}</div><div className="text-xs text-muted-foreground">{money(report.waiting.value)}</div></div>
        <div className="rounded-xl border p-2.5"><div className="text-xs text-muted-foreground">{t("At suppliers")}</div><div className="font-bold">{claims.length}</div><div className="text-xs text-muted-foreground">{money(report.supplier.awaiting)}</div></div>
        <div className="rounded-xl border p-2.5"><div className="text-xs text-muted-foreground">{t("Lost stock value")}</div><div className={`font-bold ${report.netLoss > 0 ? "text-destructive" : ""}`}>{money(report.netLoss)}</div><div className="text-xs text-muted-foreground">{t("All time, at cost")}</div></div>
      </div>

      <section>
        <h3 className="font-semibold mb-2 flex items-center gap-2"><ClipboardCheck className="w-4 h-4" />{t("Waiting for your check")}</h3>
        {waiting.length === 0 ? <p className="text-sm text-muted-foreground">{t("Nothing waiting. Goods that customers return as damaged, expired or doubtful will appear here.")}</p> : (
          <ul className="space-y-3">{waiting.map((c) => <li key={c.id}><CaseCard c={c} /></li>)}</ul>
        )}
      </section>

      {claims.length > 0 && (
        <section>
          <h3 className="font-semibold mb-2 flex items-center gap-2"><Truck className="w-4 h-4" />{t("Waiting for a supplier's answer")}</h3>
          <ul className="space-y-3">{claims.map((d) => <li key={d.id}><ClaimCard d={d} canSettle={can("grn.approve")} /></li>)}</ul>
        </section>
      )}

      {done.length > 0 && (
        <section>
          <h3 className="font-semibold mb-2">{t("Checked recently")}</h3>
          <ul className="divide-y rounded-xl border">
            {done.map((c) => {
              const d = decisions.get(c.id)!, s = settlements.get(c.id);
              return (
                <li key={c.id} className="p-2.5 text-sm space-y-1">
                  <div className="flex justify-between gap-2"><span className="font-medium">{c.qty} × {c.name}</span><span className="text-xs text-muted-foreground">{new Date(d.date).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })} · {d.by_name}</span></div>
                  <ReturnStatusChip row={{ status: caseStatus(d, s), decision: d, settlement: s }} />
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Who we bought this item from and what we paid, so the GRN manager knows what to claim. */
function useSources(c: ReturnCase): PurchaseSource[] {
  const { purchases } = useStore();
  return useMemo(() => purchaseSources(c.product_id, purchases.filter((p) => p.store_id === c.store_id)), [purchases, c.product_id, c.store_id]);
}
const shortDate = (n: number) => new Date(n).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

function CaseCard({ c }: { c: ReturnCase }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const sources = useSources(c);
  return (
    <div className="rounded-xl border p-3 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-semibold">{c.qty} × {c.name}</div>
          <div className="text-xs text-muted-foreground">{t(c.reason)} · {c.receipt_no} · {new Date(c.date).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}{c.by_name ? ` · ${c.by_name}` : ""}</div>
        </div>
        <div className="text-right text-xs whitespace-nowrap"><div className="text-muted-foreground">{t("At cost")}</div><div className="font-semibold">{money(c.qty * c.unit_cost)}</div><div className="text-muted-foreground">{money(c.unit_cost)} {t("each")}</div></div>
      </div>
      <div className="rounded-lg bg-muted/50 px-2.5 py-1.5 text-xs">
        {sources.length === 0 ? <span className="text-muted-foreground">{t("No supplier purchase found for this item. The average cost is used.")}</span> : (
          <ul className="space-y-0.5">{sources.map((x) => <li key={x.supplier} className="flex justify-between gap-2"><span><span className="text-muted-foreground">{t("Bought from")}</span> <b>{x.supplier}</b> · {shortDate(x.date)}{x.invoice_no ? ` · ${x.invoice_no}` : ""}</span><span className="font-semibold whitespace-nowrap">{money(x.unit_cost)} {t("each")}</span></li>)}</ul>
        )}
      </div>
      {open ? <InspectForm c={c} onCancel={() => setOpen(false)} /> : <Button className="h-11 w-full sm:w-auto" onClick={() => setOpen(true)}>{t("Inspect and decide")}</Button>}
    </div>
  );
}

function InspectForm({ c, onCancel }: { c: ReturnCase; onCancel: () => void }) {
  const { t } = useT();
  const { decideReturn, vendors } = useStore();
  const [shelf, setShelf] = useState(String(c.qty)), [supplier, setSupplier] = useState("0"), [lost, setLost] = useState("0");
  const sources = useSources(c);
  // The supplier we bought it from is filled in; the credit to expect is what we paid them, until the manager types another figure.
  const [vendor, setVendor] = useState(sources[0]?.supplier ?? ""), [credit, setCredit] = useState<string | null>(null), [lossReason, setLossReason] = useState(""), [note, setNote] = useState("");
  const [date, setDate] = useState(dateKey(Date.now()));
  const [err, setErr] = useState("");
  const s = num(shelf), p = num(supplier), l = num(lost);
  const leftToShare = Math.round((c.qty - s - p - l) * 1000) / 1000;
  const source = sources.find((x) => x.supplier.toLowerCase() === vendor.trim().toLowerCase());
  const paid = source?.unit_cost ?? c.unit_cost;
  const autoCredit = Math.round(p * paid);
  const creditText = credit ?? String(autoCredit);
  const set = (a: number, b: number, d: number) => { setShelf(String(a)); setSupplier(String(b)); setLost(String(d)); setErr(""); };

  const save = () => {
    const res = decideReturn(c.id, {
      restock_qty: s, supplier_qty: p, writeoff_qty: l,
      supplier: vendor, expected_credit: p > 0 ? (creditText.trim() === "" ? undefined : Number(creditText)) : undefined, loss_reason: lossReason, note,
      restock_date: s > 0 ? new Date(`${date}T00:00:00`).getTime() : undefined,
    });
    if (!res.ok) setErr(res.reason);
  };

  return (
    <div className="space-y-3 border-t pt-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <Button type="button" variant="outline" className="h-11 justify-start" onClick={() => set(c.qty, 0, 0)}><PackageCheck className="w-4 h-4 mr-2" />{t("All back on the shelf")}</Button>
        <Button type="button" variant="outline" className="h-11 justify-start" onClick={() => set(0, c.qty, 0)}><Truck className="w-4 h-4 mr-2" />{t("All to the supplier")}</Button>
        <Button type="button" variant="outline" className="h-11 justify-start" onClick={() => set(0, 0, c.qty)}><Trash2 className="w-4 h-4 mr-2" />{t("All lost")}</Button>
      </div>
      <div className="grid grid-cols-3 gap-2 text-sm">
        <label className="space-y-1"><span className="text-xs text-muted-foreground">{t("Back on shelf")}</span><Input type="number" inputMode="decimal" min={0} value={shelf} onChange={(e) => { setShelf(e.target.value); setErr(""); }} /></label>
        <label className="space-y-1"><span className="text-xs text-muted-foreground">{t("To supplier")}</span><Input type="number" inputMode="decimal" min={0} value={supplier} onChange={(e) => { setSupplier(e.target.value); setErr(""); }} /></label>
        <label className="space-y-1"><span className="text-xs text-muted-foreground">{t("Lost")}</span><Input type="number" inputMode="decimal" min={0} value={lost} onChange={(e) => { setLost(e.target.value); setErr(""); }} /></label>
      </div>
      {leftToShare !== 0 && <p className="text-xs text-amber-800">{leftToShare > 0 ? `${leftToShare} ${t("still to share between shelf, supplier and lost")}` : t("More than came back")}</p>}

      {s > 0 && (
        <label className="block space-y-1 text-sm"><span className="text-xs text-muted-foreground">{t("Date it goes back on the shelf (today or earlier)")}</span>
          <Input type="date" min={dateKey(c.date)} max={dateKey(Date.now())} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      )}
      {p > 0 && (
        <div className="grid sm:grid-cols-2 gap-2">
          <label className="space-y-1 text-sm"><span className="text-xs text-muted-foreground">{t("Supplier")}</span>
            <Input list={`vendors-${c.id}`} value={vendor} placeholder={t("Choose or type the supplier")} onChange={(e) => { setVendor(e.target.value); setErr(""); }} />
            <datalist id={`vendors-${c.id}`}>{vendors.map((v) => <option key={v.id} value={v.name} />)}</datalist>
          </label>
          <label className="space-y-1 text-sm"><span className="text-xs text-muted-foreground">{t("Credit you expect (TZS)")}</span><Input type="number" inputMode="numeric" min={0} value={creditText} onChange={(e) => setCredit(e.target.value)} /></label>
          <p className="sm:col-span-2 text-xs text-muted-foreground">
            {source ? `${t("We paid")} ${source.supplier} ${money(source.unit_cost)} ${t("each")}` : `${t("Average cost")} ${money(c.unit_cost)} ${t("each")}`} · {p} × {money(paid)} = <b>{money(autoCredit)}</b>
            {sources.length > 1 && <span className="ml-2 inline-flex flex-wrap gap-1.5 align-middle">{sources.map((x) => <button key={x.supplier} type="button" onClick={() => { setVendor(x.supplier); setCredit(null); }} className={`rounded-full border px-2 py-0.5 ${source?.supplier === x.supplier ? "border-primary bg-primary/10" : ""}`}>{x.supplier}</button>)}</span>}
          </p>
        </div>
      )}
      {l > 0 && (
        <label className="block space-y-1 text-sm"><span className="text-xs text-muted-foreground">{t("Why is it a loss?")}</span>
          <select aria-label={t("Why is it a loss?")} className="w-full h-11 border rounded-md bg-background px-2" value={lossReason} onChange={(e) => { setLossReason(e.target.value); setErr(""); }}>
            <option value="">{t("Choose a reason")}</option>
            {LOSS_REASONS.map((r) => <option key={r} value={r}>{t(r)}</option>)}
          </select>
        </label>
      )}
      <Input placeholder={t("Note (optional)")} aria-label={t("Note (optional)")} value={note} onChange={(e) => setNote(e.target.value)} />
      {(p > 0 || l > 0) && <p className="text-sm">{t("This will be recorded as a loss of")} <b className="text-destructive">{money((p + l) * c.unit_cost)}</b> {t("at cost")}{p > 0 ? ` ${t("until the supplier pays back")}` : ""}.</p>}
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
      <div className="flex gap-2 justify-end">
        <Button variant="outline" onClick={onCancel}>{t("Cancel")}</Button>
        <Button onClick={save} disabled={leftToShare !== 0}>{t("Save decision")}</Button>
      </div>
    </div>
  );
}

function ClaimCard({ d, canSettle }: { d: ReturnDecision; canSettle: boolean }) {
  const { t } = useT();
  const { settleReturn } = useStore();
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<"credited" | "refused">("credited");
  const [amount, setAmount] = useState(d.expected_credit != null ? String(d.expected_credit) : "");
  const [method, setMethod] = useState<"cash" | "bank">("bank");
  const [err, setErr] = useState("");
  const save = () => {
    const res = settleReturn(d.case_id, { outcome, amount: num(amount), method });
    if (!res.ok) setErr(res.reason);
  };
  return (
    <div className="rounded-xl border p-3 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-semibold">{d.supplier_qty} × {d.name}</div>
          <div className="text-xs text-muted-foreground">{t("Sent to")} {d.supplier} · {new Date(d.date).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}</div>
        </div>
        <div className="text-right text-xs whitespace-nowrap"><div className="text-muted-foreground">{t("Expected credit")}</div><div className="font-semibold">{d.expected_credit != null ? money(d.expected_credit) : "—"}</div>{d.expected_credit != null && d.supplier_qty > 0 && <div className="text-muted-foreground">{money(d.expected_credit / d.supplier_qty)} {t("each")}</div>}</div>
      </div>
      {!canSettle ? <p className="text-xs text-muted-foreground">{t("A supervisor or the owner records what the supplier paid back.")}</p> : open ? (
        <div className="space-y-2 border-t pt-2">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("Supplier answer")}>
            {(["credited", "refused"] as const).map((o) => <button key={o} type="button" role="radio" aria-checked={outcome === o} onClick={() => { setOutcome(o); setErr(""); }} className={`min-h-11 rounded-lg border px-2 text-sm font-medium ${outcome === o ? "border-primary bg-primary/10" : ""}`}>{o === "credited" ? t("Supplier paid back") : t("Supplier refused")}</button>)}
          </div>
          {outcome === "credited" && (
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-sm"><span className="text-xs text-muted-foreground">{t("Amount (TZS)")}</span><Input type="number" inputMode="numeric" min={0} value={amount} onChange={(e) => { setAmount(e.target.value); setErr(""); }} /></label>
              <label className="space-y-1 text-sm"><span className="text-xs text-muted-foreground">{t("Received in")}</span>
                <select aria-label={t("Received in")} className="w-full h-10 border rounded-md bg-background px-2" value={method} onChange={(e) => setMethod(e.target.value as "cash" | "bank")}><option value="bank">{t("Bank or mobile money")}</option><option value="cash">{t("Cash in the drawer")}</option></select>
              </label>
            </div>
          )}
          {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
          <div className="flex gap-2 justify-end"><Button variant="outline" onClick={() => setOpen(false)}>{t("Cancel")}</Button><Button onClick={save}>{t("Save")}</Button></div>
        </div>
      ) : <Button variant="outline" className="h-11 w-full sm:w-auto" onClick={() => setOpen(true)}>{t("Record the supplier's answer")}</Button>}
    </div>
  );
}
