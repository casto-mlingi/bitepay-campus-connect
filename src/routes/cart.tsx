import { saleTax } from "@/lib/vat";
import { ItemIcon } from "@/components/item-icon";
import { ShopCheckout } from "@/components/shop/shop";
import { storeFeatures } from "@/lib/store-modules";
import { isRetail } from "@/lib/business-rules";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Minus, Plus, Trash2, Wallet, AlertTriangle, CheckCircle2, ArrowLeft, MapPin, Bike } from "lucide-react";
import { useStore, formatTZS, type DeliveryType } from "@/lib/store";
import { CustomerShell } from "@/components/customer-shell";
import { Button } from "@/components/ui/button";

const ADDRESS_KEY = "bitepay.recent_addresses";

function loadAddresses(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = JSON.parse(localStorage.getItem(ADDRESS_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((a) => typeof a === "string").slice(0, 5) : [];
  } catch { return []; }
}

function rememberAddress(address: string) {
  try {
    const next = [address, ...loadAddresses().filter((a) => a !== address)].slice(0, 5);
    localStorage.setItem(ADDRESS_KEY, JSON.stringify(next));
  } catch { /* storage blocked */ }
}

export const Route = createFileRoute("/cart")({
  component: CartPage,
  head: () => ({ meta: [{ title: "Cart — BitePay" }, { name: "description", content: "Review your order and pay from your BitePay wallet." }, { property: "og:title", content: "Cart — BitePay" }, { property: "og:description", content: "Review your order and pay from your BitePay wallet." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
});

function CartPage() {
  const { store, currentUser, sessionReady } = useStore();
  const navigate = useNavigate();
  const shop = isRetail(store?.business_type);
  useEffect(() => { if (shop && sessionReady && !currentUser) navigate({ to: "/" }); }, [shop, sessionReady, currentUser, navigate]);
  if (!shop) return <FoodCartPage />;
  if (!currentUser) return null;
  return (
    <CustomerShell active="menu">
      {storeFeatures(store).onlineOrders ? <ShopCheckout /> : <div className="mt-10 rounded-3xl border border-dashed p-10 text-center text-muted-foreground">{store?.name} is not taking online orders yet. Visit the store, or check again later.</div>}
    </CustomerShell>
  );
}

function FoodCartPage() {
  const { store, currentUser, sessionReady, cart, setQty, placeOrder, serviceRate, deliveryFee, creditLimitOf, submitPayLaterRequest, payLaterRequests } = useStore();
  const navigate = useNavigate();
  const [delivery, setDelivery] = useState<DeliveryType>("pickup");
  const [placed, setPlaced] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [placeErr, setPlaceErr] = useState("");
  const [payLaterMsg, setPayLaterMsg] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => { if (sessionReady && !currentUser) navigate({ to: "/" }); }, [currentUser, navigate]);
  useEffect(() => {
    const list = loadAddresses();
    setRecent(list);
    setAddress((a) => a || list[0] || "");
  }, []);
  if (!currentUser) return null;

  const subtotal = cart.reduce((s, c) => s + c.product.price * c.qty, 0);
  const tax = Math.max(0, Math.round(subtotal * (serviceRate / 100)));
  const fee = delivery === "delivery" ? Math.max(0, deliveryFee) : 0;
  const vat = saleTax(cart.map((c) => ({ product_id: c.product.id, price: c.product.price, qty: c.qty, tax_code: c.product.tax_code })), store, () => undefined);
  const total = vat.total + tax + fee;
  const addressMissing = delivery === "delivery" && !address.trim();
  const credit = creditLimitOf(currentUser.id);
  const shortfall = Math.max(0, total - currentUser.wallet_balance);
  const canPay = currentUser.wallet_balance + credit >= total && cart.length > 0 && !addressMissing;
  const pendingPayLater = payLaterRequests.some((r) => r.status === "pending");

  if (placed) {
    return (
      <CustomerShell active="menu">
        <div className="text-center py-16">
          <div className="w-20 h-20 rounded-full bg-success/15 text-success grid place-items-center mx-auto">
            <CheckCircle2 className="w-10 h-10" />
          </div>
          <h1 className="mt-5 text-2xl font-bold">Congratulations! 🎉</h1>
          <p className="mt-1.5 text-muted-foreground text-sm max-w-xs mx-auto">
            Your order <span className="font-semibold text-foreground">{placed}</span> is complete. Please enjoy the best menu from us.
          </p>
          <div className="mt-8 flex gap-3 justify-center">
            <Button asChild variant="outline" className="rounded-xl"><Link to="/menu">Order more</Link></Button>
            <Button asChild className="rounded-xl bg-success hover:bg-success/90 text-success-foreground"><Link to="/dashboard">Get Started</Link></Button>
          </div>
        </div>
      </CustomerShell>
    );
  }

  return (
    <CustomerShell active="menu">
      <div className="flex items-center gap-2">
        <Link to="/menu" className="p-2 -ml-2 rounded-lg hover:bg-muted"><ArrowLeft className="w-5 h-5" /></Link>
        <h1 className="text-2xl font-bold">My Cart</h1>
        {cart.length > 0 && <span className="ml-1 text-muted-foreground text-sm">({cart.length})</span>}
      </div>

      {cart.length === 0 ? (
        <div className="mt-10 rounded-3xl border border-dashed p-10 text-center text-muted-foreground">
          Your cart is empty. <Link to="/menu" className="text-primary font-semibold">Browse menu →</Link>
        </div>
      ) : (
        <>
          <ul className="mt-4 space-y-2">
            {cart.map((c) => (
              <li key={c.product.id} className="bg-surface border rounded-2xl p-3 flex items-center gap-3">
                {c.product.image ? (
                  <img src={c.product.image} alt={c.product.name} className="w-14 h-14 rounded-full object-cover shrink-0" />
                ) : (
                  <div className={`w-14 h-14 rounded-full bg-gradient-to-br ${c.product.gradient} grid place-items-center text-2xl shrink-0`}><ItemIcon emoji={c.product.emoji} /></div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="font-semibold truncate">{c.product.name}</div>
                  <div className="text-sm text-primary font-bold">{formatTZS(c.product.price)}</div>
                </div>
                <div className="flex items-center gap-1 bg-muted rounded-full">
                  <button onClick={() => setQty(c.product.id, c.qty - 1)} className="w-8 h-8 grid place-items-center">
                    {c.qty === 1 ? <Trash2 className="w-4 h-4 text-destructive" /> : <Minus className="w-4 h-4" />}
                  </button>
                  <span className="min-w-[1.25rem] text-center font-bold text-sm">{c.qty}</span>
                  <button onClick={() => setQty(c.product.id, c.qty + 1)} className="w-8 h-8 grid place-items-center rounded-full bg-success text-success-foreground"><Plus className="w-4 h-4" /></button>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-6 bg-surface border rounded-3xl p-5">
            <h3 className="font-bold mb-3">Order Summary</h3>
            <Row label="Subtotal" value={formatTZS(subtotal)} />
            {vat.mode === "exclusive" && vat.vat > 0 && <Row label="VAT 18%" value={formatTZS(vat.vat)} />}
            {tax > 0 && <Row label={`Extra charge (${serviceRate}%)`} value={formatTZS(tax)} />}
            {delivery === "delivery" && <Row label="Delivery cost" value={fee > 0 ? formatTZS(fee) : "Free"} />}
            <div className="my-3 border-t border-dashed" />
            <Row label="Total" value={formatTZS(total)} strong />
          </div>

          <div className="mt-4 bg-surface border rounded-3xl p-5">
            <h3 className="font-bold mb-3">Delivery</h3>
            <div className="grid grid-cols-2 gap-2">
              {(["pickup", "delivery"] as DeliveryType[]).map((d) => (
                <button
                  key={d}
                  onClick={() => setDelivery(d)}
                  className={`py-3 rounded-xl text-sm font-semibold capitalize border-2 transition ${
                    delivery === d ? "border-primary bg-primary/5 text-primary" : "border-border"
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>

            {delivery === "delivery" && (
              <div className="mt-4 space-y-3">
                <div className="flex items-center gap-2 rounded-xl bg-primary/10 text-primary px-3 py-2 text-sm">
                  <Bike className="w-4 h-4 shrink-0" />
                  <span className="font-semibold">
                    {fee > 0 ? `Delivery cost ${formatTZS(fee)}` : "Delivery is free"}
                  </span>
                  <span className="ml-auto text-xs opacity-80">added to your total</span>
                </div>

                {recent.length > 0 && (
                  <div>
                    <div className="text-xs font-semibold text-muted-foreground mb-1.5">Recent addresses</div>
                    <div className="flex flex-wrap gap-2">
                      {recent.map((a) => (
                        <button
                          key={a}
                          onClick={() => setAddress(a)}
                          className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium max-w-full ${
                            address === a ? "border-primary bg-primary/5 text-primary" : "border-border"
                          }`}
                        >
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span className="truncate">{a}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <label className="text-xs font-semibold text-muted-foreground">Delivery address</label>
                  <textarea
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    rows={2}
                    placeholder="Block, room / office, landmark…"
                    className="mt-1 w-full rounded-xl border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                  />
                  <input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Note for the rider (optional)"
                    className="mt-2 w-full rounded-xl border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                  />
                  {addressMissing && (
                    <div className="mt-1.5 text-xs text-destructive">Add where the food should be delivered.</div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 bg-surface border rounded-3xl p-5">
            <h3 className="font-bold mb-3">Payment</h3>
            <div className="flex items-center justify-between text-sm mb-1">
              <span className="text-muted-foreground flex items-center gap-1.5"><Wallet className="w-4 h-4" /> Wallet Balance</span>
              <span className={`font-semibold ${currentUser.wallet_balance < 0 ? "text-destructive" : "text-success"}`}>
                {currentUser.wallet_balance < 0 ? `- ${formatTZS(-currentUser.wallet_balance)}` : formatTZS(currentUser.wallet_balance)}
              </span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Order Total</span>
              <span className="font-semibold">{formatTZS(total)}</span>
            </div>

            {!canPay && (
              <div className="mt-4 flex items-start gap-2 rounded-xl bg-primary/10 text-primary p-3">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                <div className="text-sm">
                  <div className="font-semibold">Low Balance</div>
                  <div>You need {formatTZS(shortfall)} more. <Link to="/topup" className="underline font-medium">Top-up now</Link>.</div>
                  {pendingPayLater ? (
                    <div className="mt-2 text-xs font-medium">Your pay-later request is waiting for staff approval.</div>
                  ) : (
                    <button
                      onClick={() => {
                        const res = submitPayLaterRequest({ amount: shortfall, reason: `Order of ${formatTZS(total)}` });
                        setPayLaterMsg(res.ok ? "Pay-later request sent — staff will review it shortly." : res.reason);
                      }}
                      className="mt-2 underline font-semibold"
                    >
                      Or request to pay later
                    </button>
                  )}
                  {payLaterMsg && <div className="mt-1 text-xs">{payLaterMsg}</div>}
                </div>
              </div>
            )}

            <Button
              disabled={!canPay || placing}
              onClick={async () => {
                if (placing) return;
                const cleanAddress = address.trim();
                setPlacing(true); setPlaceErr("");
                const r = await placeOrder(delivery, { address: cleanAddress, note });
                setPlacing(false);
                if (!r.ok) { setPlaceErr(r.reason); return; }
                if (delivery === "delivery" && cleanAddress) {
                  rememberAddress(cleanAddress);
                  setRecent(loadAddresses());
                }
                setPlaced(r.order.id);
              }}
              className="w-full mt-4 h-12 rounded-xl text-base font-bold bg-success hover:bg-success/90 text-success-foreground disabled:opacity-50"
            >
              {placing ? "Placing order…" : "Place Order"}
            </Button>
            {placeErr && <div className="mt-2 text-sm text-destructive text-center">{placeErr}</div>}
          </div>
        </>
      )}
    </CustomerShell>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex items-center justify-between ${strong ? "text-base font-bold" : "text-sm"}`}>
      <span className={strong ? "" : "text-muted-foreground"}>{label}</span>
      <span className={strong ? "text-primary" : ""}>{value}</span>
    </div>
  );
}
