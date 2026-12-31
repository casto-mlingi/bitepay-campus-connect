import { BrandLogo } from "@/components/brand-logo";
import { storeFeatures } from "@/lib/store-modules";
import { Link, useNavigate, Navigate } from "@tanstack/react-router";
import { ChefHat, LogOut, LayoutDashboard, Store, Package, BarChart3, Maximize2, Minimize2, Wallet, Users, ClipboardCheck, WifiOff, Wifi, Users2, Settings, Building2, Activity, HandCoins, Grid2X2, ReceiptText, BedDouble, Bike, Menu, X } from "lucide-react";
import { isRetail } from "@/lib/business-rules";
import { hasRooms, canCheckOut } from "@/lib/hotel";
import { useStore } from "@/lib/store";
import { useEffect, useState, type ReactNode } from "react";
import { SyncPill } from "@/components/sync-pill";
import { LanguageSwitcher } from "@/components/language-switcher";
import { useT } from "@/lib/i18n";
import { NotificationBell } from "@/components/notification-bell";
import { useAlertNotifications } from "@/lib/use-alert-notifications";
import { Button } from "@/components/ui/button";
import { UpdateBanner } from "@/components/update-banner";
import { APP_VERSION } from "@/lib/app-version";
import { useRosterAlerts } from "@/lib/use-roster-alerts";
import { urgentAlerts } from "@/lib/roster-alerts";
import { RosterNotice } from "@/components/roster-bits";

export type StaffTab = "deliveries" | "kitchen" | "orders" | "me" | "pos" | "inventory" | "analytics" | "finance" | "customers" | "shift" | "team" | "settings" | "stores" | "credit" | "tables" | "hotel";

type SectionGroup = "daily" | "money" | "admin";
const GROUP_OF: Record<string, SectionGroup> = {
  "/staff": "daily", "/kitchen": "daily", "/deliveries": "daily", "/pos": "daily", "/shift": "daily", "/customers": "daily", "/topups": "daily", "/tables": "daily", "/hotel": "daily", "/my-performance": "daily",
  "/inventory": "money", "/finance": "money", "/analytics": "money", "/credit": "money",
  "/team": "admin", "/settings": "admin", "/stores": "admin",
};
const GROUP_LABEL: Record<SectionGroup, string> = { daily: "Every day", money: "Stock and money", admin: "Manage" };

export function StaffShell({ children, active }: { children: ReactNode; active?: StaffTab }) {
  const { currentUser, logout, activeShift, isOnline, pendingSales, hasStaffRole, can, store, orders, subscriptionDaysLeft, isSubscriptionBlocked, topUpRequests, myStores, currentStoreId, switchStore, waiterTablesEnabled } = useStore();

  const retail = isRetail(store?.business_type);
  const rosterAlerts = useRosterAlerts();
  // Managers see how many people need attention in Team; nobody else gets a number there.
  const teamBadge = hasStaffRole("supervisor") ? urgentAlerts(rosterAlerts.all).length : 0;
  const features = storeFeatures(store);
  const pendingTopUps = topUpRequests.filter((r) => r.status === "pending").length;
  // Riders see only their deliveries; sales and orders of the store stay with the counter.
  const riderOnly = can("delivery.ride") && !can("pos.sell");
  const noSales = currentUser?.staff_role === "grn_manager";
  const deliveryOn = features.onlineOrders && (can("delivery.manage") || can("delivery.ride"));
  const newOnline = deliveryOn ? orders.filter((o) => o.channel === "online" && !o.reversed && !o.is_reversal && (can("delivery.manage") ? o.status === "new" && !(o.payment_method === "lipa" && o.payment_status !== "paid") : o.rider_id === currentUser?.id && o.status === "ready" && !o.out_at)).length : 0;
  const { t } = useT();
  const navigate = useNavigate();
  const [isFull, setIsFull] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  useAlertNotifications();

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMoreOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [moreOpen]);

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
  const roleTone = role === "owner" ? "bg-primary/10 text-primary" : role === "supervisor" ? "bg-success/10 text-foreground" : "bg-muted text-muted-foreground";

  const sections: { to: string; icon: ReactNode; label: string; active?: boolean; badge?: number }[] = [];
  const add = (show: unknown, to: string, icon: ReactNode, label: string, active?: boolean, badge?: number) => { if (show) sections.push({ to, icon, label, active, badge }); };
  add(!riderOnly && !noSales, "/staff", <LayoutDashboard className="w-4 h-4" />, t(retail ? "Home" : "Live Orders"), active === "orders");
  add(features.kitchen && can("kitchen.produce"), "/kitchen", <ChefHat className="w-4 h-4" />, t("Kitchen"), active === "kitchen");
  add(deliveryOn, "/deliveries", <Bike className="w-4 h-4" />, t(can("delivery.manage") ? "Online orders" : "My deliveries"), active === "deliveries", newOnline);
  add(can("pos.sell"), "/pos", <Store className="w-4 h-4" />, t("POS"), active === "pos");
  add(can("shift.manage"), "/shift", <ClipboardCheck className="w-4 h-4" />, t("Shift"), active === "shift");
  add(can("customers.view"), "/customers", <Users className="w-4 h-4" />, t("Customers"), active === "customers");
  add(features.prepaidWallet && can("customers.topup"), "/topups", <ReceiptText className="w-4 h-4" />, t("Top-ups"), false, pendingTopUps);
  add(hasStaffRole("supervisor") || can("grn.receive"), "/inventory", <Package className="w-4 h-4" />, t("Inventory"), active === "inventory");
  add(hasStaffRole("supervisor"), "/finance", <Wallet className="w-4 h-4" />, t("Finance"), active === "finance");
  add(hasStaffRole("supervisor"), "/analytics", <BarChart3 className="w-4 h-4" />, t("Analytics"), active === "analytics");
  add(can("customers.topup"), "/credit", <HandCoins className="w-4 h-4" />, t("Credit"), active === "credit");
  add(waiterTablesEnabled && can("pos.sell"), "/tables", <Grid2X2 className="w-4 h-4" />, t("Tables"), active === "tables");
  add(hasRooms(store?.business_type) && canCheckOut(currentUser?.staff_role), "/hotel", <BedDouble className="w-4 h-4" />, t("Rooms"), active === "hotel");
  add(can("team.view"), "/team", <Users2 className="w-4 h-4" />, t("Team"), active === "team", teamBadge);
  add(can("settings.manage") || can("settings.credit"), "/settings", <Settings className="w-4 h-4" />, t("Settings"), active === "settings");
  add(myStores.length > 1 || can("settings.manage"), "/stores", <Building2 className="w-4 h-4" />, t("Stores"), active === "stores");
  const phoneSections = [...sections, { to: "/my-performance", icon: <Activity className="w-4 h-4" />, label: t("My stats"), active: active === "me", badge: 0 }];
  const moreBadge = sections.reduce((n, x) => n + (x.badge && x.badge > 0 ? x.badge : 0), 0);

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 bg-surface border-b">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 lg:px-8 min-h-12 py-1 md:min-h-16 md:py-2 flex items-center justify-between gap-1 sm:gap-4">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <Link to="/staff" className="flex items-center gap-2 min-w-0">
              <BrandLogo className="w-8 h-8 sm:w-9 sm:h-9 shrink-0" />
              <div className="min-w-0">
                <div className="font-bold leading-tight truncate text-sm md:text-base">{store?.name ?? "BytePay"}</div>
                <div className="hidden md:block text-[10px] uppercase tracking-wider text-muted-foreground truncate">{t("Staff Console")}</div>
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


          </div>
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {activeShift ? (
              <Link to="/shift" className="hidden lg:inline-flex items-center gap-1.5 text-xs font-semibold text-foreground bg-success/15 px-2.5 py-1.5 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-success motion-safe:animate-pulse" /> Shift open
              </Link>
            ) : (
              <Link to="/shift" className="hidden lg:inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground bg-muted px-2.5 py-1.5 rounded-full hover:bg-muted/70">
                {t("Open shift")}
              </Link>
            )}
            {can("shift.manage") && (
              <Link to="/shift" aria-label={activeShift ? t("Shift open") : t("Open shift")} title={activeShift ? t("Shift open") : t("Open shift")} className="lg:hidden relative h-9 w-9 grid place-items-center rounded-lg hover:bg-muted">
                <ClipboardCheck className={`w-5 h-5 ${activeShift ? "text-success" : "text-muted-foreground"}`} />
                {activeShift && <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-success ring-2 ring-surface motion-safe:animate-pulse" />}
              </Link>
            )}
            <span role="status" aria-label={isOnline ? t("Online") : `${t("Offline")} · ${pendingSales.length} ${t("queued")}`} title={isOnline ? t("Online") : `${t("Offline")} · ${pendingSales.length} ${t("queued")}`} className={`lg:hidden inline-flex items-center justify-center gap-0.5 h-9 min-w-9 px-1.5 rounded-lg text-[11px] font-bold ${isOnline ? "text-success" : "bg-destructive/10 text-destructive"}`}>
              {isOnline ? <Wifi className="w-5 h-5" /> : <WifiOff className="w-5 h-5" />}
              {!isOnline && pendingSales.length > 0 && pendingSales.length}
            </span>
            <div className="hidden lg:block"><SyncPill /></div>
            <div className="lg:hidden"><SyncPill compact /></div>
            <div className="hidden md:block"><LanguageSwitcher /></div>
            <NotificationBell />
            <span className={`hidden lg:inline-flex items-center gap-1 text-[10px] uppercase tracking-wider font-bold px-2 py-1 rounded-full ${isOnline ? "bg-success/15 text-foreground" : "bg-destructive/10 text-destructive"}`}>
              {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              {isOnline ? t("Online") : `${t("Offline")} · ${pendingSales.length} ${t("queued")}`}
            </span>
            <Button variant="ghost" size="icon"
              onClick={toggleFullscreen}
              className="hidden sm:flex h-10 w-10"
              aria-label={isFull ? "Exit full screen" : "Enter full screen"}
              title={isFull ? "Exit full screen" : "Enter full screen (kiosk mode)"}
            >
              {isFull ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </Button>
            <Link to="/my-performance" search={{ id: "", period: "month" }} title="My performance & commission" aria-label="My stats" className="hidden sm:flex h-10 w-10 items-center justify-center rounded-lg hover:bg-muted">
              <Activity className="w-4 h-4" />
            </Link>
            <div className="hidden lg:block text-sm text-right max-w-40">
              <div className="font-semibold leading-tight truncate">{currentUser?.full_name}</div>
              <div className={`text-[10px] uppercase tracking-wider font-bold inline-block px-1.5 py-0.5 rounded ${roleTone}`}>{role}</div>
            </div>
            <div className="hidden md:block"><Button variant="ghost" size="icon" onClick={signOut} aria-label="Sign out" title="Sign out"><LogOut className="w-4 h-4" /></Button></div>
            <button type="button" onClick={() => setMoreOpen(true)} aria-label={t("Menu")} aria-haspopup="dialog" aria-expanded={moreOpen} className="md:hidden relative h-9 w-9 grid place-items-center rounded-lg hover:bg-muted">
              <Menu className="w-5 h-5" />
              {moreBadge > 0 && <span className="absolute -top-0.5 -right-0.5 inline-flex items-center justify-center min-w-[16px] h-4 px-1 text-[10px] font-bold rounded-full bg-primary text-primary-foreground">{moreBadge}</span>}
            </button>
          </div>
        </div>
            <nav className="hidden md:flex items-center gap-1 overflow-x-auto min-w-0 max-w-7xl mx-auto px-3 lg:px-8 pb-2 [scrollbar-width:thin]">
              {sections.map((x) => <TopLink key={x.to} to={x.to} icon={x.icon} label={x.label} active={x.active} badge={x.badge} />)}
            </nav>
      </header>
      {active === "pos" && (
        <nav aria-label={t("Daily")} className="md:hidden bg-surface border-b flex items-center gap-1 px-2 py-1 overflow-x-auto [scrollbar-width:none]">
          {phoneSections.filter((x) => GROUP_OF[x.to] === "daily").map((x) => (
            <Link key={x.to} to={x.to} search={x.to === "/my-performance" ? ({ id: "", period: "month" } as never) : undefined} aria-label={x.label} title={x.label}
              className={`relative h-10 rounded-lg flex items-center justify-center gap-1.5 text-xs font-semibold [&>span>svg]:w-5 [&>span>svg]:h-5 ${x.active ? "shrink-0 px-3 bg-primary/10 text-primary" : "flex-1 min-w-10 text-muted-foreground"}`}>
              <span className="grid place-items-center">{x.icon}</span>{x.active && x.label}
              {!x.active && x.badge && x.badge > 0 ? <span className="absolute top-0.5 right-0.5 inline-flex items-center justify-center min-w-[16px] h-4 px-1 text-[10px] font-bold rounded-full bg-primary text-primary-foreground">{x.badge}</span> : null}
            </Link>
          ))}
        </nav>
      )}
      <UpdateBanner />
      <SubscriptionBanner daysLeft={subscriptionDaysLeft()} blocked={isSubscriptionBlocked()} status={store?.subscription.status} />
      <RosterNotice />
      <main className="max-w-7xl mx-auto min-w-0 px-3 sm:px-4 lg:px-8 py-4 md:py-6 pb-28 md:pb-6">{noSales && active === "orders" ? <Navigate to="/inventory" search={{ tab: "receive", production: "recipes", pots: "active" } as never} /> : children}
        {APP_VERSION && <p className="mt-6 text-center text-[10px] text-muted-foreground/70 select-text">{t("App version")}: {APP_VERSION}</p>}
      </main>
      {active !== "pos" && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-surface border-t flex pb-[env(safe-area-inset-bottom)]">
          {!riderOnly && !noSales && <BottomLink to="/staff" icon={<LayoutDashboard className="w-5 h-5" />} label={t(retail ? "Home" : "Orders")} active={active === "orders"} />}
          {can("pos.sell") ? <BottomLink to="/pos" icon={<Store className="w-5 h-5" />} label={t("POS")} active={false} />
            : deliveryOn && can("delivery.ride") ? <BottomLink to="/deliveries" icon={<Bike className="w-5 h-5" />} label={t("My deliveries")} active={active === "deliveries"} />
            : can("grn.receive") ? <BottomLink to="/inventory" icon={<Package className="w-5 h-5" />} label={t("Inventory")} active={active === "inventory"} />
            : features.kitchen ? <BottomLink to="/kitchen" icon={<ChefHat className="w-5 h-5" />} label={t("Kitchen")} active={active === "kitchen"} /> : null}
          <BottomLink to="/my-performance" icon={<Activity className="w-5 h-5" />} label="My stats" active={active === "me"} />
          {can("shift.manage") ? <BottomLink to="/shift" icon={<ClipboardCheck className="w-5 h-5" />} label={t("Shift")} active={active === "shift"} /> : null}
          <button type="button" onClick={() => setMoreOpen(true)} aria-haspopup="dialog" aria-expanded={moreOpen} className="relative flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-semibold text-muted-foreground">
            <Menu className="w-5 h-5" />{t("More")}
            {moreBadge > 0 && <span className="absolute top-1 left-1/2 ml-2 inline-flex items-center justify-center min-w-[16px] h-4 px-1 text-[10px] font-bold rounded-full bg-primary text-primary-foreground">{moreBadge}</span>}
          </button>
        </nav>
      )}
      {moreOpen && (
        <div role="dialog" aria-modal="true" aria-label={t("All sections")} className="md:hidden fixed inset-0 z-50 bg-black/40 flex items-end" onClick={() => setMoreOpen(false)}>
          <div className="w-full max-h-[80dvh] overflow-y-auto rounded-t-2xl bg-surface border-t p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-lg">{t("All sections")}</h2>
              <button type="button" aria-label="Close" onClick={() => setMoreOpen(false)} className="h-10 w-10 grid place-items-center rounded-lg hover:bg-muted"><X className="w-5 h-5" /></button>
            </div>
            <div className="mb-3 flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-2 text-sm">
              <span className="font-semibold truncate min-w-0">{currentUser?.full_name}</span>
              <span className={`text-[10px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded shrink-0 ${roleTone}`}>{role.replace("_", " ")}</span>
              <span className="ml-auto shrink-0"><LanguageSwitcher /></span>
              <button type="button" aria-label={t("Sign out")} title={t("Sign out")} onClick={() => { setMoreOpen(false); signOut(); }} className="inline-flex items-center justify-center h-9 w-9 rounded-lg text-muted-foreground hover:bg-muted"><LogOut className="w-4 h-4" /></button>
            </div>
            {myStores.length > 1 && (
              <label className="mb-3 flex items-center gap-2 text-sm">
                <Building2 className="w-4 h-4 text-muted-foreground shrink-0" />
                <select aria-label="Switch store" value={currentStoreId ?? ""} onChange={(e) => { switchStore(e.target.value); setMoreOpen(false); }} className="h-10 flex-1 min-w-0 rounded-lg border bg-background px-2 text-sm font-medium">
                  {myStores.map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
                </select>
              </label>
            )}
            {(["daily", "money", "admin"] as const).map((g) => {
              const items = phoneSections.filter((x) => GROUP_OF[x.to] === g);
              if (!items.length) return null;
              return (
                <section key={g} className="mb-3 last:mb-0">
                  <h3 className="mb-1.5 px-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{t(GROUP_LABEL[g])}</h3>
                  <div className="grid grid-cols-4 gap-2">
                    {items.map((x) => (
                      <Link key={x.to} to={x.to} search={x.to === "/my-performance" ? ({ id: "", period: "month" } as never) : undefined} onClick={() => setMoreOpen(false)} className={`relative flex flex-col items-center justify-center gap-1 rounded-xl border min-h-[4.5rem] px-1 py-2 text-[11px] font-semibold text-center ${x.active ? "border-primary bg-primary/10 text-primary" : "bg-card text-foreground"}`}>
                        <span className="[&>svg]:w-6 [&>svg]:h-6">{x.icon}</span>
                        <span className="leading-tight">{x.label}</span>
                        {x.badge && x.badge > 0 ? <span className="absolute top-1 right-1 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold rounded-full bg-primary text-primary-foreground">{x.badge}</span> : null}
                      </Link>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function SubscriptionBanner({ daysLeft, blocked, status }: { daysLeft: number; blocked: boolean; status?: string }) {
  if (blocked) {
    return (
      <div className="bg-destructive text-destructive-foreground px-4 py-3 text-sm text-center font-semibold">
        {status === "suspended" ? "Your BytePay account is suspended." : "Your BytePay subscription has expired."} Contact <Link to="/support" className="underline">support</Link> to reactivate.
      </div>
    );
  }
  if (daysLeft > 0 && daysLeft <= 7) {
    return (
      <div className="bg-warning/15 text-foreground px-4 py-2 text-xs text-center font-semibold">
        Subscription expires in {daysLeft} day{daysLeft === 1 ? "" : "s"}. <Link to="/support" className="underline">Renew now</Link>.
      </div>
    );
  }
  return null;
}

function TopLink({ to, icon, label, active, badge }: { to: string; icon: ReactNode; label: string; active?: boolean; badge?: number }) {
  return (
    <Link to={to} className={`relative flex items-center gap-1.5 px-3 min-h-11 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 ${active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
      {icon}{label}
      {badge && badge > 0 ? <span className="ml-1 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold rounded-full bg-primary text-primary-foreground">{badge}</span> : null}
    </Link>
  );
}

function BottomLink({ to, icon, label, active }: { to: string; icon: ReactNode; label: string; active?: boolean }) {
  return (
    <Link to={to} search={to === "/my-performance" ? ({ id: "", period: "month" } as never) : undefined}
      className={`flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-semibold ${active ? "text-primary" : "text-muted-foreground"}`}>
      {icon}{label}
    </Link>
  );
}
