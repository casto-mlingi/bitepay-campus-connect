import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Bike, MessageCircle, MessageSquare, Phone, MapPin, Printer, Check, X, RefreshCw, Wallet, Banknote, PackageCheck, Clock, HandCoins, AlertTriangle } from "lucide-react";
import { useStore, formatTZS, type Order } from "@/lib/store";
import { StaffShell } from "@/components/staff-shell";
import { Paged } from "@/components/paged";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { storeFeatures } from "@/lib/store-modules";
import { deliveryStage, STAGE_LABEL, outstanding, riderCash, ridersHoldingCash, mapsLink, intlPhone, customerMessage, whatsappLink, smsLink, canAssignRider, onTheRoad, FAIL_REASONS, LONG_ON_ROAD_MIN, type DeliveryStage } from "@/lib/delivery";
import { STAGE_CLS, PayChip, payState } from "@/components/delivery-badges";
import { checkOrderPayment } from "@/lib/online-order.functions";

export const Route = createFileRoute("/deliveries")({
  component: DeliveriesPage,
  head: () => ({ meta: [{ title: "Online orders & delivery — BitePay" }, { name: "description", content: "Accept, pack and deliver online orders; riders collect payment on delivery." }] }),
});

const STAGES: DeliveryStage[] = ["awaiting_payment", "new", "packing", "packed", "on_the_way", "done", "cancelled"];
const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString(); };

function DeliveriesPage() {
  const { currentUser, sessionReady, store, can, orders } = useStore();
  const navigate = useNavigate();
  useEffect(() => {
    if (sessionReady && !currentUser) navigate({ to: "/" });
    else if (currentUser && (currentUser.role !== "staff" || !(can("delivery.manage") || can("delivery.ride")))) navigate({ to: "/staff" });
  }, [sessionReady, currentUser, can, navigate]);
  if (!currentUser || currentUser.role !== "staff") return null;
  const on = storeFeatures(store).onlineOrders;
  const online = orders.filter((o) => o.channel === "online" && !o.is_reversal);
  return (
    <StaffShell active="deliveries">
      <div className="mb-4">
        <h1 className="text-2xl sm:text-3xl font-bold flex items-center gap-2"><Bike className="w-7 h-7 text-primary" /> {can("delivery.manage") ? "Online orders" : "My deliveries"}</h1>
        {!on && <p className="mt-2 text-sm rounded-lg bg-amber-50 text-amber-800 p-3">Online orders are switched off for this store. The owner can switch them on in Settings → Online orders & delivery.</p>}
      </div>
      {can("delivery.manage") ? <Board orders={online} /> : <RiderView orders={online} />}
    </StaffShell>
  );
}

/* ---------------- Counter board ---------------- */

function Board({ orders }: { orders: Order[] }) {
  const { profiles, store, riderHandovers } = useStore();
  const [checking, setChecking] = useState(false);
  const byStage = useMemo(() => {
    const m = new Map<DeliveryStage, Order[]>(STAGES.map((s) => [s, []]));
    for (const o of orders) m.get(deliveryStage(o))!.push(o);
    for (const [k, list] of m) list.sort((a, b) => (k === "done" || k === "cancelled" ? b.created_at - a.created_at : a.created_at - b.created_at));
    return m;
  }, [orders]);
  // Open on the first tab that has something in it, so a waiting order is never hidden behind an empty "New order" tab.
  const [picked, setPicked] = useState<DeliveryStage | null>(null);
  const stage: DeliveryStage = picked ?? (["new", "packing", "packed", "on_the_way", "awaiting_payment"] as const).find((k) => (byStage.get(k)?.length ?? 0) > 0) ?? "new";
  const setStage = (k: DeliveryStage) => setPicked(k);
  const riders = profiles.filter((p) => p.role === "staff" && !p.disabled && (p.memberships?.find((m) => m.store_id === store?.id)?.staff_role ?? (p.store_id === store?.id ? p.staff_role : undefined)) === "delivery");
  const waiting = byStage.get("awaiting_payment")!;

  // Lipa Namba orders: ask the server whether the payment SMS arrived (it settles the order).
  const checkPayments = async () => {
    setChecking(true);
    for (const o of waiting.slice(0, 20)) await checkOrderPayment({ data: { order_id: o.id } }).catch(() => null);
    setChecking(false);
  };
  useEffect(() => {
    if (!waiting.length) return;
    const t = setInterval(() => { void checkPayments(); }, 20_000);
    return () => clearInterval(t);
  }, [waiting.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = byStage.get(stage)!;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0">
        <RoadStrip orders={orders} onOpen={() => setStage("on_the_way")} />
        <div className="flex gap-2 overflow-x-auto pb-2 -mx-1 px-1">
          {STAGES.map((s) => {
            const n = byStage.get(s)!.length;
            return (
              <button key={s} onClick={() => setStage(s)} className={`shrink-0 h-10 px-3 rounded-full border text-sm font-semibold ${stage === s ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}>
                {STAGE_LABEL[s]}{n > 0 && s !== "done" && s !== "cancelled" ? <span className={`ml-1.5 inline-grid place-items-center min-w-5 h-5 px-1 rounded-full text-xs ${stage === s ? "bg-primary-foreground text-primary" : "bg-primary text-primary-foreground"}`}>{n}</span> : null}
              </button>
            );
          })}
        </div>
        {stage === "awaiting_payment" && waiting.length > 0 && (
          <div className="mt-2 flex items-center justify-between gap-3 rounded-lg bg-amber-50 text-amber-900 p-3 text-sm">
            <span>Checked automatically every 20 seconds. Unpaid orders are cancelled after 30 minutes and their stock returns.</span>
            <Button size="sm" variant="outline" onClick={() => void checkPayments()} disabled={checking}><RefreshCw className={`w-4 h-4 mr-1 ${checking ? "animate-spin" : ""}`} />Check</Button>
          </div>
        )}
        <div className="mt-3">
          {list.length === 0 ? <p className="py-10 text-center text-muted-foreground">Nothing here</p> : (
            <Paged items={list} size={10}>{(shown) => <div className="grid gap-3 md:grid-cols-2">{shown.map((o) => <OrderCard key={o.id} o={o} riders={riders} />)}</div>}</Paged>
          )}
        </div>
      </div>
      <RiderCashPanel orders={orders} riders={riders} handovers={riderHandovers} />
    </div>
  );
}

function OrderItems({ o }: { o: Order }) {
  return (
    <ul className="mt-2 text-sm divide-y">
      {o.items.map((i) => <li key={i.product_id} className="flex justify-between gap-2 py-1"><span className="min-w-0 truncate"><b>{i.qty}×</b> {i.name}</span><span className="shrink-0 text-muted-foreground">{formatTZS(i.price * i.qty)}</span></li>)}
      {(o.delivery_fee ?? 0) > 0 && <li className="flex justify-between py-1"><span>Delivery{o.delivery_km != null ? ` (${o.delivery_km} km)` : ""}</span><span className="text-muted-foreground">{formatTZS(o.delivery_fee ?? 0)}</span></li>}
    </ul>
  );
}

function CustomerLine({ o }: { o: Order }) {
  const { store } = useStore();
  const phone = intlPhone(o.customer_phone);
  const text = phone ? customerMessage(o as never, store?.name ?? "") : "";
  const pin = o.delivery_lat != null && o.delivery_lng != null ? { lat: o.delivery_lat, lng: o.delivery_lng } : null;
  return (
    <div className="mt-2 text-sm grid gap-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-semibold">{o.customer_name}</span>
        {o.customer_phone && <a href={`tel:+${o.customer_phone.replace(/^\+/, "")}`} className="inline-flex items-center gap-1 text-primary"><Phone className="w-3.5 h-3.5" />{o.customer_phone}</a>}
        {phone && <a href={whatsappLink(phone, text)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-emerald-700" title="Opens WhatsApp with a ready message for this order"><MessageCircle className="w-3.5 h-3.5" />WhatsApp</a>}
        {phone && <a href={smsLink(phone, text)} className="inline-flex items-center gap-1 text-primary" title="Opens SMS with a ready message for this order"><MessageSquare className="w-3.5 h-3.5" />SMS</a>}
      </div>
      {o.delivery_type === "delivery" ? (
        <div className="flex items-start gap-1.5"><MapPin className="w-4 h-4 mt-0.5 shrink-0 text-muted-foreground" /><span className="min-w-0 break-words">{o.delivery_address}{o.delivery_note ? ` · ${o.delivery_note}` : ""}{pin && <> · <a className="text-primary underline" href={mapsLink(pin)} target="_blank" rel="noopener noreferrer">Open map</a></>}</span></div>
      ) : <div className="text-muted-foreground">Customer collects at the counter</div>}
    </div>
  );
}

function printPickList(o: Order) {
  const w = window.open("", "_blank");
  if (!w) return;
  const lines = [`PICKING LIST — ${o.receipt_no ?? o.id}`, new Date(o.created_at).toLocaleString(), `${o.customer_name}${o.customer_phone ? ` · ${o.customer_phone}` : ""}`, o.delivery_type === "delivery" ? `Deliver to: ${o.delivery_address ?? ""}` : "Pickup at counter", "", ...o.items.map((i) => `[ ] ${String(i.qty).padStart(3)} × ${i.name}`), "", `Total: ${formatTZS(o.total_amount)}`, `Payment: ${(payState(o)?.text ?? "")}`];
  w.document.title = `Picking ${o.receipt_no ?? o.id}`;
  const pre = w.document.createElement("pre");
  pre.style.font = "14px monospace";
  pre.textContent = lines.join("\n");
  w.document.body.appendChild(pre);
  w.print();
}

function OrderCard({ o, riders }: { o: Order; riders: { id: string; full_name: string; phone?: string }[] }) {
  const { acceptOnlineOrder, markOrderPacked, assignRider, riderPickUp, completeDelivery, cancelOnlineOrder, failDelivery } = useStore();
  const [msg, setMsg] = useState("");
  const [cancel, setCancel] = useState(false);
  const [collect, setCollect] = useState(false);
  const [fail, setFail] = useState(false);
  const stage = deliveryStage(o);
  const riderPhone = riders.find((r) => r.id === o.rider_id)?.phone;
  const minsOut = o.out_at ? Math.round((Date.now() - o.out_at) / 60000) : 0;
  const act = (r: { ok: boolean; reason?: string }) => setMsg(r.ok ? "" : r.reason ?? "Could not save");
  return (
    <article className="rounded-xl border bg-card p-4 min-w-0">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-bold truncate">{o.receipt_no ?? o.id}</div>
          <div className="text-xs text-muted-foreground flex items-center gap-1"><Clock className="w-3 h-3" />{ago(o.created_at)} · {o.delivery_type === "delivery" ? "Delivery" : "Pickup"}</div>
        </div>
        <span className={`shrink-0 text-xs font-semibold px-2 py-1 rounded-full ${STAGE_CLS[stage]}`}>{STAGE_LABEL[stage]}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2"><PayChip o={o} /></div>
      <CustomerLine o={o} />
      <OrderItems o={o} />
      <div className="mt-2 flex justify-between items-center border-t pt-2"><span className="text-sm text-muted-foreground">Total</span><span className="font-bold">{formatTZS(o.total_amount)}</span></div>
      {o.rider_name && (
        <div className="mt-1 text-xs text-muted-foreground flex flex-wrap items-center gap-x-2">
          <span>Rider: <b>{o.rider_name}</b>{o.out_at ? ` · left ${ago(o.out_at)}` : ""}</span>
          {riderPhone && <a href={`tel:${riderPhone}`} className="inline-flex items-center gap-1 text-primary"><Phone className="w-3 h-3" />Call rider</a>}
          {stage === "on_the_way" && minsOut >= LONG_ON_ROAD_MIN && <span className="inline-flex items-center gap-1 text-amber-700 font-semibold"><AlertTriangle className="w-3 h-3" />Out for over {LONG_ON_ROAD_MIN} min</span>}
        </div>
      )}
      <LastAttempt o={o} />
      {o.cancel_reason && <div className="mt-1 text-xs text-destructive">{o.cancel_reason}</div>}
      {msg && <p className="mt-2 text-sm text-destructive">{msg}</p>}

      <div className="mt-3 flex flex-wrap gap-2">
        {stage === "new" && <Button className="h-10" onClick={() => act(acceptOnlineOrder(o.id))}><Check className="w-4 h-4 mr-1" />Accept</Button>}
        {(stage === "new" || stage === "packing") && <Button variant="outline" className="h-10" onClick={() => printPickList(o)}><Printer className="w-4 h-4 mr-1" />Picking list</Button>}
        {stage === "packing" && <Button className="h-10" onClick={() => act(markOrderPacked(o.id))}><PackageCheck className="w-4 h-4 mr-1" />Packed</Button>}
        {canAssignRider(o) && (
          <select aria-label="Rider" className="h-10 rounded-lg border bg-background px-2 text-sm min-w-0 flex-1" value={o.rider_id ?? ""} onChange={(e) => act(assignRider(o.id, e.target.value || null))}>
            <option value="">{riders.length ? "Assign a rider…" : "No riders — add one in Team"}</option>
            {riders.map((r) => <option key={r.id} value={r.id}>{r.full_name}</option>)}
          </select>
        )}
        {stage === "packed" && o.delivery_type === "delivery" && o.rider_id && <Button className="h-10" onClick={() => act(riderPickUp(o.id))}><Bike className="w-4 h-4 mr-1" />Rider left</Button>}
        {((stage === "packed" && o.delivery_type === "pickup") || stage === "on_the_way") && (
          <Button className="h-10" onClick={() => outstanding(o) > 0 ? setCollect(true) : act(completeDelivery(o.id))}><Check className="w-4 h-4 mr-1" />{o.delivery_type === "pickup" ? "Collected" : "Delivered"}</Button>
        )}
        {stage === "on_the_way" && <Button variant="outline" className="h-10 text-destructive" onClick={() => setFail(true)}><AlertTriangle className="w-4 h-4 mr-1" />Could not deliver</Button>}
        {stage !== "done" && stage !== "cancelled" && !o.out_at && <Button variant="ghost" className="h-10 text-destructive" onClick={() => setCancel(true)}><X className="w-4 h-4 mr-1" />Cancel</Button>}
      </div>
      {cancel && <ReasonDialog title={`Cancel ${o.receipt_no ?? ""}`} hint={(o.amount_paid ?? 0) > 0 ? (o.payment_method === "wallet" ? "The wallet is refunded automatically. A supervisor or the owner must do this." : "Money was received by Lipa Namba: refund the customer and a supervisor or the owner cancels here.") : "Items go back to stock."} onClose={() => setCancel(false)} onConfirm={(r) => { const res = cancelOnlineOrder(o.id, r); if (res.ok) setCancel(false); return res.ok ? null : res.reason; }} />}
      {fail && <FailDialog o={o} onClose={() => setFail(false)} onDone={(reason, note) => { const r = failDelivery(o.id, reason, note); if (r.ok) setFail(false); return r.ok ? null : r.reason; }} />}
      {collect && <CollectDialog o={o} onClose={() => setCollect(false)} onDone={(pay) => { const r = completeDelivery(o.id, pay); if (r.ok) setCollect(false); return r.ok ? null : r.reason; }} />}
    </article>
  );
}

function Dialog({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-background w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-5 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-bold text-lg">{title}</h3>
        {children}
      </div>
    </div>
  );
}

function ReasonDialog({ title, hint, onClose, onConfirm }: { title: string; hint: string; onClose: () => void; onConfirm: (reason: string) => string | null }) {
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  return (
    <Dialog title={title} onClose={onClose}>
      <p className="text-sm text-muted-foreground mt-1">{hint}</p>
      <Input className="h-11 mt-3" placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} />
      {err && <p className="text-sm text-destructive mt-2">{err}</p>}
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" className="h-11" onClick={onClose}>Back</Button><Button variant="destructive" className="h-11" onClick={() => { const e = onConfirm(reason); if (e) setErr(e); }}>Cancel order</Button></div>
    </Dialog>
  );
}

function CollectDialog({ o, onClose, onDone }: { o: Order; onClose: () => void; onDone: (pay: { tender: "cash" | "mobile"; reference?: string }) => string | null }) {
  const [tender, setTender] = useState<"cash" | "mobile">("cash");
  const [ref, setRef] = useState("");
  const [err, setErr] = useState("");
  return (
    <Dialog title={`Collect ${formatTZS(outstanding(o))}`} onClose={onClose}>
      <p className="text-sm text-muted-foreground mt-1">{o.customer_name} · {o.receipt_no}</p>
      <div className="grid grid-cols-2 gap-2 mt-3">
        {([["cash", "Cash", <Banknote key="c" className="w-5 h-5" />], ["mobile", "Lipa Namba", <Wallet key="m" className="w-5 h-5" />]] as const).map(([v, l, icon]) => (
          <button key={v} type="button" onClick={() => setTender(v)} aria-pressed={tender === v} className={`h-14 rounded-xl border-2 flex items-center justify-center gap-2 font-semibold ${tender === v ? "border-primary bg-primary/5 text-primary" : ""}`}>{icon}{l}</button>
        ))}
      </div>
      {tender === "mobile" && <Input className="h-11 mt-3" placeholder="Receipt number from the payment SMS" value={ref} onChange={(e) => setRef(e.target.value.toUpperCase())} />}
      {err && <p className="text-sm text-destructive mt-2">{err}</p>}
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" className="h-11" onClick={onClose}>Back</Button><Button className="h-11" onClick={() => { const e = onDone({ tender, reference: ref.trim() || undefined }); if (e) setErr(e); }}>Received · mark {o.delivery_type === "pickup" ? "collected" : "delivered"}</Button></div>
    </Dialog>
  );
}

/* ---------------- On the road: one line for the counter ---------------- */

function RoadStrip({ orders, onOpen }: { orders: Order[]; onOpen: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const r = useMemo(() => onTheRoad(orders, now), [orders, now]);
  if (r.count === 0) return null;
  return (
    <div className="mb-3 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-950 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="inline-flex items-center gap-1.5 font-bold"><Bike className="w-4 h-4" />{r.count} on the road</span>
        <span>{r.toCollect > 0 ? <>to collect <b>{formatTZS(r.toCollect)}</b></> : "all paid"}</span>
        <span className="text-indigo-900/80">longest {r.longest} min</span>
        {r.long > 0 && <span className="inline-flex items-center gap-1 font-semibold text-amber-800"><AlertTriangle className="w-3.5 h-3.5" />{r.long} out for over {LONG_ON_ROAD_MIN} min</span>}
        <button type="button" onClick={onOpen} className="ml-auto text-xs font-semibold underline underline-offset-2">See them</button>
      </div>
      <ul className="mt-1.5 flex flex-wrap gap-1.5">
        {r.riders.map((x) => <li key={x.rider_id} className="rounded-full bg-white/70 px-2 py-0.5 text-xs">{x.name} · {x.count}{x.toCollect > 0 ? ` · ${formatTZS(x.toCollect)}` : ""}</li>)}
      </ul>
    </div>
  );
}

function LastAttempt({ o }: { o: Order }) {
  const list = o.delivery_attempts ?? [];
  if (list.length === 0 || o.status === "completed") return null;
  const a = list[list.length - 1];
  return (
    <div className="mt-2 rounded-lg bg-amber-50 text-amber-900 text-xs p-2 flex items-start gap-1.5">
      <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
      <span>Delivery attempt failed: <b>{a.reason}</b>{a.note ? ` (${a.note})` : ""} · {a.rider_name ?? a.by_name} · {ago(a.at)}{list.length > 1 ? ` · ${list.length} attempts` : ""}. Send it again with a rider, or cancel it.</span>
    </div>
  );
}

function FailDialog({ o, onClose, onDone }: { o: Order; onClose: () => void; onDone: (reason: string, note?: string) => string | null }) {
  const [reason, setReason] = useState<string>(FAIL_REASONS[0]);
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const due = outstanding(o);
  return (
    <Dialog title={`Could not deliver ${o.receipt_no ?? ""}`} onClose={onClose}>
      <p className="text-sm text-muted-foreground mt-1">{due > 0 ? `Nothing is charged. ${formatTZS(due)} stays unpaid. ` : ""}The order goes back to the counter. They can send it again with a rider or cancel it.</p>
      <div className="grid gap-2 mt-3">
        {FAIL_REASONS.map((r) => (
          <button key={r} type="button" onClick={() => setReason(r)} aria-pressed={reason === r} className={`h-11 rounded-xl border-2 px-3 text-left text-sm font-semibold ${reason === r ? "border-primary bg-primary/5" : "bg-card"}`}>{r}</button>
        ))}
      </div>
      <Input className="h-11 mt-3" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      {err && <p className="text-sm text-destructive mt-2">{err}</p>}
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" className="h-11" onClick={onClose}>Back</Button><Button variant="destructive" className="h-11" onClick={() => { const e = onDone(reason, note.trim() || undefined); if (e) setErr(e); }}>Send back to counter</Button></div>
    </Dialog>
  );
}

/* ---------------- Rider cash: who holds it, who received it ---------------- */

function RiderCashPanel({ orders, riders, handovers }: { orders: Order[]; riders: { id: string; full_name: string }[]; handovers: { id: string; rider_id: string; rider_name: string; amount: number; payment_ids: string[]; received_by_name: string; received_by_role?: string; created_at: number }[] }) {
  const { receiveRiderCash } = useStore();
  const holding = ridersHoldingCash(orders, handovers);
  const [receiving, setReceiving] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const nameOf = (id: string) => riders.find((r) => r.id === id)?.full_name ?? handovers.find((h) => h.rider_id === id)?.rider_name ?? "Rider";
  return (
    <aside className="rounded-xl border bg-card p-4 h-fit">
      <h2 className="font-bold flex items-center gap-2"><HandCoins className="w-5 h-5 text-primary" />Rider cash</h2>
      <p className="text-xs text-muted-foreground mt-1">Cash collected on delivery stays with the rider until it is handed over here with the rider's PIN.</p>
      {ok && <p className="mt-2 text-sm text-emerald-700">{ok}</p>}
      <ul className="mt-3 grid gap-2">
        {holding.length === 0 && <li className="text-sm text-muted-foreground">No rider is holding cash.</li>}
        {holding.map((r) => (
          <li key={r.rider_id} className="rounded-lg border p-3">
            <div className="flex justify-between gap-2"><span className="font-semibold truncate">{nameOf(r.rider_id)}</span><span className="font-bold text-destructive">{formatTZS(r.total)}</span></div>
            <div className="text-xs text-muted-foreground">{r.open.length} deliver{r.open.length === 1 ? "y" : "ies"}</div>
            {receiving === r.rider_id ? (
              <div className="mt-2 grid gap-2">
                <Input type="password" inputMode="numeric" className="h-11" placeholder="Rider enters their PIN" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} />
                {err && <p className="text-sm text-destructive">{err}</p>}
                <div className="flex gap-2"><Button variant="outline" className="h-10 flex-1" onClick={() => { setReceiving(null); setPin(""); setErr(""); }}>Back</Button><Button className="h-10 flex-1" onClick={() => { const res = receiveRiderCash(r.rider_id, pin); if (res.ok) { setOk(`Received ${formatTZS(res.amount)} from ${nameOf(r.rider_id)}`); setReceiving(null); setPin(""); setErr(""); } else setErr(res.reason); }}>Confirm</Button></div>
              </div>
            ) : <Button className="mt-2 h-10 w-full" onClick={() => { setReceiving(r.rider_id); setOk(""); }}>Receive {formatTZS(r.total)}</Button>}
          </li>
        ))}
      </ul>
      <h3 className="font-semibold text-sm mt-5">Handovers</h3>
      {handovers.length === 0 ? <p className="text-sm text-muted-foreground mt-1">None yet.</p> : (
        <Paged items={handovers} size={10}>{(shown) => (
          <ul className="mt-2 text-sm divide-y">
            {shown.map((h) => <li key={h.id} className="py-2"><div className="flex justify-between gap-2"><span className="truncate">{h.rider_name}</span><b>{formatTZS(h.amount)}</b></div><div className="text-xs text-muted-foreground">Received by {h.received_by_name}{h.received_by_role ? ` (${h.received_by_role})` : ""} · {new Date(h.created_at).toLocaleString()}</div></li>)}
          </ul>
        )}</Paged>
      )}
    </aside>
  );
}

/* ---------------- Rider ---------------- */

function RiderView({ orders }: { orders: Order[] }) {
  const { currentUser, riderPickUp, completeDelivery, failDelivery, riderHandovers } = useStore();
  const [msg, setMsg] = useState("");
  const [collect, setCollect] = useState<Order | null>(null);
  const [fail, setFail] = useState<Order | null>(null);
  const me = currentUser!.id;
  const mine = orders.filter((o) => o.rider_id === me && !o.reversed);
  const active = mine.filter((o) => o.status !== "completed").sort((a, b) => a.created_at - b.created_at);
  const done = mine.filter((o) => o.status === "completed").sort((a, b) => (b.delivered_at ?? 0) - (a.delivered_at ?? 0));
  const cash = riderCash(orders, riderHandovers, me);
  const myHandovers = riderHandovers.filter((h) => h.rider_id === me);
  return (
    <div className="grid gap-4 max-w-2xl">
      <div className="rounded-xl border bg-card p-4 flex items-center justify-between gap-3">
        <div><div className="text-sm text-muted-foreground">Cash in my hand</div><div className="text-2xl font-extrabold">{formatTZS(cash.total)}</div></div>
        <p className="text-xs text-muted-foreground max-w-48 text-right">Hand it to the cashier or a supervisor. They confirm with your PIN.</p>
      </div>
      {msg && <p className="text-sm text-destructive">{msg}</p>}
      {active.length === 0 && <p className="py-8 text-center text-muted-foreground">No deliveries assigned to you right now.</p>}
      {active.map((o) => {
        const due = outstanding(o);
        const stage = deliveryStage(o);
        return (
          <article key={o.id} className="rounded-xl border bg-card p-4">
            <div className="flex justify-between gap-2"><b>{o.receipt_no}</b><span className={`text-xs font-semibold px-2 py-1 rounded-full ${STAGE_CLS[stage]}`}>{STAGE_LABEL[stage]}</span></div>
            <CustomerLine o={o} />
            <OrderItems o={o} />
            <div className={`mt-2 rounded-lg p-3 text-center font-bold ${due > 0 ? "bg-destructive/10 text-destructive" : "bg-emerald-50 text-emerald-700"}`}>{due > 0 ? `Collect ${formatTZS(due)}` : "Already paid — collect nothing"}</div>
            <div className="mt-3 grid grid-cols-1 gap-2">
              {stage === "packed" && <Button className="h-12" onClick={() => { const r = riderPickUp(o.id); setMsg(r.ok ? "" : r.reason); }}><Bike className="w-5 h-5 mr-2" />Picked up</Button>}
              {stage === "packing" && <p className="text-sm text-center text-muted-foreground">Still being packed…</p>}
              {stage === "on_the_way" && <Button className="h-12" onClick={() => { if (due > 0) setCollect(o); else { const r = completeDelivery(o.id); setMsg(r.ok ? "" : r.reason); } }}><Check className="w-5 h-5 mr-2" />Delivered</Button>}
              {stage === "on_the_way" && <Button variant="outline" className="h-11 text-destructive" onClick={() => setFail(o)}><AlertTriangle className="w-4 h-4 mr-2" />Could not deliver</Button>}
            </div>
          </article>
        );
      })}
      {fail && <FailDialog o={fail} onClose={() => setFail(null)} onDone={(reason, note) => { const r = failDelivery(fail.id, reason, note); if (r.ok) setFail(null); return r.ok ? null : r.reason; }} />}
      {collect && <CollectDialog o={collect} onClose={() => setCollect(null)} onDone={(pay) => { const r = completeDelivery(collect.id, pay); if (r.ok) setCollect(null); return r.ok ? null : r.reason; }} />}
      <section>
        <h2 className="font-bold mt-2">Delivered</h2>
        {done.length === 0 ? <p className="text-sm text-muted-foreground">Nothing yet.</p> : (
          <Paged items={done} size={10}>{(shown) => <ul className="mt-2 text-sm divide-y rounded-xl border bg-card">{shown.map((o) => <li key={o.id} className="p-3 flex justify-between gap-2"><span className="truncate">{o.receipt_no} · {o.customer_name}</span><span>{formatTZS(o.total_amount)}</span></li>)}</ul>}</Paged>
        )}
        {myHandovers.length > 0 && <>
          <h2 className="font-bold mt-4">Cash handed over</h2>
          <ul className="mt-2 text-sm divide-y rounded-xl border bg-card">{myHandovers.slice(0, 20).map((h) => <li key={h.id} className="p-3 flex justify-between gap-2"><span>To {h.received_by_name} · {new Date(h.created_at).toLocaleString()}</span><b>{formatTZS(h.amount)}</b></li>)}</ul>
        </>}
      </section>
    </div>
  );
}
