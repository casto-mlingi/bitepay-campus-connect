/**
 * Supermarket-style online shop for customers: instant search, categories,
 * pictures, paged grid, and a checkout that prices delivery by distance.
 * The server re-prices everything (online-order.ts); this screen only shows it.
 */
import { Link } from "@tanstack/react-router";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Search, Plus, Minus, Trash2, ShoppingCart, MapPin, LocateFixed, Bike, Store as StoreIcon, Wallet, Smartphone, Banknote, CheckCircle2, Copy, Clock, Gift, ArrowLeft } from "lucide-react";
import { useStore, formatTZS, type Product, type Order, type DeliveryType } from "@/lib/store";
import { storeFeatures } from "@/lib/store-modules";
import { activeLipaNumbers, LIPA_PROVIDERS } from "@/lib/lipa-numbers";
import { deliveryQuote, paymentOptions, parseLocation, deliveryStage, STAGE_LABEL, outstanding, type GeoPoint, type OnlinePayment, type DeliveryStage } from "@/lib/delivery";
import { checkOrderPayment, submitOrderReceipt } from "@/lib/online-order.functions";
import { Button } from "@/components/ui/button";
import { saleTax, taxMode } from "@/lib/vat";
import { Input } from "@/components/ui/input";

const PAGE = 40;
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Every word must appear in the name, category, barcode or SKU; names starting with the query come first. */
export function searchProducts(list: Product[], query: string, category: string): Product[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  const hits = list.filter((p) => {
    if (category !== "All" && (p.category || "Other") !== category) return false;
    if (!words.length) return true;
    const hay = norm(`${p.name} ${p.category ?? ""} ${p.barcode ?? ""} ${p.sku ?? ""}`);
    return words.every((w) => hay.includes(w));
  });
  if (!words.length) return hits.sort((a, b) => a.name.localeCompare(b.name));
  const q = norm(query.trim());
  return hits.sort((a, b) => Number(!norm(a.name).startsWith(q)) - Number(!norm(b.name).startsWith(q)) || a.name.localeCompare(b.name));
}

export function ShopView() {
  const { products, cart, addToCart, setQty, store } = useStore();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [limit, setLimit] = useState(PAGE);
  const q = useDeferredValue(query);
  const live = useMemo(() => products.filter((p) => !p.archived_at && p.price > 0), [products]);
  const categories = useMemo(() => {
    const count = new Map<string, number>();
    for (const p of live) count.set(p.category || "Other", (count.get(p.category || "Other") ?? 0) + 1);
    return ["All", ...[...count].sort((a, b) => b[1] - a[1]).map(([c]) => c)];
  }, [live]);
  const found = useMemo(() => searchProducts(live, q, category), [live, q, category]);
  useEffect(() => setLimit(PAGE), [q, category]);
  const shown = found.slice(0, limit);
  const cartTotal = cart.reduce((s, c) => s + c.product.price * c.qty, 0);
  const cartCount = cart.reduce((s, c) => s + c.qty, 0);
  const features = storeFeatures(store);
  const loyalty = store?.loyalty_percentage ?? 1;
  const plusVat = taxMode(store) === "exclusive";

  return (
    <>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0"><p className="text-sm text-muted-foreground">Shop online</p><h1 className="text-2xl font-bold truncate">{store?.name}</h1></div>
      </div>
      {features.prepaidWallet && loyalty > 0 && (
        <Link to="/topup" className="mt-3 flex items-center gap-2 rounded-2xl bg-success/10 text-success px-4 py-2.5 text-sm font-semibold"><Gift className="w-4 h-4 shrink-0" />Pay from your wallet and get {loyalty}% back on every order</Link>
      )}
      <div className="sticky top-14 z-30 -mx-4 px-4 pt-3 pb-2 bg-background">
        <div className="flex items-center gap-2 bg-surface border rounded-2xl px-4 h-12">
          <Search className="w-4 h-4 text-muted-foreground" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search products, brands or barcode" aria-label="Search products" className="flex-1 bg-transparent outline-none text-sm min-w-0" />
          {query && <button onClick={() => setQuery("")} className="text-xs text-muted-foreground">Clear</button>}
        </div>
        <div className="mt-2 -mx-4 px-4 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          {categories.map((c) => (
            <button key={c} onClick={() => setCategory(c)} className={`shrink-0 h-9 px-3.5 rounded-full text-sm font-semibold border ${category === c ? "bg-primary text-primary-foreground border-primary" : "bg-surface"}`}>{c}</button>
          ))}
        </div>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{found.length.toLocaleString()} product{found.length === 1 ? "" : "s"}</p>
      <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-3">
        {shown.map((p) => {
          const qty = cart.find((c) => c.product.id === p.id)?.qty ?? 0;
          return <ShopCard key={p.id} p={p} qty={qty} plusVat={plusVat && (p.tax_code ?? "A") === "A"} onAdd={() => addToCart(p)} onQty={(n) => setQty(p.id, n)} />;
        })}
      </div>
      {found.length === 0 && <div className="mt-10 text-center text-muted-foreground text-sm">No products match. Try another word.</div>}
      {found.length > limit && <Button variant="outline" className="mt-4 w-full h-11 rounded-xl" onClick={() => setLimit((n) => n + PAGE)}>Show more ({(found.length - limit).toLocaleString()} left)</Button>}
      {cartCount > 0 && (
        <Link to="/cart" className="fixed left-1/2 -translate-x-1/2 bottom-20 z-40 w-[calc(100%-2rem)] max-w-lg bg-primary text-primary-foreground rounded-2xl px-5 py-3.5 flex items-center justify-between shadow-xl">
          <span className="flex items-center gap-3 font-semibold"><ShoppingCart className="w-5 h-5" />Basket · {cartCount} item{cartCount === 1 ? "" : "s"}</span>
          <span className="font-bold">{formatTZS(cartTotal)}</span>
        </Link>
      )}
    </>
  );
}

function ShopCard({ p, qty, plusVat, onAdd, onQty }: { p: Product; qty: number; plusVat?: boolean; onAdd: () => void; onQty: (n: number) => void }) {
  return (
    <div className="bg-surface border rounded-2xl p-2.5 flex flex-col min-w-0">
      {p.image ? <img src={p.image} alt={p.name} loading="lazy" className="aspect-square rounded-xl w-full object-contain bg-white" />
        : <div className={`aspect-square rounded-xl bg-gradient-to-br ${p.gradient || "from-slate-100 to-slate-200"} grid place-items-center text-5xl`}>{p.emoji || "🛒"}</div>}
      <div className="mt-2 flex-1 min-w-0">
        <div className="font-semibold text-sm leading-tight line-clamp-2">{p.name}</div>
        {p.category && <div className="text-[11px] text-muted-foreground truncate mt-0.5">{p.category}</div>}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-1">
        <div className="font-bold text-sm whitespace-nowrap">{formatTZS(p.price)}{plusVat && <span className="block text-[10px] font-medium text-muted-foreground">+ VAT 18%</span>}</div>
        {qty === 0 ? (
          <button onClick={onAdd} aria-label={`Add ${p.name}`} className="w-9 h-9 rounded-full bg-primary text-primary-foreground grid place-items-center"><Plus className="w-4 h-4" /></button>
        ) : (
          <div className="flex items-center gap-1 bg-muted rounded-full">
            <button onClick={() => onQty(qty - 1)} aria-label="Decrease" className="w-8 h-8 grid place-items-center"><Minus className="w-3.5 h-3.5" /></button>
            <span className="min-w-[1.25rem] text-center font-bold text-xs">{qty}</span>
            <button onClick={() => onQty(qty + 1)} aria-label="Increase" className="w-8 h-8 grid place-items-center rounded-full bg-primary text-primary-foreground"><Plus className="w-3.5 h-3.5" /></button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- Checkout ---------------- */

const PIN_KEY = "bitepay.delivery_pin";
const PAY_LABEL: Record<OnlinePayment, { title: string; icon: React.ReactNode }> = {
  wallet: { title: "Wallet", icon: <Wallet className="w-5 h-5" /> },
  lipa: { title: "Lipa Namba now", icon: <Smartphone className="w-5 h-5" /> },
  pod: { title: "Pay on delivery", icon: <Banknote className="w-5 h-5" /> },
};

export function ShopCheckout() {
  const { currentUser, cart, setQty, store, placeOnlineOrder } = useStore();
  const [delivery, setDelivery] = useState<DeliveryType>("delivery");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [phone, setPhone] = useState(currentUser?.phone ?? "");
  const [pin, setPin] = useState<GeoPoint | null>(null);
  const [link, setLink] = useState("");
  const [locating, setLocating] = useState(false);
  const [payment, setPayment] = useState<OnlinePayment | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [placed, setPlaced] = useState<Order | null>(null);

  useEffect(() => {
    try { const saved = JSON.parse(localStorage.getItem(PIN_KEY) ?? "null"); if (saved?.address) { setAddress(saved.address); if (saved.lat != null) setPin({ lat: saved.lat, lng: saved.lng }); } } catch { /* storage blocked */ }
  }, []);

  if (placed) return <PlacedView order={placed} />;
  if (!currentUser) return null;
  const features = storeFeatures(store);
  const subtotal = cart.reduce((s, c) => s + c.product.price * c.qty, 0);
  const quote = delivery === "delivery" ? deliveryQuote(store, pin) : null;
  const fee = quote?.ok ? quote.fee : 0;
  const vat = saleTax(cart.map((c) => ({ product_id: c.product.id, price: c.product.price, qty: c.qty, tax_code: c.product.tax_code })), store, () => undefined);
  const total = vat.total + fee;
  const loyalty = store?.loyalty_percentage ?? 1;
  const options = paymentOptions(store, { signedIn: true, walletOn: features.prepaidWallet, lipaOn: activeLipaNumbers(store?.lipa_numbers).length > 0, total, delivery: delivery === "delivery" });
  const chosen = payment && options.find((o) => o.method === payment)?.allowed ? payment : null;
  const min = store?.delivery_min_order ?? 0;
  const blocked = !cart.length ? "Your basket is empty"
    : subtotal < min ? `The smallest online order is ${formatTZS(min)}`
    : delivery === "delivery" && !address.trim() ? "Add where we should deliver"
    : quote && !quote.ok ? quote.reason
    : !chosen ? "Choose how to pay"
    : chosen === "wallet" && currentUser.wallet_balance < total ? `Your wallet has ${formatTZS(currentUser.wallet_balance)}. Top up or choose another payment.`
    : null;

  const locate = () => {
    if (!navigator.geolocation) { setErr("This phone cannot share location. Paste a Google Maps link instead."); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setPin({ lat: Math.round(pos.coords.latitude * 1e6) / 1e6, lng: Math.round(pos.coords.longitude * 1e6) / 1e6 }); setLocating(false); setErr(""); },
      () => { setLocating(false); setErr("Location was not shared. Allow location, or paste a Google Maps link."); },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };
  const place = async () => {
    if (blocked || !chosen) return;
    setBusy(true); setErr("");
    const r = await placeOnlineOrder({ delivery_type: delivery, point: delivery === "delivery" ? pin : null, address: address.trim(), note, payment: chosen, phone: phone.trim() || undefined });
    setBusy(false);
    if (!r.ok) { setErr(r.reason); return; }
    if (delivery === "delivery") try { localStorage.setItem(PIN_KEY, JSON.stringify({ address: address.trim(), ...(pin ?? {}) })); } catch { /* storage blocked */ }
    setPlaced(r.order);
  };

  return (
    <>
      <div className="flex items-center gap-2">
        <Link to="/menu" className="p-2 -ml-2 rounded-lg hover:bg-muted" aria-label="Back to shop"><ArrowLeft className="w-5 h-5" /></Link>
        <h1 className="text-2xl font-bold">Checkout</h1>
      </div>
      {cart.length === 0 ? (
        <div className="mt-10 rounded-3xl border border-dashed p-10 text-center text-muted-foreground">Your basket is empty. <Link to="/menu" className="text-primary font-semibold">Shop now →</Link></div>
      ) : (
        <>
          <ul className="mt-4 bg-surface border rounded-2xl divide-y">
            {cart.map((c) => (
              <li key={c.product.id} className="p-3 flex items-center gap-3">
                <div className="flex-1 min-w-0"><div className="font-semibold text-sm truncate">{c.product.name}</div><div className="text-xs text-muted-foreground">{formatTZS(c.product.price)} each</div></div>
                <div className="flex items-center gap-1 bg-muted rounded-full">
                  <button onClick={() => setQty(c.product.id, c.qty - 1)} aria-label="Decrease" className="w-8 h-8 grid place-items-center">{c.qty === 1 ? <Trash2 className="w-4 h-4 text-destructive" /> : <Minus className="w-4 h-4" />}</button>
                  <span className="min-w-[1.25rem] text-center font-bold text-sm">{c.qty}</span>
                  <button onClick={() => setQty(c.product.id, c.qty + 1)} aria-label="Increase" className="w-8 h-8 grid place-items-center rounded-full bg-primary text-primary-foreground"><Plus className="w-4 h-4" /></button>
                </div>
                <div className="w-20 text-right font-semibold text-sm">{formatTZS(c.product.price * c.qty)}</div>
              </li>
            ))}
          </ul>

          <section className="mt-4 bg-surface border rounded-2xl p-4">
            <h2 className="font-bold mb-3">How do you want it?</h2>
            <div className="grid grid-cols-2 gap-2">
              {([["delivery", "Deliver to me", <Bike key="b" className="w-5 h-5" />], ["pickup", "I will collect", <StoreIcon key="s" className="w-5 h-5" />]] as const).map(([v, l, icon]) => (
                <button key={v} onClick={() => setDelivery(v)} aria-pressed={delivery === v} className={`h-14 rounded-xl border-2 flex items-center justify-center gap-2 text-sm font-semibold ${delivery === v ? "border-primary bg-primary/5 text-primary" : ""}`}>{icon}{l}</button>
              ))}
            </div>
            {delivery === "delivery" && (
              <div className="mt-4 grid gap-3">
                <Button type="button" variant="outline" className="h-12 rounded-xl" onClick={locate} disabled={locating}><LocateFixed className="w-4 h-4 mr-2" />{locating ? "Finding you…" : pin ? "Location set · update" : "Use my current location"}</Button>
                <Input value={link} onChange={(e) => { setLink(e.target.value); const p = parseLocation(e.target.value); if (p) setPin(p); }} placeholder="…or paste a Google Maps link" className="h-11" aria-label="Google Maps link" />
                <textarea value={address} onChange={(e) => setAddress(e.target.value)} rows={2} placeholder="Street, house / building, landmark" aria-label="Delivery address" className="w-full rounded-xl border bg-background px-3 py-2 text-sm outline-none focus:border-primary" />
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="Phone for the rider" className="h-11" aria-label="Phone for the rider" />
                <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note for the rider (optional)" className="h-11" />
                {quote && (
                  <div className={`flex items-start gap-2 rounded-xl px-3 py-2 text-sm ${quote.ok ? "bg-primary/10 text-primary" : "bg-amber-50 text-amber-800"}`}>
                    <MapPin className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{quote.ok ? (quote.km == null ? (quote.fee ? `Delivery ${formatTZS(quote.fee)}` : "Free delivery") : quote.fee ? `${quote.km} km away · delivery ${formatTZS(quote.fee)} (free within ${quote.free_km} km, then ${formatTZS(quote.per_km)} per km)` : `${quote.km} km away · free delivery`) : quote.reason}</span>
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="mt-4 bg-surface border rounded-2xl p-4">
            <h2 className="font-bold mb-3">Payment</h2>
            <div className="grid gap-2">
              {options.map((o) => (
                <button key={o.method} type="button" disabled={!o.allowed} onClick={() => setPayment(o.method)} aria-pressed={chosen === o.method}
                  className={`text-left rounded-xl border-2 p-3 flex items-start gap-3 disabled:opacity-50 ${chosen === o.method ? "border-primary bg-primary/5" : ""}`}>
                  <span className="mt-0.5 text-primary">{PAY_LABEL[o.method].icon}</span>
                  <span className="min-w-0">
                    <span className="block font-semibold">{PAY_LABEL[o.method].title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {!o.allowed ? o.reason
                        : o.method === "wallet" ? `Balance ${formatTZS(currentUser.wallet_balance)}${loyalty > 0 ? ` · get ${loyalty}% back (${formatTZS(Math.round(subtotal * loyalty / 100))})` : ""}`
                        : o.method === "lipa" ? "Pay to the store's Lipa Namba; confirmed automatically by SMS"
                        : "Pay the rider by cash or Lipa Namba when your order arrives"}
                    </span>
                  </span>
                </button>
              ))}
            </div>
            {chosen === "wallet" && currentUser.wallet_balance < total && <Link to="/topup" className="mt-2 inline-block text-sm text-primary font-semibold underline">Top up {formatTZS(total - currentUser.wallet_balance)}</Link>}
          </section>

          <section className="mt-4 bg-surface border rounded-2xl p-4 text-sm grid gap-1">
            <div className="flex justify-between"><span className="text-muted-foreground">Items</span><span>{formatTZS(subtotal)}</span></div>
            {vat.mode === "exclusive" && vat.vat > 0 && <div className="flex justify-between"><span className="text-muted-foreground">VAT 18%</span><span>{formatTZS(vat.vat)}</span></div>}
            {delivery === "delivery" && <div className="flex justify-between"><span className="text-muted-foreground">Delivery</span><span>{quote?.ok ? (fee ? formatTZS(fee) : "Free") : "—"}</span></div>}
            <div className="flex justify-between text-base font-bold border-t border-dashed pt-2 mt-1"><span>Total</span><span className="text-primary">{formatTZS(total)}</span></div>
            {vat.mode === "inclusive" && vat.vat > 0 && <div className="text-right text-xs text-muted-foreground">VAT included: {formatTZS(vat.vat)}</div>}
          </section>
          {(err || blocked) && <p className={`mt-3 text-sm ${err ? "text-destructive" : "text-muted-foreground"}`}>{err || blocked}</p>}
          <Button disabled={!!blocked || busy} onClick={() => void place()} className="w-full mt-3 h-12 rounded-xl text-base font-bold">{busy ? "Placing order…" : `Place order · ${formatTZS(total)}`}</Button>
          <p className="mt-2 text-xs text-center text-muted-foreground">Prices and stock are checked by the store when you place the order.</p>
        </>
      )}
    </>
  );
}

function PlacedView({ order }: { order: Order }) {
  return (
    <div className="py-6">
      <div className="text-center">
        <div className="w-16 h-16 rounded-full bg-success/15 text-success grid place-items-center mx-auto"><CheckCircle2 className="w-8 h-8" /></div>
        <h1 className="mt-4 text-2xl font-bold">Order received</h1>
        <p className="text-sm text-muted-foreground">{order.receipt_no} · {formatTZS(order.total_amount)}</p>
      </div>
      <div className="mt-6"><OnlineOrderTracker order={order} /></div>
      <div className="mt-6 flex gap-3 justify-center">
        <Button asChild variant="outline" className="rounded-xl"><Link to="/menu">Keep shopping</Link></Button>
        <Button asChild className="rounded-xl"><Link to="/dashboard">My orders</Link></Button>
      </div>
    </div>
  );
}

/* ---------------- Tracking ---------------- */

const STEPS: DeliveryStage[] = ["new", "packing", "packed", "on_the_way", "done"];

/** Live status for the customer; Lipa Namba orders show the numbers and take the receipt number. */
export function OnlineOrderTracker({ order: initial }: { order: Order }) {
  const { orders, stores, sync } = useStore();
  const order = orders.find((o) => o.id === initial.id) ?? initial;
  const store = stores.find((s) => s.id === order.store_id);
  const stage = deliveryStage(order);
  const [ref, setRef] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const waiting = stage === "awaiting_payment";

  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => {
      void checkOrderPayment({ data: { order_id: order.id } }).then((r) => { if (r.payment_status === "paid" || r.reversed) void sync.pullNow().catch(() => {}); }).catch(() => {});
    }, 10_000);
    return () => clearInterval(t);
  }, [waiting, order.id, sync]);

  const sendRef = async () => {
    setBusy(true); setMsg("");
    try {
      const r = await submitOrderReceipt({ data: { order_id: order.id, reference: ref.trim() } });
      if (r.payment_status === "paid") { setMsg("Payment confirmed. Thank you!"); void sync.pullNow().catch(() => {}); }
      else setMsg(r.message ?? (r.status === "expired" ? "This order expired. Place a new order." : "Saved. Waiting for the payment SMS to arrive."));
    } catch (e) { setMsg(e instanceof Error ? e.message : "Could not check. Try again."); }
    setBusy(false);
  };

  const at = STEPS.indexOf(stage === "awaiting_payment" ? "new" : stage);
  const steps = order.delivery_type === "pickup" ? STEPS.filter((s) => s !== "on_the_way") : STEPS;
  return (
    <div className="bg-surface border rounded-2xl p-4">
      <div className="flex justify-between gap-2"><b>{order.receipt_no}</b><span className="text-sm font-semibold text-primary">{order.delivery_type === "pickup" && stage === "packed" ? "Ready for pickup" : STAGE_LABEL[stage]}</span></div>
      {stage === "cancelled" ? <p className="mt-2 text-sm text-destructive">{order.cancel_reason ?? "This order was cancelled."}</p> : (
        <ol className="mt-3 grid gap-2">
          {steps.map((s) => {
            const i = STEPS.indexOf(s);
            const done = i <= at && !waiting;
            return <li key={s} className={`flex items-center gap-2 text-sm ${done ? "text-foreground font-semibold" : "text-muted-foreground"}`}><span className={`w-2.5 h-2.5 rounded-full ${done ? "bg-success" : "bg-muted-foreground/30"}`} />{s === "packed" && order.delivery_type === "pickup" ? "Ready for pickup" : s === "done" && order.delivery_type === "pickup" ? "Collected" : STAGE_LABEL[s]}</li>;
          })}
        </ol>
      )}
      {waiting && (
        <div className="mt-4 rounded-xl bg-amber-50 text-amber-900 p-3 text-sm">
          <div className="font-semibold flex items-center gap-1.5"><Clock className="w-4 h-4" />Pay {formatTZS(outstanding(order))} to confirm your order</div>
          <ul className="mt-2 grid gap-1.5">
            {activeLipaNumbers(store?.lipa_numbers).map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-2 bg-white/70 rounded-lg px-2 py-1.5">
                <span className="min-w-0"><span className="block text-xs">{LIPA_PROVIDERS[l.provider]} · {l.account_name}</span><b className="tracking-wider">{l.number}</b></span>
                <button onClick={() => void navigator.clipboard?.writeText(l.number)} className="p-2" aria-label="Copy number"><Copy className="w-4 h-4" /></button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs">We confirm automatically when the payment SMS arrives. You can also type the receipt number from your SMS. Unpaid orders are cancelled after 30 minutes.</p>
          <div className="mt-2 flex gap-2"><Input value={ref} onChange={(e) => setRef(e.target.value.toUpperCase())} placeholder="Receipt no. e.g. DK9J93CK51" className="h-10 bg-white" /><Button className="h-10" disabled={ref.trim().length < 6 || busy} onClick={() => void sendRef()}>Confirm</Button></div>
          {msg && <p className="mt-2 text-xs font-semibold">{msg}</p>}
        </div>
      )}
      {!waiting && stage !== "cancelled" && outstanding(order) === 0 && <p className="mt-3 text-sm text-success font-semibold">Paid · {order.payment_method === "wallet" ? "wallet" : order.payment_method === "lipa" ? "Lipa Namba" : "on delivery"}{(order.loyalty_earned ?? 0) > 0 ? ` · ${formatTZS(order.loyalty_earned ?? 0)} back to your wallet` : ""}</p>}
      {!waiting && stage !== "cancelled" && outstanding(order) > 0 && <p className="mt-3 text-sm">Pay <b>{formatTZS(outstanding(order))}</b> {order.delivery_type === "pickup" ? "at the counter" : "to the rider"} (cash or Lipa Namba).</p>}
      {order.rider_name && stage === "on_the_way" && <p className="mt-2 text-sm text-muted-foreground">Rider: {order.rider_name}</p>}
    </div>
  );
}
