/** grn_manager = storekeeper: receives supplier goods (GRN) only; no sales, money screens or settings. */
/** delivery = rider: sees only orders assigned to them, marks picked up / delivered and collects payment on delivery. */
export type StaffRole = "cashier" | "waiter" | "kitchen" | "grn_manager" | "delivery" | "supervisor" | "owner";
export type Permission =
  | "pos.sell" | "pos.wallet" | "pos.wallet_qr" | "pos.refund" | "shift.manage"
  | "customers.view" | "customers.topup"
  | "inventory.view" | "inventory.edit"
  | "finance.view" | "finance.edit" | "analytics.view"
  | "team.view" | "team.manage_cashier" | "team.manage_all" | "settings.manage" | "settings.credit" | "kitchen.produce"
  /** Receive goods (GRN drafts, posting, returns with a manager's PIN). */
  | "grn.receive"
  /** Approve GRN differences, reversals and selling-price changes. */
  | "grn.approve"
  /** Run the online-order board: accept, pack, assign riders, receive rider cash. */
  | "delivery.manage"
  /** Rider: own assigned deliveries and the cash collected on them. */
  | "delivery.ride";

export const PERMISSIONS: Record<StaffRole, Permission[]> = {
  waiter: ["pos.sell", "pos.wallet_qr", "shift.manage"],
  // Cooks log pots and move orders; no money, wallets, refunds or settings.
  kitchen: ["kitchen.produce"],
  grn_manager: ["grn.receive", "inventory.view"],
  delivery: ["delivery.ride"],
  cashier: ["pos.sell", "pos.wallet", "pos.refund", "shift.manage", "customers.view", "customers.topup", "inventory.view", "delivery.manage"],
  supervisor: ["pos.sell", "pos.wallet", "pos.refund", "shift.manage", "customers.view", "customers.topup", "inventory.view", "inventory.edit", "finance.view", "finance.edit", "analytics.view", "team.view", "team.manage_cashier", "settings.credit", "kitchen.produce", "grn.receive", "grn.approve", "delivery.manage"],
  owner: ["pos.sell", "pos.wallet", "pos.refund", "shift.manage", "customers.view", "customers.topup", "inventory.view", "inventory.edit", "finance.view", "finance.edit", "analytics.view", "team.view", "team.manage_cashier", "team.manage_all", "settings.manage", "kitchen.produce", "grn.receive", "grn.approve", "delivery.manage"],
};

export function requiresStaffPin(role: StaffRole) { return role !== "waiter"; }
export function canAssignStaffRole(role: StaffRole, manageAll: boolean) {
  return manageAll || role === "cashier" || role === "waiter" || role === "kitchen" || role === "delivery";
}
export function validateStaffInput(input: { full_name: string; phone: string; password: string; role: StaffRole; staff_pin?: string }) {
  if (!input.full_name.trim() || !input.phone.trim() || !input.password) return "Name, phone and password are required";
  if (input.password.length < 4) return "Password must be at least 4 characters";
  if (requiresStaffPin(input.role) && !/^\d{4,6}$/.test(input.staff_pin ?? "")) return "Staff PIN must be 4–6 digits";
  return null;
}