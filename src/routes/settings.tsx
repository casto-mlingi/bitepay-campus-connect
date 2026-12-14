import { DeliverySettingsCard } from "@/components/delivery-settings-card";
import { BuffetRatesCard } from "@/components/hotel/buffet-rates-card";
import { moduleAvailable } from "@/lib/store-modules";
import { hasBuffet } from "@/lib/hotel";
import { DEFAULT_RETAIL_MARKUP, DEFAULT_FOOD_MARGIN, DEFAULT_FOOD_FLOOR } from "@/lib/costing-rules";
import { LipaNumbersManager } from "@/components/lipa-numbers";
import { waiterPaymentMode, type WaiterPaymentMode } from "@/lib/business-rules";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CreditCard } from "lucide-react";
import { regionFor, findItem, formatMoney } from "@/lib/commercial";
import { CARD_PRICE_USD, CARD_PRICE_ID, CARD_RANK, type CardPlan } from "@/lib/card-billing";
import { getCardBilling, changeCardPlan, openCardPortal } from "@/lib/payments.functions";
import { getPaddleEnvironment, cardPaymentsConfigured, openCardCheckout } from "@/lib/paddle";
import { PaymentTestModeBanner } from "@/components/PaymentTestModeBanner";
import { useEffect, useState } from "react";
import { Settings as SettingsIcon, Save, Store as StoreIcon, Sparkles, ArrowUpRight, Clock, Smartphone, X, CheckCircle2 } from "lucide-react";
import { useStore, PLAN_LABEL, PLAN_PRICE, PLAN_FEATURES, BILLING_LIPA, formatTZS, type SubscriptionPlan } from "@/lib/store";
import { ownerPackage, STORE_LIMIT, PAID_PLANS, businessFeatures } from "@/lib/subscription-rules";
import { StaffShell } from "@/components/staff-shell";
import { AccessDenied } from "@/components/access-denied";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelcomSettingsCard } from "@/components/selcom-settings-card";
import { BUSINESS_LABELS, BUSINESS_GROUPS, isRetail, type BusinessType } from "@/lib/business-rules";
import { stockCountEnabled } from "@/lib/shift-stock";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, SelectGroup, SelectLabel } from "@/components/ui/select";


export const Route = createFileRoute("/settings")({
  component: SettingsPage,
  head: () => ({ meta: [
    { title: "Store settings — BitePay Staff" },
    { name: "description", content: "Configure your BitePay store profile and feature toggles." },
  
      { property: "og:title", content: "Store settings — BitePay Staff" },
      { property: "og:description", content: "Configure your BitePay store profile and feature toggles." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },] }),
});

function SettingsPage() {
  const { currentUser, sessionReady, store, can, updateStore, subscriptionDaysLeft, submitSubscriptionPayment, subscriptionPayments, stores, sync, commercial } = useStore();
  const navigate = useNavigate();
  const [toast, setToast] = useState("");
  const [showPlans, setShowPlans] = useState(false);
  const [payPlan, setPayPlan] = useState<SubscriptionPlan | null>(null);
  const [card, setCard] = useState<CardBilling>(null);
  const [changeTo, setChangeTo] = useState<CardPlan | null>(null);
  const [cardBusy, setCardBusy] = useState(false);
  const fetchCard = useServerFn(getCardBilling);
  const changePlan = useServerFn(changeCardPlan);
  const openPortal = useServerFn(openCardPortal);
  const cardReady = cardPaymentsConfigured();
  const isOwner = can("settings.manage");
  const storeId = store?.id;
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(""), 3200); };
  const loadCard = () => {
    if (!cardReady || !storeId || !isOwner) return;
    fetchCard({ data: { store_id: storeId, environment: getPaddleEnvironment() } }).then(setCard).catch(() => { /* offline or not the owner */ });
  };
  useEffect(loadCard, [storeId, isOwner, cardReady]); // eslint-disable-line react-hooks/exhaustive-deps


  useEffect(() => {
    if (sessionReady && !currentUser) navigate({ to: "/" });
    else if (currentUser && currentUser.role !== "staff") navigate({ to: "/dashboard" });
  }, [currentUser, navigate]);

  const [name, setName] = useState(store?.name ?? "");
  const [location, setLocation] = useState(store?.location ?? "");
  const [contact, setContact] = useState(store?.contact_phone ?? "");
  const [receiptLogo, setReceiptLogo] = useState(store?.receipt_logo ?? "");
  const [receiptEmail, setReceiptEmail] = useState(store?.receipt_email ?? "");
  const [tin, setTin] = useState(store?.tin_number ?? "");
  const [vrn, setVrn] = useState(store?.vrn_number ?? "");
  const [paper, setPaper] = useState<"80" | "58">(store?.receipt_paper ?? "80");
  const [currency, setCurrency] = useState(store?.currency ?? "TZS");
  const [low, setLow] = useState<number>(store?.low_balance_threshold ?? 3000);
  const [carryOver, setCarryOver] = useState(store?.allow_safe_carry_over ?? false);
  const [shiftCount, setShiftCount] = useState(stockCountEnabled(store, isRetail(store?.business_type)));
  const [cashierAutofill, setCashierAutofill] = useState(store?.allow_cashier_count_autofill ?? false);
  const [grnVatInclusive, setGrnVatInclusive] = useState(store?.grn_vat_inclusive ?? false);
  const [kitchenModule, setKitchenModule] = useState(store?.modules?.kitchen !== false);
  const [walletModule, setWalletModule] = useState(store?.modules?.prepaidWallet !== false);
  const [mobile, setMobile] = useState<boolean>(store?.enable_mobile_tender ?? true);
  const [serviceRate, setServiceRate] = useState<number>(store?.service_rate ?? 5);
  const [commissionRate, setCommissionRate] = useState<number>(store?.commission_rate ?? 0);
  const [waiterTables, setWaiterTables] = useState<boolean>(store?.enable_waiter_tables ?? false);
  const [waiterPay, setWaiterPay] = useState<WaiterPaymentMode>(waiterPaymentMode(store));
  const [deliveryFee, setDeliveryFee] = useState<number>(store?.delivery_fee ?? 0);
  const [debtLimit, setDebtLimit] = useState(store?.customer_debt_limit ?? 0);
  const [loyalty, setLoyalty] = useState(store?.loyalty_percentage ?? 1);
  const [markup, setMarkup] = useState(store?.retail_markup_percentage ?? DEFAULT_RETAIL_MARKUP);
  const [foodMargin, setFoodMargin] = useState(store?.food_margin_percentage ?? DEFAULT_FOOD_MARGIN);
  const [foodFloor, setFoodFloor] = useState(store?.food_margin_floor_percentage ?? DEFAULT_FOOD_FLOOR);
  const [businessType, setBusinessType] = useState<BusinessType>(store?.business_type ?? "canteen");

  useEffect(() => {
    if (!store) return;
    setName(store.name); setLocation(store.location); setContact(store.contact_phone);
    setCurrency(store.currency); setLow(store.low_balance_threshold); setMobile(store.enable_mobile_tender);
    setCarryOver(store.allow_safe_carry_over ?? false);
    setShiftCount(stockCountEnabled(store, isRetail(store.business_type)));
    setCashierAutofill(store.allow_cashier_count_autofill ?? false);
    setGrnVatInclusive(store.grn_vat_inclusive ?? false);
    setKitchenModule(store.modules?.kitchen !== false);
    setWalletModule(store.modules?.prepaidWallet !== false);
    setServiceRate(store.service_rate ?? 5);
    setCommissionRate(store.commission_rate ?? 0);
    setWaiterTables(store.enable_waiter_tables ?? false);
    setWaiterPay(waiterPaymentMode(store));
    setDeliveryFee(store.delivery_fee ?? 0);
    setBusinessType(store.business_type ?? "canteen");
    setDebtLimit(store.customer_debt_limit ?? 0);
    setLoyalty(store.loyalty_percentage ?? 1);
    setMarkup(store.retail_markup_percentage ?? DEFAULT_RETAIL_MARKUP);
    setFoodMargin(store.food_margin_percentage ?? DEFAULT_FOOD_MARGIN);
    setFoodFloor(store.food_margin_floor_percentage ?? DEFAULT_FOOD_FLOOR);
  }, [store]);

  if (!currentUser || currentUser.role !== "staff") return null;
  if (!can("settings.manage") && !can("settings.credit")) return <StaffShell active="settings"><AccessDenied feature="Store settings" /></StaffShell>;

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    updateStore({ loyalty_percentage: loyalty });
    if (!can("settings.manage")) { updateStore({ customer_debt_limit: debtLimit }); setToast("Customer settings saved"); return; }
    updateStore({ allow_safe_carry_over: carryOver, shift_stock_count: store?.shift_stock_count === undefined && shiftCount === stockCountEnabled({}, isRetail(businessType)) ? undefined : shiftCount, allow_cashier_count_autofill: cashierAutofill, grn_vat_inclusive: grnVatInclusive, modules: { ...(store?.modules ?? {}), kitchen: kitchenModule, prepaidWallet: walletModule }, customer_debt_limit: debtLimit, business_type: businessType, name, location, contact_phone: contact, receipt_logo: receiptLogo || undefined, receipt_email: receiptEmail.trim() || undefined, tin_number: tin.trim() || undefined, vrn_number: vrn.trim() || undefined, receipt_paper: paper, currency, low_balance_threshold: low, enable_mobile_tender: mobile, service_rate: Math.max(0, Math.min(100, serviceRate)), commission_rate: Math.max(0, Math.min(100, commissionRate)), enable_waiter_tables: waiterTables, waiter_payment_mode: waiterPay, allow_waiter_payments: waiterPay !== "none", delivery_fee: Math.max(0, deliveryFee), retail_markup_percentage: markup, food_margin_percentage: foodMargin, food_margin_floor_percentage: Math.min(foodFloor, foodMargin) });
    setToast("Settings saved");
    setTimeout(() => setToast(""), 1800);
  };

  const retail = isRetail(store?.business_type);
  const account = ownerPackage(stores, store?.owner_user_id ?? store?.id ?? "");
  const features = businessFeatures(store?.business_type, account.plan);
  const daysLeft = subscriptionDaysLeft();
  const sub = account.billing?.subscription ?? store?.subscription;
  const expiresOn = sub ? new Date(sub.expires_at).toLocaleDateString() : "";

  // Prices come from the catalog of the account's registered billing country.
  const region = regionFor(commercial, store?.owner_user_id ?? store?.id ?? "");
  const catalog = commercial.catalogs[region];
  const priceOf = (p: SubscriptionPlan) => findItem(catalog, p)?.price ?? PLAN_PRICE[p];
  const currentPrice = sub?.price != null && sub.currency ? `${formatMoney(sub.price, sub.currency)} / ${sub.cycle === "annual" ? "year" : "month"}` : sub ? `${formatMoney(sub.monthly_price, "TZS")} / month` : "";

  const pickPlan = (p: SubscriptionPlan) => {
    if (card?.live && p !== "trial") setChangeTo(p);
    else if (region === "international" && !cardReady) { setToast("International packages are invoiced by BitePay. Tap Contact billing to request yours."); setTimeout(() => setToast(""), 4000); }
    else setPayPlan(p);
  };
  const payByCard = async (p: CardPlan) => {
    if (!store) return;
    setCardBusy(true);
    try {
      const refresh = () => { setTimeout(() => { void sync.pullNow().catch(() => {}); loadCard(); }, 5000); };
      await openCardCheckout({
        priceId: CARD_PRICE_ID[p],
        ...(store.admin_email ? { email: store.admin_email } : {}),
        customData: { orgId: store.owner_user_id ?? store.id, storeId: account.billing?.id ?? store.id, userId: currentUser?.id ?? "" },
        successUrl: `${window.location.origin}/settings`,
        onCompleted: refresh,
      });
      setPayPlan(null); setShowPlans(false);
    } catch (e) {
      flash(e instanceof Error ? e.message : "Card payment could not start. Try again.");
    } finally { setCardBusy(false); }
  };
  const confirmChange = async () => {
    if (!store || !changeTo) return;
    setCardBusy(true);
    try {
      const r = await changePlan({ data: { store_id: store.id, plan: changeTo, environment: getPaddleEnvironment() } });
      if (!r.ok) { flash(r.reason); return; }
      setCard(r.billing);
      flash(r.upgrade ? "Package upgraded" : "Package will change at your next renewal");
      setChangeTo(null); setShowPlans(false);
      void sync.pullNow().catch(() => {});
    } catch { flash("The package could not be changed. Check your internet and try again."); }
    finally { setCardBusy(false); }
  };
  const manageCard = async () => {
    if (!store) return;
    setCardBusy(true);
    try {
      const r = await openPortal({ data: { store_id: store.id, environment: getPaddleEnvironment() } });
      if (r.url) window.open(r.url, "_blank", "noopener"); else flash("Card payment details are not available yet.");
    } catch { flash("Could not open card payment details. Check your internet."); }
    finally { setCardBusy(false); }
  };

  const pendingPayment = subscriptionPayments.find((x) => x.store_id === store?.id && x.status === "pending");

  return (
    <StaffShell active="settings">
      {isOwner && <div className="mb-4 rounded-xl overflow-hidden empty:hidden"><PaymentTestModeBanner /></div>}
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold flex items-center gap-2"><SettingsIcon className="w-7 h-7 text-primary" /> Store settings</h1>
        <p className="text-muted-foreground">{can("settings.manage") ? "Store profile and payment settings" : "Customer debt limit"}</p>
      </div>

      {sub && can("settings.manage") && (
        <div className="max-w-2xl mb-6 bg-gradient-to-br from-primary to-warning text-primary-foreground rounded-2xl p-6 shadow-lg">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider opacity-90"><Sparkles className="w-4 h-4" /> Subscription</div>
          <div className="mt-2 flex items-end justify-between gap-4 flex-wrap">
            <div>
              <div className="text-3xl font-extrabold">{sub.product ?? PLAN_LABEL[sub.plan]}</div>
              <p className="text-sm mt-1">{account.owned.length} / {account.limit === Infinity ? "Unlimited" : account.limit} stores · {currentPrice}</p>
              <p className="text-xs mt-1">Customer credit & debt · Suppliers · Inventory · Shift reports{features.prepaidWallet ? " · Prepaid wallets" : ""}{features.kitchen ? " · Hospitality tools" : ""}</p>
              <div className="text-sm opacity-90 flex items-center gap-1.5 mt-1"><Clock className="w-3.5 h-3.5" />
                {sub.status === "suspended" ? "Suspended — contact support" :
                 daysLeft > 0 ? `${daysLeft} day${daysLeft === 1 ? "" : "s"} left · renews ${expiresOn}` : `Expired on ${expiresOn}`}
              </div>
            </div>
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2 w-full sm:w-auto">
              <Button onClick={() => setShowPlans((v) => !v)} className="h-10 rounded-xl bg-surface text-primary hover:bg-surface/90 font-semibold">
                Upgrade now <ArrowUpRight className="w-4 h-4 ml-1" />
              </Button>
              <Link to="/support" className="inline-flex items-center h-10 px-4 rounded-xl bg-primary-foreground/15 hover:bg-primary-foreground/25 text-sm font-semibold">Contact billing</Link>
            </div>
          </div>
          {showPlans && (
            <div className="mt-5 grid sm:grid-cols-2 gap-3">
              {PAID_PLANS.map((p) => (
                <Button variant="outline" key={p} onClick={() => pickPlan(p)} disabled={sub.plan === p}
                  className={`h-auto block text-left bg-primary text-primary-foreground disabled:opacity-60 rounded-lg p-4 border ${sub.plan === p ? "ring-2 ring-primary-foreground" : ""}`}>
                  <div className="font-bold">{PLAN_LABEL[p]}</div>
                  <div className="text-xs opacity-90 mt-0.5">{formatMoney(priceOf(p), catalog.currency)} / month{region === "local" && cardReady && p !== "trial" ? ` · $${CARD_PRICE_USD[p]} by card` : ""}</div>
                  <ul className="mt-2 space-y-1 text-xs opacity-90">
                    {PLAN_FEATURES[p].map((f) => <li key={f}>· {f}</li>)}
                  </ul>
                  <div className="mt-2 text-xs font-semibold">{sub.plan === p ? "Current plan" : "Choose"}</div>
                </Button>
              ))}
            </div>
          )}
          {card && (card.live || (card.status === "canceled" && daysLeft > 0)) && (
            <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-sm bg-primary-foreground/15 rounded-xl px-3 py-2">
              <div className="min-w-0 flex items-start gap-2">
                <CreditCard className="w-4 h-4 mt-0.5 shrink-0" />
                <div className="min-w-0 break-words">
                  {card.status === "canceled" ? <span>Card payment cancelled. Your package stays active until {expiresOn}.</span>
                    : card.cancel_at_period_end ? <span>Card payment will stop. Your package stays active until {card.period_end ? new Date(card.period_end).toLocaleDateString() : expiresOn}.</span>
                    : card.status === "past_due" ? <span>The last card payment failed. Update your card to keep your package.</span>
                    : <span>Paid by card. Renews automatically on {card.period_end ? new Date(card.period_end).toLocaleDateString() : expiresOn}.</span>}
                  {card.live && card.pending_plan && <div className="text-xs opacity-90 mt-0.5">Changes to {PLAN_LABEL[card.pending_plan]} at the next renewal.</div>}
                </div>
              </div>
              {card.live && <Button type="button" onClick={manageCard} disabled={cardBusy} className="h-9 rounded-lg bg-surface text-primary hover:bg-surface/90 text-xs font-semibold shrink-0">Manage card payment</Button>}
            </div>
          )}
          {pendingPayment && (
            <div className="mt-4 flex items-start gap-2 text-sm break-words bg-primary-foreground/15 rounded-xl px-3 py-2">
              <Clock className="w-4 h-4" /> Payment for {PLAN_LABEL[pendingPayment.plan]} (receipt {pendingPayment.receipt_no}) is awaiting admin approval.
            </div>
          )}
        </div>
      )}

      {hasBuffet(store?.business_type) && <div className="mb-4"><BuffetRatesCard /></div>}
      <form onSubmit={save} className="max-w-2xl min-w-0 bg-surface border rounded-2xl p-4 sm:p-6 space-y-4">
        <Row label="Customer debt limit (TZS)"><Input aria-label="Customer debt limit" type="number" min={0} step={1} inputMode="numeric" value={debtLimit || ""} placeholder="0 — disabled" onChange={(e) => setDebtLimit(Math.max(0, Math.round(Number(e.target.value) || 0)))} className="h-12" /></Row>
        <Row label="Customer loyalty reward (%)"><Input aria-label="Customer loyalty reward" type="number" min={0} max={100} step="0.01" inputMode="decimal" value={loyalty} onChange={(e) => setLoyalty(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} className="h-12" /><span className="text-xs text-muted-foreground">0% — no loyalty rewards</span></Row>
        {can("settings.manage") && <>
        <h2 className="font-bold">Pricing & margins</h2>
        {retail ? <Row label="Target retail markup (%)"><Input aria-label="Target retail markup (%)" type="number" min={0} max={100} step="0.5" inputMode="decimal" value={markup} onChange={(e) => setMarkup(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} className="h-12" /><span className="text-xs text-muted-foreground">Suggests a new selling price when purchase cost changes</span></Row> : <>
        <Row label="Target food margin (%)"><Input aria-label="Target food margin (%)" type="number" min={0} max={100} step="0.5" inputMode="decimal" value={foodMargin} onChange={(e) => setFoodMargin(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} className="h-12" /><span className="text-xs text-muted-foreground">Dishes below this show as squeezed</span></Row>
        <Row label="Minimum margin floor (%)"><Input aria-label="Minimum margin floor (%)" type="number" min={0} max={100} step="0.5" inputMode="decimal" value={foodFloor} onChange={(e) => setFoodFloor(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} className="h-12" /><span className="text-xs text-muted-foreground">Dishes below this show a red alert</span></Row>
        </>}
        <div className="flex items-center gap-2 mb-1"><StoreIcon className="w-5 h-5 text-primary" /><h2 className="font-bold">Profile</h2></div>
        <Row label="Store name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Row>
        <Row label="Business type">
          <Select value={businessType} onValueChange={(v) => setBusinessType(v as BusinessType)}>
            <SelectTrigger aria-label="Business type"><span>{BUSINESS_LABELS[businessType] ?? BUSINESS_LABELS[store?.business_type ?? "canteen"]}</span></SelectTrigger>
            <SelectContent>{BUSINESS_GROUPS.map((g) => <SelectGroup key={g.label}><SelectLabel>{g.label}</SelectLabel>{g.types.map((t) => <SelectItem key={t} value={t}>{BUSINESS_LABELS[t]}</SelectItem>)}</SelectGroup>)}</SelectContent>
          </Select>
        </Row>
        <Row label="Location"><Input value={location} onChange={(e) => setLocation(e.target.value)} /></Row>
        <Row label="Contact phone"><Input value={contact} onChange={(e) => setContact(e.target.value)} /></Row>
        <h2 className="font-bold pt-2">Receipt details</h2>
        <Row label="Receipt printer paper">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {([["80", "80mm (3-inch)", "Desktop thermal printer"], ["58", "58mm (2-inch)", "Handheld POS / Bluetooth printer"]] as const).map(([v, l, d]) => (
              <button key={v} type="button" onClick={() => setPaper(v)} aria-pressed={paper === v} className={`rounded-lg border p-3 text-left min-h-12 ${paper === v ? "border-primary bg-primary/10" : "bg-card"}`}>
                <div className="font-semibold">{l}</div><div className="text-xs text-muted-foreground">{d}</div>
              </button>
            ))}
          </div>
        </Row>
        <Row label="Receipt email (optional)"><Input type="email" value={receiptEmail} onChange={(e) => setReceiptEmail(e.target.value)} /></Row>
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
          <Row label="TIN number"><Input value={tin} onChange={(e) => setTin(e.target.value)} placeholder="123-456-789" /></Row>
          <Row label="VRN number"><Input value={vrn} onChange={(e) => setVrn(e.target.value)} placeholder="40-012345-A" /></Row>
        </div>
        <Row label="Business logo on receipt">
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
            {receiptLogo && <img src={receiptLogo} alt="Receipt logo" className="h-14 w-14 shrink-0 object-contain rounded border bg-card" />}
            <Input type="file" accept="image/*" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setReceiptLogo(await shrinkLogo(f)); }} />
            {receiptLogo && <Button type="button" variant="outline" size="sm" className="col-start-2 justify-self-start" onClick={() => setReceiptLogo("")}>Remove</Button>}
          </div>
        </Row>
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
          <Row label="Currency"><Input value={currency} onChange={(e) => setCurrency(e.target.value)} /></Row>
          <Row label="Low-balance nudge"><Input type="number" value={low} onChange={(e) => setLow(Number(e.target.value) || 0)} /></Row>
        </div>
        <div className="p-3 rounded-lg border">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <div>
              <div className="font-semibold text-sm">Extra charge (%)</div>
              <div className="text-xs text-muted-foreground">Added on top of the customer's basket at checkout. Set <b>0</b> to charge the full item amount only.</div>
            </div>
            <Input type="number" min={0} max={100} step="0.01" value={serviceRate}
              onChange={(e) => setServiceRate(Number(e.target.value) || 0)} className="w-20 sm:w-24 shrink-0 text-right" />
          </div>
        </div>
        {can("settings.manage") && <div className="rounded-lg border p-3 space-y-3">
          <div><div className="font-semibold text-sm">Modules</div><div className="text-xs text-muted-foreground">Switch off what this store does not use. Switched-off modules disappear from menus and reports; no records are deleted.</div></div>
          {([
            ["kitchen", "Kitchen & recipes", "Kitchen screen, pot recipes, production, menu requests and the Kitchen staff role.", kitchenModule, setKitchenModule],
            ["prepaidWallet", "Customer prepaid wallets & Top-ups", "Customers keep money on a wallet and pay from it. Off: customer credit and debt still work.", walletModule, setWalletModule],
          ] as const).map(([key, title, hint, value, setValue]) => {
            const avail = moduleAvailable(key, store, account.plan);
            return (
              <div key={key} className="flex items-center justify-between gap-3">
                <Label htmlFor={`module-${key}`} className="grid gap-1"><span>{title}</span><span className="text-xs font-normal text-muted-foreground">{avail.available ? hint : avail.reason}</span></Label>
                <Switch id={`module-${key}`} checked={avail.available && value} disabled={!avail.available} onCheckedChange={setValue} />
              </div>
            );
          })}
        </div>}
        <div className="flex items-center justify-between gap-3 border rounded-lg p-3">
          <Label htmlFor="grn-vat-inclusive" className="grid gap-1"><span>Supplier invoices include VAT</span><span className="text-xs font-normal text-muted-foreground">Default for receiving goods (GRN). On: invoice prices already include VAT 18%. Off: VAT 18% is added on top. Each GRN can still change it.</span></Label>
          <Switch id="grn-vat-inclusive" checked={grnVatInclusive} onCheckedChange={setGrnVatInclusive} />
        </div>
        <div className="flex items-center justify-between gap-3 border rounded-lg p-3">
          <Label htmlFor="shift-stock-count" className="grid gap-1"><span>Enable Shift Stock Count</span><span className="text-xs font-normal text-muted-foreground">Off: cashiers close a shift with the cash drawer count only. On: they also count stock — shops see only the items sold during that shift.</span></Label>
          <Switch id="shift-stock-count" checked={shiftCount} onCheckedChange={setShiftCount} />
        </div>
        {shiftCount && <div className="flex items-center justify-between gap-3 border rounded-lg p-3">
          <Label htmlFor="cashier-autofill" className="grid gap-1"><span>Allow Cashiers to Autofill Shift Count</span><span className="text-xs font-normal text-muted-foreground">Lets cashiers copy the system quantity into the count. Every copied line is marked with who did it and when. Supervisors and owners can always autofill.</span></Label>
          <Switch id="cashier-autofill" checked={cashierAutofill} onCheckedChange={setCashierAutofill} />
        </div>}
        {!retail && <><div className="flex items-center justify-between gap-3 border rounded-lg p-3">
          <Label htmlFor="safe-carry" className="grid gap-1"><span>Allow Safe Carry-Over</span><span className="text-xs font-normal text-muted-foreground">Off: closed pot leftovers are wastage. On: safely stored portions may return next day after a food safety check.</span></Label>
          <Switch id="safe-carry" checked={carryOver} onCheckedChange={setCarryOver} />
        </div><div className="p-3 rounded-lg border">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <div>
              <div className="font-semibold text-sm">Delivery cost</div>
              <div className="text-xs text-muted-foreground">Flat fee shown to the customer when they choose <b>Delivery</b> at checkout. Set <b>0</b> for free delivery.</div>
            </div>
            <Input type="number" min={0} step="any" value={deliveryFee}
              onChange={(e) => setDeliveryFee(Number(e.target.value) || 0)} className="w-20 sm:w-28 shrink-0 text-right" />
          </div>
        </div>
        <div className="p-3 rounded-lg border">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <div>
              <div className="font-semibold text-sm">Staff commission (%)</div>
              <div className="text-xs text-muted-foreground">Default share of the sales value each staff member handled. Override per member in <b>Team → Performance</b>. Set <b>0</b> to disable commissions.</div>
            </div>
            <Input type="number" min={0} max={100} step="0.01" value={commissionRate}
              onChange={(e) => setCommissionRate(Number(e.target.value) || 0)} className="w-20 sm:w-24 shrink-0 text-right" />
          </div>
        </div>
        <label className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-3 rounded-lg border cursor-pointer">
          <div>
            <div className="font-semibold text-sm">Waiter tables &amp; sections</div>
            <div className="text-xs text-muted-foreground">Credit each sale to the waiter serving that table. Assign tables in <b>Tables</b>. Off = sales are credited to whoever rings them up.</div>
          </div>
          <input type="checkbox" checked={waiterTables} onChange={(e) => setWaiterTables(e.target.checked)} className="w-5 h-5 accent-primary" />
        </label>
        <div className="p-3 rounded-lg border space-y-2">
          <div className="font-semibold text-sm">Waiter payments</div>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Waiter payments">
            {([["none", "Save bill only", "Cashier takes every payment"], ["wallet", "Wallet only", "Scan customer QR; no cash, no debt"], ["all", "All payments", "Wallet, cash and Lipa Namba"]] as const).map(([value, label, hint]) => (
              <label key={value} className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer ${waiterPay === value ? "border-primary bg-primary/5" : ""}`}>
                <input type="radio" name="waiter-pay" checked={waiterPay === value} onChange={() => setWaiterPay(value)} className="mt-0.5 w-4 h-4 accent-primary" />
                <span><span className="block text-sm font-medium">{label}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
              </label>
            ))}
          </div>
        </div>
        </>}<label className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-3 rounded-lg border cursor-pointer">
          <div>
            <div className="font-semibold text-sm">Mobile Money (Lipa Namba) tender</div>
            <div className="text-xs text-muted-foreground">Enable mobile-money as a POS tender option.</div>
          </div>
          <input type="checkbox" checked={mobile} onChange={(e) => setMobile(e.target.checked)} className="w-5 h-5 accent-primary" />
        </label>
        </>}
        <Button type="submit" className="w-full h-11 rounded-xl"><Save className="w-4 h-4 mr-2" /> Save settings</Button>
      </form>

      {store && can("settings.manage") && <DeliverySettingsCard key={store.id} store={store} />}
      {store && can("settings.manage") && <LipaNumbersManager value={store.lipa_numbers} onSave={(list) => updateStore({ lipa_numbers: list })} />}
      {store && can("settings.manage") && <SelcomSettingsCard storeId={store.id} />}

      {store && can("settings.manage") && (
        <Link to="/gateway" className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border bg-card p-4 hover:bg-muted">
          <span className="flex items-center gap-3 min-w-0"><Smartphone className="w-5 h-5 text-primary shrink-0" /><span className="min-w-0 break-words"><b>BytePay Gateway</b><br /><span className="text-sm text-muted-foreground">Confirm mobile money payments automatically from a counter phone</span></span></span>
          <ArrowUpRight className="w-4 h-4" />
        </Link>
      )}

      {payPlan && (
        <PaymentDialog
          plan={payPlan}
          amount={priceOf(payPlan)}
          onCard={cardReady && payPlan !== "trial" ? () => payByCard(payPlan as CardPlan) : undefined}
          cardBusy={cardBusy}
          onClose={() => setPayPlan(null)}
          onSubmit={(receipt, payer) => {
            const r = submitSubscriptionPayment({ plan: payPlan, storeId: account.billing?.id, receipt_no: receipt, payer_name: payer });
            if (!r.ok) { setToast(r.reason); setTimeout(() => setToast(""), 2600); return; }
            setPayPlan(null);
            setShowPlans(false);
            setToast("Payment submitted — awaiting admin approval");
            setTimeout(() => setToast(""), 2600);
          }}
        />
      )}

      {changeTo && card && (
        <div className="fixed inset-0 z-50 bg-foreground/50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setChangeTo(null)}>
          <div role="dialog" aria-label="Change package" onClick={(e) => e.stopPropagation()} className="bg-background w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl p-6">
            <h3 className="text-xl font-bold">Change to {PLAN_LABEL[changeTo]}</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              {CARD_RANK[changeTo] > CARD_RANK[card.plan]
                ? <span>Your package upgrades now. Your card is charged only the difference for the rest of this month, then ${CARD_PRICE_USD[changeTo]} each month.</span>
                : <span>Nothing is charged now. You keep {PLAN_LABEL[card.plan]} until your next renewal, then pay ${CARD_PRICE_USD[changeTo]} each month.</span>}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <Button type="button" variant="outline" onClick={() => setChangeTo(null)} className="h-11">Cancel</Button>
              <Button type="button" onClick={confirmChange} disabled={cardBusy} className="h-11">{cardBusy ? "Please wait…" : "Confirm change"}</Button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 max-w-[calc(100%-1.5rem)] w-max bg-foreground text-background text-sm px-4 py-2 rounded-lg shadow-lg">{toast}</div>}
    </StaffShell>
  );
}


function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{label}</Label>
      <div className="mt-1.5 min-w-0 [&_input]:min-w-0 [&_select]:min-w-0">{children}</div>
    </div>
  );
}

type CardBilling = Awaited<ReturnType<typeof getCardBilling>>;

function PaymentDialog({ plan, amount, onClose, onSubmit, onCard, cardBusy }: { plan: SubscriptionPlan; amount: number; onClose: () => void; onSubmit: (receipt: string, payer: string) => void; onCard?: (() => void) | undefined; cardBusy?: boolean }) {
  const [receipt, setReceipt] = useState("");
  const [payer, setPayer] = useState("");
  return (
    <div className="fixed inset-0 z-50 bg-foreground/50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="bg-background w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl p-6 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-xl font-bold">Pay for {PLAN_LABEL[plan]}</h3>
            <p className="text-sm text-muted-foreground">Amount due: <span className="font-semibold text-foreground">{amount === 0 ? "Free" : formatTZS(amount)}</span> / month</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted"><X className="w-5 h-5" /></button>
        </div>

        {onCard && plan !== "trial" && (
          <div className="mt-4 rounded-2xl border bg-surface p-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground"><CreditCard className="w-4 h-4 text-primary" /> Pay by card</div>
            <p className="mt-2 text-sm"><b className="text-base">${CARD_PRICE_USD[plan]}</b> <span>/ month</span></p>
            <p className="mt-1 text-xs text-muted-foreground">Your package starts as soon as the payment goes through and renews automatically each month. Cancel any time.</p>
            <Button type="button" onClick={onCard} disabled={cardBusy} className="mt-3 w-full h-11">{cardBusy ? "Please wait…" : "Pay by card"}</Button>
            <p className="mt-2 text-[11px] text-muted-foreground">By paying you agree to our <Link to="/terms" className="underline">Terms</Link> and <Link to="/refund" className="underline">Refund Policy</Link>.</p>
          </div>
        )}

        <div className="mt-4 rounded-2xl border bg-surface p-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground"><Smartphone className="w-4 h-4 text-primary" /> {onCard ? "Or pay by Lipa Namba" : "How to pay"}</div>
          <ol className="mt-3 space-y-2 text-sm">
            <li>1. Dial your mobile-money menu and choose <b>Lipa kwa Simu</b>.</li>
            <li>2. Select network <b>{BILLING_LIPA.provider}</b>.</li>
            <li>3. Enter Lipa number <b className="text-primary text-base">{BILLING_LIPA.number}</b>.</li>
            <li>4. Confirm the name shows <b>{BILLING_LIPA.account_name}</b>.</li>
            <li>5. Enter {amount === 0 ? "the amount" : formatTZS(amount)} and complete with your PIN.</li>
            <li>6. Copy the receipt number from the confirmation SMS and paste it below.</li>
          </ol>
        </div>

        <form
          className="mt-4 space-y-3"
          onSubmit={(e) => { e.preventDefault(); onSubmit(receipt, payer); }}
        >
          <div>
            <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Payment receipt number</Label>
            <Input value={receipt} onChange={(e) => setReceipt(e.target.value)} placeholder="e.g. CJ12AB34XY" required className="mt-1.5" />
          </div>
          <div>
            <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Name used to pay (optional)</Label>
            <Input value={payer} onChange={(e) => setPayer(e.target.value)} placeholder="Payer name" className="mt-1.5" />
          </div>
          <Button type="submit" className="w-full h-11 rounded-xl"><CheckCircle2 className="w-4 h-4 mr-2" /> Submit payment</Button>
          <p className="text-xs text-muted-foreground text-center">Your plan activates once an admin verifies the receipt.</p>
        </form>
      </div>
    </div>
  );
}

/** Shrinks a logo to a small greyscale-friendly image so it syncs and prints quickly. */
function shrinkLogo(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 240 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      const ctx = c.getContext("2d")!; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL("image/png"));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}
