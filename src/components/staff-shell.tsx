import { BrandLogo } from "@/components/brand-logo";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChefHat, LogOut, LayoutDashboard, Store, Package, BarChart3, Maximize2, Minimize2, Wallet, Users, ClipboardCheck, WifiOff, Wifi, Users2, Settings, Building2, Activity, HandCoins, Grid2X2, ReceiptText, BedDouble } from "lucide-react";
import { isRetail } from "@/lib/business-rules";
import { hasRooms, canCheckOut } from "@/lib/hotel";
import { businessFeatures } from "@/lib/subscription-rules";
import { useStore } from "@/lib/store";
import { useEffect, useState, type ReactNode } from "react";
import { SyncPill } from "@/components/sync-pill";
import { LanguageSwitcher } from "@/components/language-switcher";
import { useT } from "@/lib/i18n";
import { NotificationBell } from "@/components/notification-bell";
import { useAlertNotifications } from "@/lib/use-alert-notifications";

export type StaffTab = "kitchen" | "orders" | "me" | "pos" | "inventory" | "analytics" | "finance" | "customers" | "shift" | "team" | "settings" | "stores" | "credit" | "tables" | "hotel";

export function StaffShell({ children, active }: { children: ReactNode; active?: StaffTab }) {
  const { currentUser, logout, activeShift, isOnline, pendingSales, hasStaffRole, can, store, subscriptionDaysLeft, isSubscriptionBlocked, topUpRequests, myStores, currentStoreId, switchStore, waiterTablesEnabled } = useStore();

  const retail = isRetail(store?.business_type);
  const features = businessFeatures(store?.business_type, store?.subscription.plan);
  const pendingTopUps = topUpRequests.filter((r) => r.status === "pending").length;
  const { t } = useT();
  const navigate = useNavigate();
  const [isFull, setIsFull] = useState(false);
  useAlertNotifications();

  useEffect(() => {
    const onChange = () => setIsFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch { /* ignore */ }
  };

  const signOut = () => { logout(); navigate({ to: "/" }); };

  const role = currentUser?.staff_role ?? "cashier";
  const roleTone = role === "owner" ? "bg-amber-100 text-amber-700" : role === "supervisor" ? "bg-primary/10 text-primary" : "bg-slate-100 text-slate-700";

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 bg-surface border-b">
        <div className="max-w-7xl mx-auto px-4 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6 min-w-0 flex-1">
            <Link to="/staff" className="flex items-center gap-2">
              <BrandLogo className="w-9 h-9" />
              <div>
                <div className="font-bold leading-tight">{store?.name ?? "BitePay"}</div>
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{t("Staff Console")}</div>
              </div>
            </Link>
            {myStores.length > 1 && (
              <select
                aria-label="Switch store"
                value={currentStoreId ?? ""}
                onChange={(e) => switchStore(e.target.value)}
                className="hidden lg:block h-9 max-w-[180px] rounded-lg border bg-background px-2 text-sm font-medium"
              >
                {myStores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            )}

            <nav className="hidden md:flex items-center gap-1 overflow-x-auto min-w-0">
              <TopLink to="/staff" icon={<LayoutDashboard className="w-4 h-4" />} label={t(retail ? "Sales" : "Live Orders")} active={active === "orders"} />
              {can("kitchen.produce") && <TopLink to="/kitchen" icon={<ChefHat className="w-4 h-4" />} label={t("Kitchen")} active={active === "kitchen"} />}
              {can("pos.sell") && <TopLink to="/pos" icon={<Store className="w-4 h-4" />} label={t("POS")} active={active === "pos"} />}
              {can("shift.manage") && <TopLink to="/shift" icon={<ClipboardCheck className="w-4 h-4" />} label={t("Shift")} active={active === "shift"} />}
              {can("customers.view") && <TopLink to="/customers" icon={<Users className="w-4 h-4" />} label={t("Customers")} active={active === "customers"} />}
              {features.prepaidWallet && can("customers.topup") && <TopLink to="/topups" icon={<ReceiptText className="w-4 h-4" />} label={t("Top-ups")} active={false} badge={pendingTopUps} />}
              {hasStaffRole("supervisor") && <TopLink to="/inventory" icon={<Package className="w-4 h-4" />} label={t("Inventory")} active={active === "inventory"} />}
              {hasStaffRole("supervisor") && <TopLink to="/finance" icon={<Wallet className="w-4 h-4" />} label={t("Finance")} active={active === "finance"} />}
              {hasStaffRole("supervisor") && <TopLink to="/analytics" icon={<BarChart3 className="w-4 h-4" />} label={t("Analytics")} active={active === "analytics"} />}
              {can("customers.topup") && <TopLink to="/credit" icon={<HandCoins className="w-4 h-4" />} label={t("Credit")} active={active === "credit"} />}
              {waiterTablesEnabled && can("pos.sell") && <TopLink to="/tables" icon={<Grid2X2 className="w-4 h-4" />} label={t("Tables")} active={active === "tables"} />}
              {hasRooms(store?.business_type) && canCheckOut(currentUser?.staff_role) && <TopLink to="/hotel" search={{ tab: "rooms" }} icon={<BedDouble className="w-4 h-4" />} label={t("Rooms")} active={active === "hotel"} />}
          {can("team.view") && <TopLink to="/team" icon={<Users2 className="w-4 h-4" />} label={t("Team")} active={active === "team"} />}
              {(can("settings.manage") || can("settings.credit")) && <TopLink to="/settings" icon={<Settings className="w-4 h-4" />} label={t("Settings")} active={active === "settings"} />}
              {(myStores.length > 1 || can("settings.manage")) && <TopLink to="/stores" icon={<Building2 className="w-4 h-4" />} label={t("Stores")} active={active === "stores"} />}

            </nav>
          </div>
          <div className="flex items-center gap-2">
            {activeShift ? (
              <Link to="/shift" className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-100 px-2.5 py-1.5 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> Shift open
              </Link>
            ) : (
              <Link to="/shift" className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground bg-muted px-2.5 py-1.5 rounded-full hover:bg-muted/70">
                {t("Open shift")}
              </Link>
            )}
            <LanguageSwitcher />
            <SyncPill className="hidden sm:inline-flex" />
            <NotificationBell />
            <span className={`hidden sm:inline-flex items-center gap-1 text-[10px] uppercase tracking-wider font-bold px-2 py-1 rounded-full ${isOnline ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}`}>
              {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              {isOnline ? t("Online") : `${t("Offline")} · ${pendingSales.length} ${t("queued")}`}
            </span>
            <button
              onClick={toggleFullscreen}
              className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-muted hover:bg-muted/80"
              title={isFull ? "Exit full screen" : "Enter full screen (kiosk mode)"}
            >
              {isFull ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              {isFull ? t("Exit") : t("Full Screen")}
            </button>
            <Link to="/my-performance" search={{ id: "", period: "month" }} title="My performance & commission" className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-muted hover:bg-muted/80">
              <Activity className="w-4 h-4" /> {t("My stats")}
            </Link>
            <div className="hidden sm:block text-sm text-right">
              <div className="font-semibold leading-tight">{currentUser?.full_name}</div>
              <div className={`text-[10px] uppercase tracking-wider font-bold inline-block px-1.5 py-0.5 rounded ${roleTone}`}>{role}</div>
            </div>
            <button onClick={signOut} className="p-2 rounded-lg hover:bg-muted"><LogOut className="w-4 h-4" /></button>
          </div>
        </div>
        <div className="md:hidden max-w-7xl mx-auto px-4 pb-2 flex gap-1 overflow-x-auto">
          {active === "pos" && <><TopLink to="/staff" icon={<LayoutDashboard className="w-4 h-4" />} label={t(retail ? "Sales" : "Orders")} active={false} />
          <TopLink to="/pos" icon={<Store className="w-4 h-4" />} label={t("POS")} active /></>}
          {can("kitchen.produce") && <TopLink to="/kitchen" icon={<ChefHat className="w-4 h-4" />} label={t("Kitchen")} active={active === "kitchen"} />}
          {waiterTablesEnabled && can("pos.sell") && <TopLink to="/tables" icon={<Grid2X2 className="w-4 h-4" />} label={t("Tables")} active={active === "tables"} />}
              {hasRooms(store?.business_type) && canCheckOut(currentUser?.staff_role) && <TopLink to="/hotel" search={{ tab: "rooms" }} icon={<BedDouble className="w-4 h-4" />} label={t("Rooms")} active={active === "hotel"} />}
          {active === "pos" && <TopLink to="/shift" icon={<ClipboardCheck className="w-4 h-4" />} label={t("Shift")} active={false} />}
          {can("customers.view") && <TopLink to="/customers" icon={<Users className="w-4 h-4" />} label={t("Customers")} active={active === "customers"} />}
              {features.prepaidWallet && can("customers.topup") && <TopLink to="/topups" icon={<ReceiptText className="w-4 h-4" />} label={t("Top-ups")} active={false} badge={pendingTopUps} />}
          {hasStaffRole("supervisor") && <TopLink to="/inventory" icon={<Package className="w-4 h-4" />} label={t("Inventory")} active={active === "inventory"} />}
          {hasStaffRole("supervisor") && <TopLink to="/finance" icon={<Wallet className="w-4 h-4" />} label={t("Finance")} active={active === "finance"} />}
          {hasStaffRole("supervisor") && <TopLink to="/analytics" icon={<BarChart3 className="w-4 h-4" />} label={t("Analytics")} active={active === "analytics"} />}
          {can("team.view") && <TopLink to="/team" icon={<Users2 className="w-4 h-4" />} label={t("Team")} active={active === "team"} />}
          {(can("settings.manage") || can("settings.credit")) && <TopLink to="/settings" icon={<Settings className="w-4 h-4" />} label={t("Settings")} active={active === "settings"} />}
          {(myStores.length > 1 || can("settings.manage")) && <TopLink to="/stores" icon={<Building2 className="w-4 h-4" />} label={t("Stores")} active={active === "stores"} />}

        </div>
      </header>
      <SubscriptionBanner daysLeft={subscriptionDaysLeft()} blocked={isSubscriptionBlocked()} status={store?.subscription.status} />
      <main className="max-w-7xl mx-auto px-4 lg:px-8 py-4 md:py-6 pb-28 md:pb-6">{children}</main>
      {active !== "pos" && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-surface border-t grid grid-cols-4 pb-[env(safe-area-inset-bottom)]">
          <BottomLink to="/staff" icon={<LayoutDashboard className="w-5 h-5" />} label={t(retail ? "Sales" : "Orders")} active={active === "orders"} />
          {can("pos.sell") ? <BottomLink to="/pos" icon={<Store className="w-5 h-5" />} label={t("POS")} active={false} /> : <BottomLink to="/kitchen" icon={<ChefHat className="w-5 h-5" />} label={t("Kitchen")} active={active === "kitchen"} />}
          <BottomLink to="/my-performance" icon={<Activity className="w-5 h-5" />} label="My stats" active={active === "me"} />
          {can("shift.manage") ? <BottomLink to="/shift" icon={<ClipboardCheck className="w-5 h-5" />} label={t("Shift")} active={active === "shift"} /> : null}
        </nav>
      )}
    </div>
  );
}

function SubscriptionBanner({ daysLeft, blocked, status }: { daysLeft: number; blocked: boolean; status?: string }) {
  if (blocked) {
    return (
      <div className="bg-red-600 text-white px-4 py-3 text-sm text-center font-semibold">
        {status === "suspended" ? "Your BitePay account is suspended." : "Your BitePay subscription has expired."} Contact <Link to="/support" className="underline">support</Link> to reactivate.
      </div>
    );
  }
  if (daysLeft > 0 && daysLeft <= 7) {
    return (
      <div className="bg-amber-100 text-amber-800 px-4 py-2 text-xs text-center font-semibold">
        Subscription expires in {daysLeft} day{daysLeft === 1 ? "" : "s"}. <Link to="/support" className="underline">Renew now</Link>.
      </div>
    );
  }
  return null;
}

function TopLink({ to, icon, label, active, badge }: { to: string; icon: ReactNode; label: string; active?: boolean; badge?: number }) {
  return (
    <Link to={to} className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap ${active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
      {icon}{label}
      {badge && badge > 0 ? <span className="ml-1 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold rounded-full bg-amber-500 text-white">{badge}</span> : null}
    </Link>
  );
}

function BottomLink({ to, icon, label, active }: { to: string; icon: ReactNode; label: string; active?: boolean }) {
  return (
    <Link to={to} search={to === "/my-performance" ? ({ id: "", period: "month" } as never) : undefined}
      className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-semibold ${active ? "text-primary" : "text-muted-foreground"}`}>
      {icon}{label}
    </Link>
  );
}
