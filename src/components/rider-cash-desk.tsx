import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, HandCoins, Printer } from "lucide-react";
import { useStore, formatTZS, type Order } from "@/lib/store";
import { handoverSlip, planHandover, riderDebt, riderDesk, type RiderAccount, type RiderHandover } from "@/lib/delivery";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Paged } from "@/components/paged";
import { SheetDialog as Dialog } from "@/components/sheet-dialog";

/* The rider cash desk: the cashier counts what a rider hands over. Less than expected leaves the difference as the
   rider's debt; more pays his old debt. A supervisor or the owner can clear a debt as a loss. All rules: delivery.ts. */

const SHORT_REASONS = ["Gave wrong change", "Customer paid less", "Rider spent it", "Lost or stolen", "Other"] as const;

function useNow(ms = 60_000) {
  const [n, setN] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return n;
}

const age = (t: number, now: number) => {
  const m = Math.max(0, Math.round((now - t) / 60000));
  return m < 60 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} days`;
};

/** Everything the desk shows, worked out from the board's online orders and the store's handover rows. */
export function useRiderDesk(orders: Order[]) {
  const { store, riderHandovers } = useStore();
  const now = useNow();
  const desk = useMemo(
    () => riderDesk(orders, riderHandovers, { now, limit: store?.rider_cash_limit, hours: store?.rider_cash_hours }),
    [orders, riderHandovers, now, store?.rider_cash_limit, store?.rider_cash_hours],
  );
  return { desk, now };
}

/** Top-of-board line: how much cash riders hold and owe. Tap to jump to the desk. */
export function RiderCashBadge({ orders }: { orders: Order[] }) {
  const { desk } = useRiderDesk(orders);
  if (desk.held <= 0 && desk.debt <= 0) return null;
  const hot = desk.needAttention > 0;
  return (
    <button
      type="button"
      onClick={() => document.getElementById("rider-cash-desk")?.scrollIntoView({ behavior: "smooth", block: "start" })}
      className={`mb-3 w-full rounded-xl border p-3 text-left text-sm flex items-center gap-3 ${hot ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-amber-300 bg-amber-50 text-amber-900"}`}
    >
      <HandCoins className="w-5 h-5 shrink-0" />
      <span className="min-w-0">
        <b>Riders hold {formatTZS(desk.held)}</b>
        {desk.riders.filter((r) => r.held > 0).length > 0 && <> · {desk.riders.filter((r) => r.held > 0).length} rider{desk.riders.filter((r) => r.held > 0).length === 1 ? "" : "s"}</>}
        {desk.debt > 0 && <> · owe {formatTZS(desk.debt)}</>}
        {hot && <> · {desk.needAttention} need{desk.needAttention === 1 ? "s" : ""} attention</>}
      </span>
    </button>
  );
}

function debtAt(handovers: RiderHandover[], h: RiderHandover) {
  return riderDebt(handovers.filter((x) => x.rider_id === h.rider_id && x.created_at <= h.created_at), h.rider_id);
}

function printSlip(h: RiderHandover, orders: Order[], storeName: string, debtAfter: number) {
  const w = window.open("", "_blank");
  if (!w) return;
  const ids = new Set(h.payment_ids);
  const lines = orders
    .filter((o) => (o.payments ?? []).some((p) => ids.has(p.id)))
    .map((o) => ({ receipt: o.receipt_no ?? o.id, customer: o.customer_name ?? "", amount: (o.payments ?? []).filter((p) => ids.has(p.id)).reduce((s, p) => s + p.amount, 0) }));
  w.document.title = `Handover ${h.rider_name}`;
  const pre = w.document.createElement("pre");
  pre.style.font = "14px monospace";
  pre.textContent = handoverSlip(h, { storeName, lines, debtAfter }).join("\n");
  w.document.body.appendChild(pre);
  w.print();
}

export function RiderCashDesk({ orders, riders }: { orders: Order[]; riders: { id: string; full_name: string }[] }) {
  const { store, can, riderHandovers } = useStore();
  const { desk, now } = useRiderDesk(orders);
  const [receiving, setReceiving] = useState<RiderAccount | null>(null);
  const [clearing, setClearing] = useState<RiderAccount | null>(null);
  const nameOf = (id: string) => riders.find((r) => r.id === id)?.full_name ?? riderHandovers.find((h) => h.rider_id === id)?.rider_name ?? "Rider";
  return (
    <aside id="rider-cash-desk" className="rounded-xl border bg-card p-4 h-fit scroll-mt-20">
      <h2 className="font-bold flex items-center gap-2"><HandCoins className="w-5 h-5 text-primary" />Rider cash</h2>
      <p className="text-xs text-muted-foreground mt-1">Count the cash with the rider. If some is missing, it stays as his debt until the owner clears it.</p>
      <ul className="mt-3 grid gap-2">
        {desk.riders.length === 0 && <li className="text-sm text-muted-foreground">No rider holds cash or owes money.</li>}
        {desk.riders.map((r) => (
          <li key={r.rider_id} className={`rounded-lg border p-3 ${r.overdue || r.over_limit ? "border-destructive/50" : ""}`}>
            <div className="flex justify-between gap-2"><span className="font-semibold truncate">{nameOf(r.rider_id)}</span>{r.held > 0 && <span className="font-bold text-destructive">{formatTZS(r.held)}</span>}</div>
            {r.held > 0 && (
              <div className="text-xs text-muted-foreground">
                {r.open.length} deliver{r.open.length === 1 ? "y" : "ies"}{r.oldest_at > 0 && <> · oldest {age(r.oldest_at, now)} ago</>}
              </div>
            )}
            {(r.overdue || r.over_limit) && (
              <div className="mt-1 text-xs font-semibold text-destructive flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" />{r.over_limit ? `Holds more than ${formatTZS(store?.rider_cash_limit ?? 0)}` : `Holding cash for over ${store?.rider_cash_hours ?? 12} hours`}
              </div>
            )}
            {r.debt > 0 && <div className="mt-1 inline-block rounded-full bg-amber-100 text-amber-900 text-xs font-semibold px-2 py-0.5">Owes {formatTZS(r.debt)} from earlier</div>}
            <div className="mt-2 flex gap-2">
              <Button className="h-11 flex-1" onClick={() => setReceiving(r)}>{r.held > 0 ? `Receive ${formatTZS(r.held)}` : "Receive payment"}</Button>
              {r.debt > 0 && can("finance.edit") && <Button variant="outline" className="h-11" onClick={() => setClearing(r)}>Clear debt</Button>}
            </div>
          </li>
        ))}
      </ul>
      <details className="mt-5 group">
        <summary className="cursor-pointer select-none font-semibold text-sm">History{riderHandovers.length > 0 ? ` (${riderHandovers.length})` : ""}</summary>
      {riderHandovers.length === 0 ? <p className="text-sm text-muted-foreground mt-1">None yet.</p> : (
        <Paged items={riderHandovers} size={10}>{(shown) => (
          <ul className="mt-2 text-sm divide-y">
            {shown.map((h) => (
              <li key={h.id} className="py-2">
                {(h.written_off ?? 0) > 0 ? (
                  <>
                    <div className="flex justify-between gap-2"><span className="truncate">{h.rider_name}</span><b>Cleared {formatTZS(h.written_off ?? 0)}</b></div>
                    <div className="text-xs text-muted-foreground">Debt cleared as a loss by {h.received_by_name} · {new Date(h.created_at).toLocaleString()}{h.reason ? ` · ${h.reason}` : ""}</div>
                  </>
                ) : (
                  <>
                    <div className="flex justify-between gap-2"><span className="truncate">{h.rider_name}</span><b>{formatTZS(h.amount)}</b></div>
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      {(h.short ?? 0) > 0 && <span className="rounded-full bg-amber-100 text-amber-900 text-xs font-semibold px-2 py-0.5">Short {formatTZS(h.short ?? 0)}</span>}
                      {(h.paid_debt ?? 0) > 0 && <span className="rounded-full bg-blue-100 text-blue-900 text-xs font-semibold px-2 py-0.5">Debt paid {formatTZS(h.paid_debt ?? 0)}</span>}
                    </div>
                    <div className="text-xs text-muted-foreground">Received by {h.received_by_name}{h.received_by_role ? ` (${h.received_by_role})` : ""} · {new Date(h.created_at).toLocaleString()}{h.reason ? ` · ${h.reason}` : ""}</div>
                    <button type="button" className="mt-0.5 text-xs font-semibold text-primary inline-flex items-center gap-1" onClick={() => printSlip(h, orders, store?.name ?? "", debtAt(riderHandovers, h))}><Printer className="w-3.5 h-3.5" />Slip</button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}</Paged>
      )}
      </details>
      {receiving && <HandoverDialog acct={receiving} name={nameOf(receiving.rider_id)} orders={orders} onClose={() => setReceiving(null)} />}
      {clearing && <ClearDebtDialog acct={clearing} name={nameOf(clearing.rider_id)} onClose={() => setClearing(null)} />}
    </aside>
  );
}

function HandoverDialog({ acct, name, orders, onClose }: { acct: RiderAccount; name: string; orders: Order[]; onClose: () => void }) {
  const { receiveRiderCash, riderHandovers, store } = useStore();
  const [counted, setCounted] = useState(acct.held > 0 ? String(acct.held) : "");
  const [reason, setReason] = useState("");
  const [other, setOther] = useState("");
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [done, setDone] = useState<{ id: string; amount: number; short: number; paid: number } | null>(null);
  const plan = planHandover({ expected: acct.held, debt: acct.debt, counted: counted.trim() === "" ? Number.NaN : Number(counted) });
  const why = reason === "Other" ? other.trim() : reason;
  const needReason = plan.ok && plan.short > 0;
  const ready = plan.ok && pin.length > 0 && (!needReason || !!why);
  const lines = acct.open.map((p) => { const o = orders.find((x) => x.id === p.order_id); return { id: p.payment_id, receipt: o?.receipt_no ?? p.order_id, customer: o?.customer_name ?? "", amount: p.amount }; });

  if (done) {
    const h = riderHandovers.find((x) => x.id === done.id);
    return (
      <Dialog title="Cash received" onClose={onClose}>
        <div className="mt-3 rounded-xl bg-emerald-50 text-emerald-800 p-4 text-center">
          <Check className="w-8 h-8 mx-auto" />
          <div className="mt-1 text-lg font-bold">{formatTZS(done.amount)} from {name}</div>
          {done.short > 0 && <p className="mt-1 text-sm text-amber-800">{formatTZS(done.short)} is short. It is now {name}'s debt.</p>}
          {done.paid > 0 && <p className="mt-1 text-sm">{formatTZS(done.paid)} went toward his earlier debt.</p>}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          {h && <Button variant="outline" className="h-11" onClick={() => printSlip(h, orders, store?.name ?? "", debtAt(riderHandovers, h))}><Printer className="w-4 h-4 mr-1" />Print slip</Button>}
          <Button className="h-11" onClick={onClose}>Done</Button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title={`Receive cash from ${name}`} onClose={onClose}>
      {lines.length > 0 && (
        <ul className="mt-3 max-h-40 overflow-y-auto text-sm divide-y rounded-lg border">
          {lines.map((l) => <li key={l.id} className="flex justify-between gap-2 px-3 py-1.5"><span className="min-w-0 truncate">{l.receipt} · {l.customer}</span><span className="shrink-0">{formatTZS(l.amount)}</span></li>)}
        </ul>
      )}
      <div className="mt-3 flex justify-between text-sm"><span className="text-muted-foreground">{acct.held > 0 ? "Cash he should hand over" : "He owes from earlier"}</span><b>{formatTZS(acct.held > 0 ? acct.held : acct.debt)}</b></div>
      {acct.held > 0 && acct.debt > 0 && <div className="mt-1 flex justify-between text-sm"><span className="text-muted-foreground">Also owes from earlier</span><b>{formatTZS(acct.debt)}</b></div>}
      <label className="block mt-3 text-sm font-semibold" htmlFor="counted">{acct.held > 0 ? "Cash you counted (TZS)" : "Amount he is paying now (TZS)"}</label>
      <Input id="counted" type="number" inputMode="numeric" min={0} className="h-14 mt-1 text-xl font-bold" value={counted} onChange={(e) => { setCounted(e.target.value); setErr(""); }} autoFocus />
      <p className={`mt-2 rounded-lg p-2.5 text-sm font-semibold ${!plan.ok ? "bg-destructive/10 text-destructive" : plan.kind === "short" ? "bg-amber-50 text-amber-900" : plan.kind === "payback" ? "bg-blue-50 text-blue-900" : "bg-emerald-50 text-emerald-800"}`}>
        {plan.ok ? plan.message : plan.reason}
      </p>
      {needReason && (
        <div className="mt-3">
          <div className="text-sm font-semibold">Why is it short? (required)</div>
          <div className="mt-1 grid grid-cols-2 gap-2">
            {SHORT_REASONS.map((r) => <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(r)} className={`min-h-11 rounded-xl border-2 px-2 text-sm font-semibold ${reason === r ? "border-primary bg-primary/5" : "bg-card"}`}>{r}</button>)}
          </div>
          {reason === "Other" && <Input className="h-11 mt-2" placeholder="Write the reason" value={other} onChange={(e) => setOther(e.target.value)} />}
        </div>
      )}
      <label className="block mt-3 text-sm font-semibold" htmlFor="rider-pin">Rider types his own PIN</label>
      <Input id="rider-pin" type="password" inputMode="numeric" autoComplete="off" className="h-11 mt-1" placeholder="Rider PIN" value={pin} onChange={(e) => { setPin(e.target.value.replace(/\D/g, "").slice(0, 6)); setErr(""); }} />
      {err && <p className="text-sm text-destructive mt-2">{err}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" className="h-11" onClick={onClose}>Back</Button>
        <Button className="h-11" disabled={!ready} onClick={() => {
          if (!plan.ok) return;
          const r = receiveRiderCash(acct.rider_id, pin, { counted: plan.counted, reason: why || undefined });
          if (r.ok) setDone({ id: r.handover_id, amount: r.amount, short: r.short, paid: r.paid_debt });
          else setErr(r.reason);
        }}>Receive {plan.ok ? formatTZS(plan.counted) : ""}</Button>
      </div>
    </Dialog>
  );
}

function ClearDebtDialog({ acct, name, onClose }: { acct: RiderAccount; name: string; onClose: () => void }) {
  const { writeOffRiderDebt } = useStore();
  const [amount, setAmount] = useState(String(acct.debt));
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  return (
    <Dialog title={`Clear ${name}'s debt`} onClose={onClose}>
      <p className="text-sm text-muted-foreground mt-1">He owes {formatTZS(acct.debt)}. Clearing it records the amount as a loss in Other expenses. No cash moves, and it cannot be undone.</p>
      <label className="block mt-3 text-sm font-semibold" htmlFor="clear-amount">Amount to clear (TZS)</label>
      <Input id="clear-amount" type="number" inputMode="numeric" min={0} className="h-12 mt-1 text-lg font-bold" value={amount} onChange={(e) => { setAmount(e.target.value); setErr(""); }} />
      <Input className="h-11 mt-3" placeholder="Reason (required)" value={reason} onChange={(e) => { setReason(e.target.value); setErr(""); }} />
      {err && <p className="text-sm text-destructive mt-2">{err}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" className="h-11" onClick={onClose}>Back</Button>
        <Button variant="destructive" className="h-11" onClick={() => { const r = writeOffRiderDebt(acct.rider_id, Number(amount), reason); if (r.ok) onClose(); else setErr(r.reason); }}>Clear {formatTZS(Number(amount) || 0)}</Button>
      </div>
    </Dialog>
  );
}
