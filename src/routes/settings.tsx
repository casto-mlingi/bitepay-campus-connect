import { TaxPaymentNote } from "@/components/tax-payment-note";
import { FiscalStatus } from "@/components/fiscal-status";
import { FiscalDevicesCard } from "@/components/fiscal-devices-card";
import { TAX_CODES, type TaxCode } from "@/lib/vat";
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
import { Settings as SettingsIcon, Save, Store as StoreIcon, Sparkles, ArrowUpRight, Clock, Smartphone, X, CheckCircle2, ReceiptText, Users, Bike, Tag, UserCog, ChefHat, Percent, Cpu } from "lucide-react";
import { useStore, PLAN_LABEL, PLAN_PRICE, PLAN_FEATURES, BILLING_LIPA, formatTZS, type SubscriptionPlan } from "@/lib/store";
import { badgeAccent, DEFAULT_BADGE_COLOR } from "@/lib/staff-badge";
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
import { Modal } from "@/components/ui/modal";


export const Route = createFileRoute("/settings")({
  component: SettingsPage,
  head: () => ({ meta: [
    { title: "Store settings — BytePay Staff" },
    { name: "description", content: "Configure your BytePay store profile and feature toggles." },
  
      { property: "og:title", content: "Store settings — BytePay Staff" },
      { property: "og:description", content: "Configure your BytePay store profile and feature toggles." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },] }),
});

function SettingsPage() {
  const { currentUser, sessionReady, store, can, updateStore, subscriptionDaysLeft, submitSubscriptionPayment, subscriptionPayments, stores, sync, commercial } = useStore();
  const navigate = useNavigate();
  const [toast, setToast] = useState("");
  const [group, setGroup] = useState("profile");
  useEffect(() => { const h = window.location.hash.slice(1); if (h) setGroup(h); }, []);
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
  const [badgeColor, setBadgeColor] = useState(store?.badge_color ?? "");
  const [receiptEmail, setReceiptEmail] = useState(store?.receipt_email ?? "");
  const [tin, setTin] = useState(store?.tin_number ?? "");
  const [vrn, setVrn] = useState(store?.vrn_number ?? "");
  const [paper, setPaper] = useState<"80" | "58">(store?.receipt_paper ?? "80");
  const [autoPrint, setAutoPrint] = useState(store?.auto_print_receipt !== false);
  const [currency, setCurrency] = useState(store?.currency ?? "TZS");
  const [low, setLow] = useState<number>(store?.low_balance_threshold ?? 3000);
  const [carryOver, setCarryOver] = useState(store?.allow_safe_carry_over ?? false);
  const [shiftCount, setShiftCount] = useState(stockCountEnabled(store, isRetail(store?.business_type)));
  const [cashierAutofill, setCashierAutofill] = useState(store?.allow_cashier_count_autofill ?? false);
  const [grnVatInclusive, setGrnVatInclusive] = useState(store?.grn_vat_inclusive ?? false);
  const [vatOn, setVatOn] = useState(store?.tax?.enabled !== false);
  const [vatMode, setVatMode] = useState<"inclusive" | "exclusive">(store?.tax?.mode ?? "inclusive");
  const [vatReceipt, setVatReceipt] = useState(store?.tax?.show_on_receipt !== false);
  const [vatDefault, setVatDefault] = useState<TaxCode>(store?.tax?.default_code ?? "A");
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
    // Receipt and tax details too: a page opened before the store loaded must not save them as blank.
    setReceiptLogo(store.receipt_logo ?? ""); setBadgeColor(store.badge_color ?? ""); setReceiptEmail(store.receipt_email ?? ""); setTin(store.tin_number ?? ""); setVrn(store.vrn_number ?? ""); setPaper(store.receipt_paper ?? "80"); setAutoPrint(store.auto_print_receipt !== false);
    setCurrency(store.currency); setLow(store.low_balance_threshold); setMobile(store.enable_mobile_tender);
    setCarryOver(store.allow_safe_carry_over ?? false);
    setShiftCount(stockCountEnabled(store, isRetail(store.business_type)));
    setCashierAutofill(store.allow_cashier_count_autofill ?? false);
    setGrnVatInclusive(store.grn_vat_inclusive ?? false);
    setVatOn(store.tax?.enabled !== false); setVatMode(store.tax?.mode ?? "inclusive"); setVatReceipt(store.tax?.show_on_receipt !== false); setVatDefault(store.tax?.default_code ?? "A");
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
    updateStore({ allow_safe_carry_over: carryOver, shift_stock_count: store?.shift_stock_count === undefined && shiftCount === stockCountEnabled({}, isRetail(businessType)) ? undefined : shiftCount, allow_cashier_count_autofill: cashierAutofill, grn_vat_inclusive: grnVatInclusive, tax: { ...(store?.tax ?? {}), enabled: vatOn, mode: vatMode, show_on_receipt: vatReceipt, default_code: vatDefault }, modules: { ...(store?.modules ?? {}), kitchen: kitchenModule, prepaidWallet: walletModule }, customer_debt_limit: debtLimit, business_type: businessType || (store?.business_type ?? "canteen"), name, location, contact_phone: contact, receipt_logo: receiptLogo || undefined, badge_color: badgeAccent(badgeColor) ?? undefined, receipt_email: receiptEmail.trim() || undefined, tin_number: tin.trim() || undefined, vrn_number: vrn.trim() || undefined, receipt_paper: paper, auto_print_receipt: autoPrint ? undefined : false, currency, low_balance_threshold: low, enable_mobile_tender: mobile, service_rate: Math.max(0, Math.min(100, serviceRate)), commission_rate: Math.max(0, Math.min(100, commissionRate)), enable_waiter_tables: waiterTables, waiter_payment_mode: waiterPay, allow_waiter_payments: waiterPay !== "none", delivery_fee: Math.max(0, deliveryFee), retail_markup_percentage: markup, food_margin_percentage: foodMargin, food_margin_floor_percentage: Math.min(foodFloor, foodMargin) });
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
    else if (region === "international" && !cardReady) { setToast("International packages are invoiced by BytePay. Tap Contact billing to request yours."); setTimeout(() => setToast(""), 4000); }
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


  // Settings grouped by what they control; owners switch groups, supervisors see only customer credit.
  const groups = [
    { key: "profile", label: "Store profile", icon: StoreIcon },
    { key: "receipts", label: "Receipts", icon: ReceiptText },
    { key: "tax", label: "Tax (VAT)", icon: Percent },
    { key: "fiscal", label: "Fiscal machines", icon: Cpu },
    { key: "payments", label: "Payments", icon: Smartphone },
    { key: "customers", label: "Customers & wallets", icon: Users },
    { key: "delivery", label: "Online orders", icon: Bike },
    { key: "pricing", label: "Pricing & stock", icon: Tag },
    { key: "staff", label: "Staff & shifts", icon: UserCog },
    { key: "kitchen", label: "Kitchen", icon: ChefHat },
    ...(sub ? [{ key: "plan", label: "Subscription", icon: Sparkles }] : []),
  ] as const;
  const openGroup = (key: string) => {
    setGroup(key);
    try { window.history.replaceState(null, "", `#${key}`); } catch { /* sandboxed */ }
  };
  const customerFields = (
    <div className="grid gap-4 sm:grid-cols-2">
      <Row label="Customer debt limit (TZS)"><Input aria-label="Customer debt limit" type="number" min={0} step={1} inputMode="numeric" value={debtLimit || ""} placeholder="0 — disabled" onChange={(e) => setDebtLimit(Math.max(0, Math.round(Number(e.target.value) || 0)))} className="h-11" /></Row>
      <Row label="Customer loyalty reward (%)"><Input aria-label="Customer loyalty reward" type="number" min={0} max={100} step="0.01" inputMode="decimal" value={loyalty} onChange={(e) => setLoyalty(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} className="h-11" /><Hint>Paid back to the wallet on every wallet purchase. 0% — no loyalty rewards.</Hint></Row>
    </div>
  );
  const moduleRow = ({ moduleKey, title, hint, value, onChange }: { moduleKey: "kitchen" | "prepaidWallet"; title: string; hint: string; value: boolean; onChange: (v: boolean) => void }) => {
    const avail = moduleAvailable(moduleKey, store, account.plan);
    return <ToggleRow id={`module-${moduleKey}`} title={title} hint={avail.available ? hint : avail.reason ?? hint} checked={avail.available && value} disabled={!avail.available} onChange={onChange} />;
  };
  const subscriptionCard = (
    <>
      {sub && can("settings.manage") && (
        <div className="bg-gradient-to-br from-primary to-warning text-primary-foreground rounded-2xl p-6 shadow-lg">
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

    </>
  );

  return (
    <StaffShell active="settings">
      {isOwner && <div className="mb-4 rounded-xl overflow-hidden empty:hidden"><PaymentTestModeBanner /></div>}
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold flex items-center gap-2"><SettingsIcon className="w-7 h-7 text-primary" /> Store settings</h1>
        <p className="text-muted-foreground">{can("settings.manage") ? "Store profile and payment settings" : "Customer debt limit"}</p>
      </div>

      {!isOwner ? (
        <form onSubmit={save} className="max-w-3xl">
          <Section title="Customers & wallets" hint="Credit and rewards for customers of this store.">
            {customerFields}
          </Section>
          <SaveBar />
        </form>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8 items-start">
          <nav aria-label="Settings sections" className="min-w-0 lg:sticky lg:top-36">
            <div className="-mx-3 px-3 flex gap-2 overflow-x-auto pb-1 md:mx-0 md:px-0 md:flex-wrap lg:flex-col lg:gap-1 lg:overflow-visible [scrollbar-width:none]">
              {groups.map((g) => (
                <button key={g.key} type="button" onClick={() => openGroup(g.key)} aria-current={group === g.key ? "page" : undefined}
                  className={`shrink-0 inline-flex items-center gap-2 h-10 px-3.5 rounded-full lg:rounded-lg border lg:border-transparent text-sm font-semibold text-left whitespace-nowrap transition-colors ${group === g.key ? "bg-primary text-primary-foreground border-primary lg:bg-primary/10 lg:text-primary" : "bg-card text-muted-foreground hover:text-foreground lg:bg-transparent lg:hover:bg-muted"}`}>
                  <g.icon className="w-4 h-4 shrink-0" />{g.label}
                </button>
              ))}
            </div>
          </nav>

          <div className="min-w-0 max-w-3xl w-full">
            {group === "profile" && (
              <form onSubmit={save}>
                <Section title="Store profile" hint="How the store appears to staff and customers.">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Row label="Store name"><Input value={name} onChange={(e) => setName(e.target.value)} className="h-11" /></Row>
                    <Row label="Business type">
                      <Select value={businessType} onValueChange={(v) => { if (v) setBusinessType(v as BusinessType); /* the dropdown reports "" while the store is still loading */ }}>
                        <SelectTrigger aria-label="Business type" className="h-11"><span className="truncate">{BUSINESS_LABELS[businessType] ?? BUSINESS_LABELS[store?.business_type ?? "canteen"]}</span></SelectTrigger>
                        <SelectContent>{BUSINESS_GROUPS.map((g) => <SelectGroup key={g.label}><SelectLabel>{g.label}</SelectLabel>{g.types.map((t) => <SelectItem key={t} value={t}>{BUSINESS_LABELS[t]}</SelectItem>)}</SelectGroup>)}</SelectContent>
                      </Select>
                    </Row>
                    <Row label="Location"><Input value={location} onChange={(e) => setLocation(e.target.value)} className="h-11" /></Row>
                    <Row label="Contact phone"><Input value={contact} onChange={(e) => setContact(e.target.value)} inputMode="tel" className="h-11" /></Row>
                    <Row label="Currency"><Input value={currency} onChange={(e) => setCurrency(e.target.value)} className="h-11" /></Row>
                    <Row label="Low-balance nudge"><Input type="number" inputMode="numeric" value={low} onChange={(e) => setLow(Number(e.target.value) || 0)} className="h-11" /><Hint>Customers are reminded to top up below this wallet balance.</Hint></Row>
                  </div>
                </Section>
                <SaveBar />
              </form>
            )}

            {group === "receipts" && (
              <form onSubmit={save}>
                <Section title="Receipts" hint="Printed on every receipt.">
                  <Row label="Receipt printer paper">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {([["80", "80mm (3-inch)", "Desktop thermal printer"], ["58", "58mm (2-inch)", "Handheld POS / Bluetooth printer"]] as const).map(([v, l, d]) => (
                        <button key={v} type="button" onClick={() => setPaper(v)} aria-pressed={paper === v} className={`rounded-lg border p-3 text-left min-h-12 ${paper === v ? "border-primary bg-primary/10" : "bg-card"}`}>
                          <div className="font-semibold">{l}</div><div className="text-xs text-muted-foreground">{d}</div>
                        </button>
                      ))}
                    </div>
                  </Row>
                  <ToggleRow id="auto-print-receipt" title="Open the print window after each payment" hint="Off: the till takes the payment and stays on the sale screen; no window opens. The receipt waits under Last receipt, where Reprint prints it when a customer asks. Use this when the fiscal machine (EFD) prints the receipt." checked={autoPrint} onChange={setAutoPrint} />
                  <p className="text-xs text-muted-foreground">TIN, VRN and VAT on receipts are set in <button type="button" className="underline font-semibold" onClick={() => openGroup("tax")}>Tax</button>.</p>
                  <Row label="Receipt email (optional)"><Input type="email" value={receiptEmail} onChange={(e) => setReceiptEmail(e.target.value)} className="h-11" /></Row>
                  <Row label="Business logo on receipt">
                    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
                      {receiptLogo && <img src={receiptLogo} alt="Receipt logo" className="h-14 w-14 shrink-0 object-contain rounded border bg-card" />}
                      <Input type="file" accept="image/*" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setReceiptLogo(await shrinkLogo(f)); }} />
                      {receiptLogo && <Button type="button" variant="outline" size="sm" className="col-start-2 justify-self-start" onClick={() => setReceiptLogo("")}>Remove</Button>}
                    </div>
                  </Row>
                  <Row label="Staff badge colour">
                    <div className="flex flex-wrap items-center gap-3">
                      <input type="color" aria-label="Staff badge colour" value={badgeAccent(badgeColor) ?? DEFAULT_BADGE_COLOR} onChange={(e) => setBadgeColor(e.target.value)} className="h-11 w-14 cursor-pointer rounded border bg-card p-1" />
                      <span className="text-sm text-muted-foreground">{badgeAccent(badgeColor) ?? (receiptLogo ? "Taken from your logo" : "Red")}</span>
                      {badgeAccent(badgeColor) && <Button type="button" variant="outline" size="sm" onClick={() => setBadgeColor("")}>Use the logo's colour</Button>}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">Used for the corners, photo frame and role label on printed staff badges (Team → a person → Print badge).</p>
                  </Row>
                </Section>
                <SaveBar />
              </form>
            )}

            {group === "payments" && (
              <>
                <form onSubmit={save}>
                  <Section title="Payments" hint="How customers pay at the counter.">
                    <ToggleRow id="mobile-tender" title="Mobile Money (Lipa Namba) tender" hint="Enable mobile-money as a POS tender option." checked={mobile} onChange={setMobile} />
                  </Section>
                  <SaveBar />
                </form>
                <div className="mt-4 grid gap-4 [&>*]:mt-0 [&>*]:max-w-none">
                  {store && <LipaNumbersManager value={store.lipa_numbers} onSave={(list) => updateStore({ lipa_numbers: list })} />}
                  {store && (
                    <Link to="/gateway" className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border bg-card p-4 hover:bg-muted">
                      <span className="flex items-center gap-3 min-w-0"><Smartphone className="w-5 h-5 text-primary shrink-0" /><span className="min-w-0 break-words"><b>BytePay Gateway</b><br /><span className="text-sm text-muted-foreground">Confirm mobile money payments automatically from a counter phone</span></span></span>
                      <ArrowUpRight className="w-4 h-4" />
                    </Link>
                  )}
                  {store && <SelcomSettingsCard storeId={store.id} />}
                </div>
              </>
            )}

            {group === "customers" && (
              <form onSubmit={save}>
                <Section title="Customers & wallets" hint="Credit, rewards and prepaid wallets.">
                  {customerFields}
                  {!retail && <NumberRow title="Extra charge (%)" hint={<>Added on top of the customer's basket at menu checkout. Set <b>0</b> to charge the full item amount only.</>} value={serviceRate} onChange={setServiceRate} max={100} step="0.01" />}
                  {moduleRow({ moduleKey: "prepaidWallet", title: "Customer prepaid wallets & Top-ups", hint: "Customers keep money on a wallet and pay from it. Off: customer credit and debt still work.", value: walletModule, onChange: setWalletModule })}
                </Section>
                <SaveBar />
              </form>
            )}

            {group === "delivery" && store && (
              <>
                <div className="[&>section]:mt-0 [&>section]:max-w-none"><DeliverySettingsCard key={store.id} store={store} /></div>
                {!retail && (
                  <form onSubmit={save} className="mt-4">
                    <Section title="Menu delivery fee" hint="For the food menu checkout when the store location is not set.">
                      <NumberRow title="Delivery cost" hint={<>Flat fee when the customer chooses <b>Delivery</b>. Set <b>0</b> for free delivery.</>} value={deliveryFee} onChange={setDeliveryFee} />
                    </Section>
                    <SaveBar />
                  </form>
                )}
              </>
            )}

            {group === "tax" && (
              <form onSubmit={save}>
                <Section title="Tax (VAT)" hint="How this store charges VAT and the details printed for TRA.">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Row label="TIN number"><Input value={tin} onChange={(e) => setTin(e.target.value)} placeholder="123-456-789" className="h-11" /></Row>
                    <Row label="VRN number"><Input value={vrn} onChange={(e) => setVrn(e.target.value)} placeholder="40-012345-A" className="h-11" /><Hint>Only VAT-registered businesses have a VRN and may charge VAT.</Hint></Row>
                  </div>
                  <ToggleRow id="vat-enabled" title="Charge VAT" hint={vrn.trim() ? "On: sales carry VAT 18% on standard items (tax code A). Off: no VAT on sales, receipts or the VAT report." : "Add the VRN first. A business without a VRN must not charge VAT."} checked={!!vrn.trim() && vatOn} disabled={!vrn.trim()} onChange={setVatOn} />
                  {vrn.trim() && vatOn && <>
                    <div className="rounded-lg border p-3 space-y-2">
                      <div className="font-semibold text-sm">How prices are set</div>
                      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="How prices are set">
                        {([["inclusive", "Prices include VAT", "The shelf price is what the customer pays. The receipt shows the VAT inside it. Usual for supermarkets.", "Item TZS 11,800 → customer pays TZS 11,800 (VAT TZS 1,800 inside)"], ["exclusive", "Add VAT at the till", "Item prices are before VAT; the till adds 18% on standard items. Usual for wholesale and business customers.", "Item TZS 10,000 → customer pays TZS 11,800 (VAT TZS 1,800 added)"]] as const).map(([value, label, hint, example]) => (
                          <label key={value} className={`flex items-start gap-2 p-3 rounded-lg border cursor-pointer ${vatMode === value ? "border-primary bg-primary/5" : ""}`}>
                            <input type="radio" name="vat-mode" checked={vatMode === value} onChange={() => setVatMode(value)} className="mt-1 w-4 h-4 accent-primary" />
                            <span className="min-w-0"><span className="block text-sm font-semibold">{label}</span><span className="block text-xs text-muted-foreground">{hint}</span><span className="block text-xs mt-1 font-medium">{example}</span></span>
                          </label>
                        ))}
                      </div>
                      {vatMode !== (store?.tax?.mode ?? "inclusive") && <p className="text-xs text-amber-700">Changing this affects new sales only. With "Add VAT at the till", customers pay 18% more than the shelf price on standard items, so check your prices first.</p>}
                    </div>
                    <ToggleRow id="vat-receipt" title="Show VAT on receipts" hint="Prints the VAT line (included, or subtotal + VAT) on every receipt." checked={vatReceipt} onChange={setVatReceipt} />
                    <Row label="Tax code for new items">
                      <select aria-label="Tax code for new items" value={vatDefault} onChange={(e) => setVatDefault(e.target.value as TaxCode)} className="h-11 w-full rounded-md border bg-background px-3 text-sm">
                        {TAX_CODES.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.label}</option>)}
                      </select>
                      <Hint>Change single items in Inventory, or whole categories in Finance → VAT report.</Hint>
                    </Row>
                  </>}
                  <ToggleRow id="grn-vat-inclusive" title="Supplier invoices include VAT" hint="Default for receiving goods (GRN). On: invoice prices already include VAT 18%. Off: VAT 18% is added on top. Each GRN can still change it." checked={grnVatInclusive} onChange={setGrnVatInclusive} />
                  <FiscalStatus tin={tin} vrn={vrn} mode={!vrn.trim() || !vatOn ? "none" : vatMode} />
                  <TaxPaymentNote />
                </Section>
                <SaveBar />
              </form>
            )}

            {group === "fiscal" && store && (
              <div className="[&>section]:max-w-none"><FiscalDevicesCard key={store.id} store={store} /></div>
            )}

            {group === "pricing" && (
              <form onSubmit={save}>
                <Section title="Pricing & stock" hint="Margins and how supplier goods are costed.">
                  {retail ? (
                    <NumberRow title="Target retail markup (%)" hint="Suggests a new selling price when purchase cost changes" value={markup} onChange={(n) => setMarkup(Math.max(0, Math.min(100, n)))} max={100} step="0.5" />
                  ) : (
                    <>
                      <NumberRow title="Target food margin (%)" hint="Dishes below this show as squeezed" value={foodMargin} onChange={(n) => setFoodMargin(Math.max(0, Math.min(100, n)))} max={100} step="0.5" />
                      <NumberRow title="Minimum margin floor (%)" hint="Dishes below this show a red alert" value={foodFloor} onChange={(n) => setFoodFloor(Math.max(0, Math.min(100, n)))} max={100} step="0.5" />
                    </>
                  )}
                </Section>
                <SaveBar />
              </form>
            )}

            {group === "staff" && (
              <form onSubmit={save}>
                <Section title="Staff & shifts" hint="Commission, shift closing and table service.">
                  <NumberRow title="Staff commission (%)" hint={<>Default share of the sales value each staff member handled. Override per member in <b>Team → Performance</b>. Set <b>0</b> to disable commissions.</>} value={commissionRate} onChange={setCommissionRate} max={100} step="0.01" />
                  <ToggleRow id="shift-stock-count" title="Enable Shift Stock Count" hint="Off: cashiers close a shift with the cash drawer count only. On: they also count stock — shops see only the items sold during that shift." checked={shiftCount} onChange={setShiftCount} />
                  {shiftCount && <ToggleRow id="cashier-autofill" title="Allow Cashiers to Autofill Shift Count" hint="Lets cashiers copy the system quantity into the count. Every copied line is marked with who did it and when. Supervisors and owners can always autofill." checked={cashierAutofill} onChange={setCashierAutofill} />}
                  {!retail && <>
                    <ToggleRow id="waiter-tables" title="Waiter tables & sections" hint="Credit each sale to the waiter serving that table. Assign tables in Tables. Off = sales are credited to whoever rings them up." checked={waiterTables} onChange={setWaiterTables} />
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
                  </>}
                </Section>
                <SaveBar />
              </form>
            )}

            {group === "kitchen" && (
              <>
                <form onSubmit={save}>
                  <Section title="Kitchen" hint="Cooking, recipes and leftovers.">
                    {moduleRow({ moduleKey: "kitchen", title: "Kitchen & recipes", hint: "Kitchen screen, pot recipes, production, menu requests and the Kitchen staff role.", value: kitchenModule, onChange: setKitchenModule })}
                    {!retail && <ToggleRow id="safe-carry" title="Allow Safe Carry-Over" hint="Off: closed pot leftovers are wastage. On: safely stored portions may return next day after a food safety check." checked={carryOver} onChange={setCarryOver} />}
                  </Section>
                  <SaveBar />
                </form>
                {hasBuffet(store?.business_type) && <div className="mt-4"><BuffetRatesCard /></div>}
              </>
            )}

            {group === "plan" && (sub ? subscriptionCard : <p className="text-muted-foreground">No subscription found.</p>)}
          </div>
        </div>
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


function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="bg-surface border rounded-2xl p-4 sm:p-6 space-y-4 min-w-0">
      <div><h2 className="text-lg font-bold">{title}</h2>{hint && <p className="text-sm text-muted-foreground">{hint}</p>}</div>
      {children}
    </section>
  );
}

function Hint({ children }: { children: React.ReactNode }) {
  return <span className="mt-1 block text-xs text-muted-foreground">{children}</span>;
}

function ToggleRow({ id, title, hint, checked, onChange, disabled }: { id: string; title: string; hint: React.ReactNode; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border rounded-lg p-3">
      <Label htmlFor={id} className="grid gap-1 cursor-pointer"><span className="font-semibold text-sm">{title}</span><span className="text-xs font-normal text-muted-foreground">{hint}</span></Label>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}

function NumberRow({ title, hint, value, onChange, max, step = "any" }: { title: string; hint: React.ReactNode; value: number; onChange: (n: number) => void; max?: number; step?: string }) {
  return (
    <div className="grid grid-cols-1 min-[420px]:grid-cols-[minmax(0,1fr)_auto] items-center gap-2 min-[420px]:gap-3 border rounded-lg p-3">
      <div className="min-w-0"><div className="font-semibold text-sm">{title}</div><div className="text-xs text-muted-foreground">{hint}</div></div>
      <Input type="number" min={0} max={max} step={step} inputMode="decimal" aria-label={title} value={value} onChange={(e) => onChange(Number(e.target.value) || 0)} className="h-11 w-full min-[420px]:w-28 text-right" />
    </div>
  );
}

/** Save stays in reach on long sections: above the phone bottom bar, at the bottom edge on larger screens. */
function SaveBar() {
  return (
    <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-4 z-30 mt-4 rounded-2xl bg-surface/95 supports-[backdrop-filter]:bg-surface/80 backdrop-blur border shadow-lg p-2">
      <Button type="submit" className="w-full h-11 rounded-xl"><Save className="w-4 h-4 mr-2" /> Save settings</Button>
    </div>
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
    <Modal title={`Pay for ${PLAN_LABEL[plan]}`} onClose={onClose} size="md">
      <div>
        <p className="text-sm text-muted-foreground">Amount due: <span className="font-semibold text-foreground">{amount === 0 ? "Free" : formatTZS(amount)}</span> / month</p>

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
    </Modal>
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
