/**
 * Store modules: what a store actually uses, chosen by the owner in Settings.
 *
 * businessFeatures (subscription-rules) says what a business type and package
 * may use; `store.modules` lets the owner switch a module off (never on beyond
 * what the package allows). Screens read storeFeatures(store) only, so a
 * switched-off module disappears everywhere at once. Turning a module off
 * hides screens; it never deletes records.
 */
import { businessFeatures, type SubscriptionPlan } from "./subscription-rules";
import { isRetail, type BusinessType } from "./business-rules";
import type { StaffRole } from "./staff-rules";

export type StoreModules = {
  /** Kitchen, pot recipes, production and menu requests. */
  kitchen?: boolean;
  /** Customer prepaid wallets and the Top-ups screen. */
  prepaidWallet?: boolean;
  /** Online orders with delivery riders. Shops opt in; food businesses have it on unless switched off. */
  delivery?: boolean;
};
type StoreLike = { business_type?: BusinessType; modules?: StoreModules; subscription?: { plan: SubscriptionPlan } } | null | undefined;

export function storeFeatures(store: StoreLike, plan?: SubscriptionPlan) {
  const base = businessFeatures(store?.business_type, plan ?? store?.subscription?.plan);
  const m = store?.modules ?? {};
  const kitchen = base.kitchen && m.kitchen !== false;
  const onlineOrders = isRetail(store?.business_type) ? m.delivery === true : m.delivery !== false;
  return { ...base, kitchen, recipes: base.recipes && kitchen, prepaidWallet: base.prepaidWallet && m.prepaidWallet !== false, onlineOrders };
}

export type ModuleKey = keyof StoreModules;
/** Whether the owner can switch a module on for this store, and why not. */
export function moduleAvailable(key: ModuleKey, store: StoreLike, plan?: SubscriptionPlan): { available: boolean; reason?: string } {
  const base = businessFeatures(store?.business_type, plan ?? store?.subscription?.plan);
  if (key === "kitchen" && !base.kitchen) {
    return { available: false, reason: "A kitchen inside a shop or supermarket (cooked food sold next to shelf stock) needs the mixed-stock setup. Ask BitePay support to enable it when your kitchen is ready." };
  }
  if (key === "prepaidWallet" && !base.prepaidWallet) return { available: false, reason: "Prepaid wallets need the Growth package or higher." };
  return { available: true };
}

/** Staff roles offered in Team for this store (existing staff keep their role). */
export function rolesFor(store: StoreLike, features = storeFeatures(store)): StaffRole[] {
  const retail = isRetail(store?.business_type);
  return (["cashier", "waiter", "kitchen", "grn_manager", "delivery", "supervisor", "owner"] as StaffRole[])
    .filter((r) => (r !== "kitchen" || features.kitchen) && (r !== "waiter" || !retail) && (r !== "delivery" || features.onlineOrders));
}
