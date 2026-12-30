import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ItemIcon } from "@/components/item-icon";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { Search, Plus, Minus, Trash2, ShoppingCart, MapPin, LocateFixed, Bike, Store as StoreIcon, Smartphone, CheckCircle2, Copy, Clock, Gift, ArrowLeft, Phone, X } from "lucide-react";
import { useStore, formatTZS } from "@/lib/store";
import { publicShopInfo, publicShopProducts, placeGuestOrder, guestOrderStatus, guestSubmitReceipt, guestRiderDot } from "@/lib/public-shop.functions";
import { RiderDotCard } from "@/components/rider-dot";
import type { PublicStore, PublicProduct, GuestOrderView } from "@/lib/public-shop";
import { deliveryQuote, parseLocation, deliveryStage, STAGE_LABEL, outstanding, normalizeTzPhone, type GeoPoint, type DeliveryStage } from "@/lib/delivery";
import { saleTax, taxMode, type TaxCode } from "@/lib/vat";
import { LIPA_PROVIDERS } from "@/lib/lipa-numbers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/s/$shop")({
  validateSearch: z.object({ order: z.string().max(120).optional(), t: z.string().max(64).optional() }),
  component: PublicShopPage,
  head: () => ({ meta: [{ title: "Shop online — BytePay" }, { name: "description", content: "Browse the store, order online and pay by Lipa Namba. Delivery to your door." }, { property: "og:title", content: "Shop online" }, { property: "og:type", content: "website" }] }),
});

type Line = { id: string; name: string; price: number; qty: number; tax_code?: string };
const PAGE = 40;
const cartKey = (slug: string) => `bitepay.guestcart.${slug.slice(-6)}`;
const ordersKey = (slug: string) => `bitepay.guestorders.${slug.slice(-6)}`;
const load = <T,>(k: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? "") as T; } catch { return fallback; } };
const save = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked */ } };

function PublicShopPage() {
  const { shop } = Route.useParams();
  const { order, t } = Route.useSearch();
  const { currentUser, sessionReady, setSelectedCanteen } = useStore();
  const navigate = useNavigate();
  const [info, setInfo] = useState<PublicStore | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    publicShopInfo({ data: { slug: shop } }).then(setInfo).catch((e) => setError(e instanceof Error ? e.message : "This shop link is not active"));
  }, [shop]);

  // Signed in: staff of this store go to the till, customers to their account shop (wallet, pay on delivery).
  useEffect(() => {
    if (!sessionReady || !currentUser || !info || order) return;
    const works = currentUser.role === "staff" && (currentUser.store_id === info.id || currentUser.memberships?.some((m) => m.store_id === info.id));
    if (works) navigate({ to: "/pos" });
    else if (currentUser.role === "customer") { setSelectedCanteen(info.id); navigate({ to: "/menu" }); }
  }, [sessionReady, currentUser, info, order, navigate, setSelectedCanteen]);

  if (error) return <Shell><div className="mt-16 text-center"><h1 className="text-xl font-bold">{error}</h1><p className="mt-2 text-muted-foreground">Ask the store for its current link.</p></div></Shell>;
  if (!info) return <Shell><div className="mt-16 text-center text-muted-foreground">Loading the shop…</div></Shell>;
  if (order && t) return <Shell info={info}><Tracker slug={shop} orderId={order} token={t} info={info} /></Shell>;
  return <ShopFront slug={shop} info={info} />;
}

function Shell({ info, children, right }: { info?: PublicStore; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 bg-background/95 backdrop-blur border-b">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center gap-3">
          {info?.logo ? <img src={info.logo} alt="" className="w-10 h-10 rounded-lg object-contain bg-white border" /> : <div className="w-10 h-10 rounded-lg bg-primary/10 text-primary grid place-items-center"><StoreIcon className="w-5 h-5" /></div>}
          <div className="min-w-0 flex-1"><div className="font-bold truncate">{info?.name ?? "Shop"}</div>{info?.location && <div className="text-xs text-muted-foreground truncate">{info.location}</div>}</div>
          {right}
        </div>
      </header>
      <main className="max-w-5xl mx-auto px-4 pb-28">{children}</main>
    </div>
  );
}

function ShopFront({ slug, info }: { slug: string; info: PublicStore }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [items, setItems] = useState<PublicProduct[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [basket, setBasket] = useState<Line[]>(() => load<Line[]>(cartKey(slug), []));
  const [checkout, setCheckout] = useState(false);
  const reqId = useRef(0);
  const recentOrders = load<{ id: string; t: string; receipt: string; at: number }[]>(ordersKey(slug), []).filter((o) => Date.now() - o.at < 3 * 86400_000);

  useEffect(() => save(cartKey(slug), basket), [slug, basket]);
  const fetchPage = useCallback(async (offset: number) => {
    const id = ++reqId.current;
    setLoading(true);
    try {
      const r = await publicShopProducts({ data: { slug, q: query, category, offset, limit: PAGE } });
      if (id !== reqId.current) return;
      setTotal(r.total);
      setItems((prev) => (offset ? [...prev, ...r.items] : r.items));
    } catch { /* keep what is shown */ }
    if (id === reqId.current) setLoading(false);
  }, [slug, query, category]);
  useEffect(() => { const h = setTimeout(() => void fetchPage(0), query ? 250 : 0); return () => clearTimeout(h); }, [fetchPage, query]);

  const qtyOf = (id: string) => basket.find((l) => l.id === id)?.qty ?? 0;
  const setQty = (p: { id: string; name: string; price: number; tax_code?: string }, qty: number) => setBasket((prev) => {
    const rest = prev.filter((l) => l.id !== p.id);
    return qty > 0 ? [...rest, { id: p.id, name: p.name, price: p.price, tax_code: p.tax_code, qty: Math.min(999, qty) }] : rest;
  });
  const count = basket.reduce((s, l) => s + l.qty, 0);
  const plusVat = taxMode(info.vat) === "exclusive";

  if (checkout) return <Shell info={info}><GuestCheckout slug={slug} info={info} basket={basket} setQty={(l, q) => setQty(l, q)} onBack={() => setCheckout(false)} onPlaced={() => setBasket([])} /></Shell>;
  return (
    <Shell info={info} right={<button onClick={() => count && setCheckout(true)} className="relative h-10 px-3 rounded-full bg-primary text-primary-foreground flex items-center gap-2 text-sm font-semibold" aria-label="Basket"><ShoppingCart className="w-4 h-4" />{count > 0 && <span>{count}</span>}</button>}>
      {recentOrders.length > 0 && (
        <div className="mt-3 rounded-xl border bg-card p-3 text-sm">
          <div className="font-semibold mb-1">Your recent orders</div>
          <div className="flex flex-wrap gap-2">{recentOrders.slice(0, 3).map((o) => <Link key={o.id} to="/s/$shop" params={{ shop: slug }} search={{ order: o.id, t: o.t }} className="px-3 h-9 inline-flex items-center rounded-full border text-primary font-medium">{o.receipt}</Link>)}</div>
        </div>
      )}
      {info.wallets && info.loyalty > 0 && <Link to="/" className="mt-3 flex items-center gap-2 rounded-2xl bg-success/10 text-success px-4 py-2.5 text-sm font-semibold"><Gift className="w-4 h-4 shrink-0" />Open a free account: pay from a wallet and get {info.loyalty}% back on every order</Link>}
      <div className="sticky top-16 z-30 -mx-4 px-4 pt-3 pb-2 bg-background">
        <div className="flex items-center gap-2 bg-surface border rounded-2xl px-4 h-12">
          <Search className="w-4 h-4 text-muted-foreground" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search products, brands or barcode" aria-label="Search products" className="flex-1 bg-transparent outline-none text-sm min-w-0" />
          {query && <button onClick={() => setQuery("")} aria-label="Clear search"><X className="w-4 h-4 text-muted-foreground" /></button>}
        </div>
        <div className="mt-2 -mx-4 px-4 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          {[{ name: "All", count: info.total }, ...info.categories].map((c) => (
            <button key={c.name} onClick={() => setCategory(c.name)} className={`shrink-0 h-9 px-3.5 rounded-full text-sm font-semibold border ${category === c.name ? "bg-primary text-primary-foreground border-primary" : "bg-surface"}`}>{c.name}</button>
          ))}
        </div>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{loading && !items.length ? "Loading…" : `${total.toLocaleString()} product${total === 1 ? "" : "s"}`}</p>
      <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {items.map((p) => {
          const qty = qtyOf(p.id);
          return (
            <div key={p.id} className={`bg-surface border rounded-2xl p-2.5 flex flex-col min-w-0 ${p.in_stock ? "" : "opacity-60"}`}>
              {p.image ? <img src={p.image} alt={p.name} loading="lazy" className="aspect-square rounded-xl w-full object-contain bg-white" />
                : <div className={`aspect-square rounded-xl bg-gradient-to-br ${p.gradient || "from-slate-100 to-slate-200"} grid place-items-center text-5xl`}><ItemIcon emoji={p.emoji || "🛒"} /></div>}
              <div className="mt-2 flex-1 min-w-0"><div className="font-semibold text-sm leading-tight line-clamp-2">{p.name}</div><div className="text-[11px] text-muted-foreground truncate mt-0.5">{p.category}</div></div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-1">
                <div className="font-bold text-sm whitespace-nowrap">{formatTZS(p.price)}{plusVat && (p.tax_code ?? "A") === "A" && <span className="block text-[10px] font-medium text-muted-foreground">+ VAT 18%</span>}</div>
                {!p.in_stock ? <span className="text-xs font-semibold text-muted-foreground">Out of stock</span>
                  : qty === 0 ? <button onClick={() => setQty(p, 1)} aria-label={`Add ${p.name}`} className="w-9 h-9 rounded-full bg-primary text-primary-foreground grid place-items-center"><Plus className="w-4 h-4" /></button>
                  : <div className="flex items-center gap-1 bg-muted rounded-full">
                      <button onClick={() => setQty(p, qty - 1)} aria-label="Decrease" className="w-8 h-8 grid place-items-center"><Minus className="w-3.5 h-3.5" /></button>
                      <span className="min-w-[1.25rem] text-center font-bold text-xs">{qty}</span>
                      <button onClick={() => setQty(p, qty + 1)} aria-label="Increase" className="w-8 h-8 grid place-items-center rounded-full bg-primary text-primary-foreground"><Plus className="w-3.5 h-3.5" /></button>
                    </div>}
              </div>
            </div>
          );
        })}
      </div>
      {!loading && items.length === 0 && <div className="mt-10 text-center text-muted-foreground text-sm">No products match. Try another word.</div>}
      {items.length < total && <Button variant="outline" disabled={loading} className="mt-4 w-full h-11 rounded-xl" onClick={() => void fetchPage(items.length)}>{loading ? "Loading…" : `Show more (${(total - items.length).toLocaleString()} left)`}</Button>}
      {count > 0 && (
        <button onClick={() => setCheckout(true)} className="fixed left-1/2 -translate-x-1/2 bottom-5 z-40 w-[calc(100%-2rem)] max-w-lg bg-primary text-primary-foreground rounded-2xl px-5 py-3.5 flex items-center justify-between shadow-xl">
          <span className="flex items-center gap-3 font-semibold"><ShoppingCart className="w-5 h-5" />Basket · {count} item{count === 1 ? "" : "s"}</span>
          <span className="font-bold">{formatTZS(basket.reduce((s, l) => s + l.price * l.qty, 0))}</span>
        </button>
      )}
    </Shell>
  );
}

function GuestCheckout({ slug, info, basket, setQty, onBack, onPlaced }: { slug: string; info: PublicStore; basket: Line[]; setQty: (l: Line, q: number) => void; onBack: () => void; onPlaced: () => void }) {
  const navigate = useNavigate();
  const saved = load<{ name?: string; phone?: string; address?: string; lat?: number; lng?: number }>("bitepay.guestcontact", {});
  const [name, setName] = useState(saved.name ?? "");
  const [phone, setPhone] = useState(saved.phone ?? "");
  const [delivery, setDelivery] = useState<"delivery" | "pickup">("delivery");
  const [address, setAddress] = useState(saved.address ?? "");
  const [note, setNote] = useState("");
  const [pin, setPin] = useState<GeoPoint | null>(saved.lat != null && saved.lng != null ? { lat: saved.lat, lng: saved.lng } : null);
  const [locating, setLocating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const vat = useMemo(() => saleTax(basket.map((l) => ({ product_id: l.id, price: l.price, qty: l.qty, tax_code: l.tax_code as TaxCode | undefined })), info.vat, () => undefined), [basket, info.vat]);
  const quote = delivery === "delivery" ? deliveryQuote(info.delivery, pin) : null;
  const fee = quote?.ok ? quote.fee : 0;
  const total = vat.total + fee;
  const min = info.delivery.delivery_min_order ?? 0;
  const blocked = !basket.length ? "Your basket is empty"
    : vat.subtotal < min ? `The smallest online order is ${formatTZS(min)}`
    : name.trim().length < 2 ? "Enter your name"
    : !normalizeTzPhone(phone) ? "Enter a valid phone number, e.g. 0754 123 456"
    : delivery === "delivery" && !address.trim() ? "Add where we should deliver"
    : quote && !quote.ok ? quote.reason
    : !info.lipa.length ? "The store has no Lipa Namba yet. Call the store to order."
    : null;

  const locate = () => {
    if (!navigator.geolocation) { setErr("This phone cannot share location. Paste a Google Maps link instead."); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setPin({ lat: Math.round(p.coords.latitude * 1e6) / 1e6, lng: Math.round(p.coords.longitude * 1e6) / 1e6 }); setLocating(false); setErr(""); },
      () => { setLocating(false); setErr("Location was not shared. Allow location, or paste a Google Maps link."); },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };
  const place = async () => {
    if (blocked) return;
    setBusy(true); setErr("");
    try {
      const r = await placeGuestOrder({ data: { slug, name: name.trim(), phone: phone.trim(), items: basket.map((l) => ({ product_id: l.id, qty: l.qty })), delivery_type: delivery, point: delivery === "delivery" ? pin : null, address: address.trim() || undefined, note: note.trim() || undefined } });
      if (!r.ok) { setErr(r.reason); setBusy(false); return; }
      save("bitepay.guestcontact", { name: name.trim(), phone: phone.trim(), address: address.trim(), ...(pin ?? {}) });
      save(ordersKey(slug), [{ id: r.order_id, t: r.token, receipt: "Order", at: Date.now() }, ...load<unknown[]>(ordersKey(slug), [])].slice(0, 5));
      onPlaced();
      navigate({ to: "/s/$shop", params: { shop: slug }, search: { order: r.order_id, t: r.token } });
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not place the order. Check your internet and try again."); }
    setBusy(false);
  };

  return (
    <div className="max-w-xl mx-auto">
      <div className="flex items-center gap-2 mt-4"><button onClick={onBack} className="p-2 -ml-2 rounded-lg hover:bg-muted" aria-label="Back to shop"><ArrowLeft className="w-5 h-5" /></button><h1 className="text-2xl font-bold">Checkout</h1></div>
      <ul className="mt-4 bg-surface border rounded-2xl divide-y">
        {basket.map((l) => (
          <li key={l.id} className="p-3 flex items-center gap-3">
            <div className="flex-1 min-w-0"><div className="font-semibold text-sm truncate">{l.name}</div><div className="text-xs text-muted-foreground">{formatTZS(l.price)} each</div></div>
            <div className="flex items-center gap-1 bg-muted rounded-full">
              <button onClick={() => setQty(l, l.qty - 1)} aria-label="Decrease" className="w-8 h-8 grid place-items-center">{l.qty === 1 ? <Trash2 className="w-4 h-4 text-destructive" /> : <Minus className="w-4 h-4" />}</button>
              <span className="min-w-[1.25rem] text-center font-bold text-sm">{l.qty}</span>
              <button onClick={() => setQty(l, l.qty + 1)} aria-label="Increase" className="w-8 h-8 grid place-items-center rounded-full bg-primary text-primary-foreground"><Plus className="w-4 h-4" /></button>
            </div>
            <div className="w-20 text-right font-semibold text-sm">{formatTZS(l.price * l.qty)}</div>
          </li>
        ))}
      </ul>

      <section className="mt-4 bg-surface border rounded-2xl p-4 grid gap-3">
        <h2 className="font-bold">Your details</h2>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" aria-label="Your name" className="h-11" autoComplete="name" />
        <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone, e.g. 0754 123 456" aria-label="Phone" inputMode="tel" className="h-11" autoComplete="tel" />
      </section>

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
            <Input onChange={(e) => { const p = parseLocation(e.target.value); if (p) setPin(p); }} placeholder="…or paste a Google Maps link" className="h-11" aria-label="Google Maps link" />
            <textarea value={address} onChange={(e) => setAddress(e.target.value)} rows={2} placeholder="Street, house / building, landmark" aria-label="Delivery address" className="w-full rounded-xl border bg-background px-3 py-2 text-sm outline-none focus:border-primary" />
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note for the rider (optional)" className="h-11" />
            {quote && <div className={`flex items-start gap-2 rounded-xl px-3 py-2 text-sm ${quote.ok ? "bg-primary/10 text-primary" : "bg-amber-50 text-amber-800"}`}><MapPin className="w-4 h-4 mt-0.5 shrink-0" /><span>{quote.ok ? (quote.km == null ? (quote.fee ? `Delivery ${formatTZS(quote.fee)}` : "Free delivery") : quote.fee ? `${quote.km} km away · delivery ${formatTZS(quote.fee)} (free within ${quote.free_km} km, then ${formatTZS(quote.per_km)} per km)` : `${quote.km} km away · free delivery`) : quote.reason}</span></div>}
          </div>
        )}
      </section>

      <section className="mt-4 bg-surface border rounded-2xl p-4">
        <h2 className="font-bold">Payment</h2>
        <div className="mt-2 rounded-xl border-2 border-primary bg-primary/5 p-3 flex items-start gap-3"><Smartphone className="w-5 h-5 text-primary mt-0.5" /><span><span className="block font-semibold">Lipa Namba</span><span className="block text-xs text-muted-foreground">After you order, pay to the store's Lipa Namba. We confirm automatically by SMS.</span></span></div>
        <p className="mt-2 text-xs text-muted-foreground">Want to pay from a wallet or pay on delivery? <Link to="/" className="underline font-semibold text-primary">Sign in or open a free account</Link>.</p>
      </section>

      <section className="mt-4 bg-surface border rounded-2xl p-4 text-sm grid gap-1">
        <div className="flex justify-between"><span className="text-muted-foreground">Items</span><span>{formatTZS(vat.subtotal)}</span></div>
        {vat.mode === "exclusive" && vat.vat > 0 && <div className="flex justify-between"><span className="text-muted-foreground">VAT 18%</span><span>{formatTZS(vat.vat)}</span></div>}
        {delivery === "delivery" && <div className="flex justify-between"><span className="text-muted-foreground">Delivery</span><span>{quote?.ok ? (fee ? formatTZS(fee) : "Free") : "—"}</span></div>}
        <div className="flex justify-between text-base font-bold border-t border-dashed pt-2 mt-1"><span>Total</span><span className="text-primary">{formatTZS(total)}</span></div>
        {vat.mode === "inclusive" && vat.vat > 0 && <div className="text-right text-xs text-muted-foreground">VAT included: {formatTZS(vat.vat)}</div>}
      </section>
      {(err || blocked) && <p className={`mt-3 text-sm ${err ? "text-destructive" : "text-muted-foreground"}`}>{err || blocked}</p>}
      <Button disabled={!!blocked || busy} onClick={() => void place()} className="w-full mt-3 h-12 rounded-xl text-base font-bold">{busy ? "Placing order…" : `Place order · ${formatTZS(total)}`}</Button>
      <p className="mt-2 text-xs text-center text-muted-foreground">Prices and stock are checked by the store when you place the order. Unpaid orders are cancelled after 30 minutes.</p>
    </div>
  );
}

const STEPS: DeliveryStage[] = ["new", "packing", "packed", "on_the_way", "done"];

function Tracker({ slug, orderId, token, info }: { slug: string; orderId: string; token: string; info: PublicStore }) {
  const [o, setO] = useState<GuestOrderView | null>(null);
  const [err, setErr] = useState("");
  const [ref, setRef] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(() => guestOrderStatus({ data: { slug, order_id: orderId, token } }).then((v) => {
    setO(v); setErr("");
    // Remember the receipt number for the "recent orders" list.
    save(ordersKey(slug), load<{ id: string; t: string; receipt: string; at: number }[]>(ordersKey(slug), []).map((x) => (x.id === v.id ? { ...x, receipt: v.receipt_no } : x)));
  }).catch((e) => setErr(e instanceof Error ? e.message : "Order not found")), [slug, orderId, token]);
  useEffect(() => { void refresh(); }, [refresh]);
  const stage = o ? deliveryStage({ ...o, store_id: "", amount_paid: o.amount_paid } as never) : null;
  useEffect(() => {
    if (!stage || stage === "done" || stage === "cancelled") return;
    const h = setInterval(() => void refresh(), stage === "awaiting_payment" ? 10_000 : 30_000);
    return () => clearInterval(h);
  }, [stage, refresh]);

  if (err) return <div className="mt-16 text-center"><h1 className="text-xl font-bold">{err}</h1><Link to="/s/$shop" params={{ shop: slug }} search={{}} className="mt-3 inline-block text-primary underline">Back to the shop</Link></div>;
  if (!o || !stage) return <div className="mt-16 text-center text-muted-foreground">Loading your order…</div>;
  const due = outstanding({ total_amount: o.total_amount, amount_paid: o.amount_paid, payment_status: o.payment_status });
  const steps = o.delivery_type === "pickup" ? STEPS.filter((s) => s !== "on_the_way") : STEPS;
  const at = STEPS.indexOf(stage === "awaiting_payment" ? "new" : stage);
  const sendRef = async () => {
    setBusy(true); setMsg("");
    try {
      const r = await guestSubmitReceipt({ data: { slug, order_id: orderId, token, reference: ref.trim() } });
      setO(r.order);
      setMsg(r.order.payment_status === "paid" ? "Payment confirmed. Thank you!" : r.message ?? (r.status === "expired" ? "This order expired. Place a new order." : "Saved. Waiting for the payment SMS to arrive."));
    } catch (e) { setMsg(e instanceof Error ? e.message : "Could not check. Try again."); }
    setBusy(false);
  };
  return (
    <div className="max-w-xl mx-auto mt-6">
      <div className="text-center">
        <div className="w-14 h-14 rounded-full bg-success/15 text-success grid place-items-center mx-auto"><CheckCircle2 className="w-7 h-7" /></div>
        <h1 className="mt-3 text-2xl font-bold">{stage === "cancelled" ? "Order cancelled" : "Order received"}</h1>
        <p className="text-sm text-muted-foreground">{o.receipt_no} · {formatTZS(o.total_amount)}</p>
        <p className="mt-1 text-xs text-muted-foreground">Keep this page's link to follow your order.</p>
      </div>
      <div className="mt-5 bg-surface border rounded-2xl p-4">
        <div className="flex justify-between gap-2"><b>Status</b><span className="text-sm font-semibold text-primary">{o.delivery_type === "pickup" && stage === "packed" ? "Ready for pickup" : STAGE_LABEL[stage]}</span></div>
        {stage === "cancelled" ? <p className="mt-2 text-sm text-destructive">{o.cancel_reason ?? "This order was cancelled."}</p> : (
          <ol className="mt-3 grid gap-2">{steps.map((s) => { const done = STEPS.indexOf(s) <= at && stage !== "awaiting_payment"; return <li key={s} className={`flex items-center gap-2 text-sm ${done ? "font-semibold" : "text-muted-foreground"}`}><span className={`w-2.5 h-2.5 rounded-full ${done ? "bg-success" : "bg-muted-foreground/30"}`} />{s === "packed" && o.delivery_type === "pickup" ? "Ready for pickup" : s === "done" && o.delivery_type === "pickup" ? "Collected" : STAGE_LABEL[s]}</li>; })}</ol>
        )}
        {stage === "awaiting_payment" && (
          <div className="mt-4 rounded-xl bg-amber-50 text-amber-900 p-3 text-sm">
            <div className="font-semibold flex items-center gap-1.5"><Clock className="w-4 h-4" />Pay {formatTZS(due)} to confirm your order</div>
            <ul className="mt-2 grid gap-1.5">{o.lipa.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-2 bg-white/70 rounded-lg px-2 py-1.5">
                <span className="min-w-0"><span className="block text-xs">{LIPA_PROVIDERS[l.provider as keyof typeof LIPA_PROVIDERS] ?? l.provider} · {l.account_name}</span><b className="tracking-wider">{l.number}</b></span>
                <button onClick={() => void navigator.clipboard?.writeText(l.number)} className="p-2" aria-label="Copy number"><Copy className="w-4 h-4" /></button>
              </li>))}</ul>
            <p className="mt-2 text-xs">We confirm automatically when the payment SMS arrives. You can also type the receipt number from your SMS. Unpaid orders are cancelled after 30 minutes.</p>
            <div className="mt-2 flex gap-2"><Input value={ref} onChange={(e) => setRef(e.target.value.toUpperCase())} placeholder="Receipt no. e.g. DK9J93CK51" className="h-10 bg-white" /><Button className="h-10" disabled={ref.trim().length < 6 || busy} onClick={() => void sendRef()}>Confirm</Button></div>
            {msg && <p className="mt-2 text-xs font-semibold">{msg}</p>}
          </div>
        )}
        {stage !== "awaiting_payment" && stage !== "cancelled" && due === 0 && <p className="mt-3 text-sm text-success font-semibold">Paid · Lipa Namba</p>}
        {o.rider_name && stage === "on_the_way" && <p className="mt-2 text-sm text-muted-foreground">Rider: {o.rider_name}</p>}
        {stage === "on_the_way" && o.delivery_type === "delivery" && <RiderDotCard riderName={o.rider_name} fetchDot={(trail) => guestRiderDot({ data: { slug, order_id: orderId, token, trail } })} />}
      </div>
      <ul className="mt-4 bg-surface border rounded-2xl divide-y text-sm">
        {o.items.map((i: { name: string; qty: number; price: number }, n: number) => <li key={n} className="p-3 flex justify-between gap-2"><span className="min-w-0 truncate">{i.qty} × {i.name}</span><span>{formatTZS(i.price * i.qty)}</span></li>)}
        {o.vat_mode === "exclusive" && o.vat_amount > 0 && <li className="p-3 flex justify-between"><span>VAT 18%</span><span>{formatTZS(o.vat_amount)}</span></li>}
        {o.delivery_fee > 0 && <li className="p-3 flex justify-between"><span>Delivery</span><span>{formatTZS(o.delivery_fee)}</span></li>}
        <li className="p-3 flex justify-between font-bold"><span>Total</span><span>{formatTZS(o.total_amount)}</span></li>
      </ul>
      {info.phone && <a href={`tel:${info.phone}`} className="mt-4 flex items-center justify-center gap-2 text-sm text-primary"><Phone className="w-4 h-4" />Call {o.store_name}</a>}
      {info.wallets && info.loyalty > 0 && <Link to="/" className="mt-4 flex items-center gap-2 rounded-2xl bg-success/10 text-success px-4 py-3 text-sm font-semibold"><Gift className="w-4 h-4 shrink-0" />Next time, pay from a BytePay wallet and get {info.loyalty}% back. Open a free account.</Link>}
      <Link to="/s/$shop" params={{ shop: slug }} search={{}} className="mt-4 block text-center text-sm text-primary underline">Keep shopping</Link>
    </div>
  );
}
