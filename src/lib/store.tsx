import { useSnapshotSync, type SyncState } from "@/lib/use-snapshot-sync";
import { nextStaffCode } from "./staff-code";
import { recordBlock, type StaffRecord } from "./staff-records";
import { forgetLogin, hasOfflineLogin, offlineLogin, rememberLogin } from "./offline-login";
import { decideReplay, isOpenQueued, QUEUE_VERSION } from "./queued-sales";
import { withinTime, recordSignIn, SIGNIN_SERVER_WAIT_MS, FIRST_SIGNIN_SERVER_WAIT_MS, SignInTimeout } from "./signin-timing";
import { isBill } from "./payables";
import type { MarginException, MarginPolicy } from "./margin";
import { repriced } from "./shelf-label";
import { nextBarcodes } from "./shelf-label";
import { STAFF_CREDIT_LIMIT } from "./staff-debts";
import { staffDebtBalances } from "./staff-debts";
import { buildReturn, creditNoteFor, reasonSummary, type ReturnLine } from "./returns";
import { previewClear, type ClearScope, type LossClear } from "./loss-clear";
import { approverByPin, creditIdFor, decided, pendingOnOrder, requestsOf, returnNeedsApproval, WRONG_PIN, type ReturnRequest } from "./return-requests";
import { storeFeatures } from "./store-modules";
import { createMemo, type BranchData } from "./store-finance";
import { saleTax, orderTaxFields, validTaxCode, type TaxCode, type TaxSettings } from "./vat";
import { riderCash, riderDebt, planHandover, outstanding as orderOutstanding, onlineCollectionBlock, isOpenReceivable, canAssignRider, failAttempt, type DeliveryAttempt, type RiderHandover, type OnlinePayment, type GeoPoint } from "./delivery";
import { placeOnlineOrderFn, placeMenuOrderFn, confirmCustomQuoteFn } from "./online-order.functions";
import { secretMatches } from "@/lib/secret-hash";
import { liveWallet, canonicalWallet, loyaltyReward } from "./wallet-balances";
import { shiftEvidence, ownOpenShifts as ownOpenShiftsOf, pickActiveShift, type FundTransfer } from "./shift-controls";
import { nextReceiptSeq } from "./receipt-seq";
import { currentDeviceLabel } from "./device-label";
import { confirmHandover, confirmShiftCount } from "./shift.functions";
import { isStaleShift } from "./shift-controls";
import { cellFor, copyWeek, cellId, excuseId, policyId, rosterBlock, validDate, validClock, validZone, dateIn, DEFAULT_GRACE_MIN, DEFAULT_TZ, type RosterRow, type CellRow, type ShiftTypeRow, type PolicyRow, type ExcuseRow, type ClockRow } from "./roster";
export type { RosterRow, CellRow, ShiftTypeRow, PolicyRow, ExcuseRow, ClockRow } from "./roster";
import { trueNow, syncClock } from "./server-clock";
import { serverTime } from "./clock.functions";
import type { LossDisposition, LossBasis, LossCharge, StaffDebtPayment } from "./staff-debts";
export type { StaffDebtPayment } from "./staff-debts";
import { safeBalance, validMovement, type SafeMovement } from "./safe-custody";
import { canCheckOut, canManageHotel, checkOutBlock, folio, validateRegistration, allocateFolioPayment, plannedCheckOut, checkInTime, DAY, type HotelRoom, type HotelStay, type BuffetRate, type MembershipPackage, type Member, type RoomStatus, type IdType } from "./hotel";
export type { HotelRoom, HotelStay, BuffetRate, MembershipPackage, Member } from "./hotel";
import { duplicateBlock, guestRef } from "./guest-register";
import { formatNida } from "./nida-ocr";
export type { SafeMovement } from "./safe-custody";
import { cashSettlement, walletSettlement, validWalletPayout, debtSince } from "./pos-payments";
import { billBalance, dueDate, validPayment, type Vendor, type VendorPayment } from "./payables";
export type { Vendor, VendorPayment } from "./payables";
import { uploadImage } from "@/lib/images.functions";
import { loginUser, logoutSession, renewSession } from "@/lib/auth.functions";
import { saveSessionToken, getSessionToken } from "@/lib/session-token";
import { savePassword, registerCustomer } from "@/lib/password.functions";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { hasTableService, isRetail, canApproveRefund, validScanGrant, newOrderId, type ScanGrant, type BusinessType } from "@/lib/business-rules";
import { ownerPackage, businessFeatures, storeCreationReason, PLAN_PRICE, PLAN_LABEL, type SubscriptionPlan } from "./subscription-rules";
import { buildWasteRows, nextWasteNo } from "./wastage";
import { MAX_KEPT_CHANGES, canRevert, keyOf, normalizeValue, stockDiff, undoCounted, type Change, type Field, type ItemImport, type Kind as ImportKind } from "./import-update";
import { ACCOUNT_LABEL, accountForReceipt, accountRows, applyDelta, bankAndMobile, isAccountId, methodOf, planBalanceSet, shortfall, withBalance, type AccountId, type BalanceAdjustment, type Treasury } from "./accounts";
import { TRADE_UNITS, retailStock, retailStockMap, retailUnitCost, retailUnitCostMap, type TradeUnit } from "./retail-stock";
import { returnCases as buildReturnCases, settlementCash, restockedMap, decisionByCase, settlementByCase, buildDecision, buildSettlement, type ReturnCase, type ReturnRecord, type DecisionInput, type SettlementInput } from "./return-cases";
import { voucherTotal, validPercent } from "./costing-rules";
import { normalizePack } from "./pack-units";
import { canAutofillCount } from "./shift-stock";
import { grnTotals, grnVariance, postBlock, postingRows, returnRows, nextGrnNo, correctionBlock, reversalWanted, VAT_RATE, type GoodsReceipt, type PriceRequest } from "./grn";
export type { GoodsReceipt, GrnLine, PriceRequest, VatMode, PaidFrom } from "./grn";
import { scalePotRecipe, type CookedPotRecipe, type FrozenIngredient } from "./pot-recipes";
import { applyRawChanges, rawStock, type RawStockMovement } from "./raw-stock";
export type { CookedPotRecipe } from "./pot-recipes";
import { normalizeCommercial, validateCommercial, validateBillingRecord, regionFor, findItem, makeBilling, subscriptionAfterBilling, type CommercialConfig, type BillingRecord, type BillingInput, type Currency, type Cycle, type Region } from "./commercial";
export { PLAN_PRICE, PLAN_LABEL, PLAN_FEATURES, type SubscriptionPlan } from "./subscription-rules";

export type Role = "customer" | "staff";
import { planPotClosure, pendingCarryOvers, isNextKitchenDay, type DisposalMode } from "./pot-closure";
import { potRemaining, platesFromPots, potTotals } from "@/lib/cooked-availability";
import { PERMISSIONS, requiresStaffPin, canAssignStaffRole, validateStaffInput, type StaffRole, type Permission } from "@/lib/staff-rules";
export type { StaffRole, Permission } from "@/lib/staff-rules";
/** A staff member's role in one specific store (multi-store support). */
export type StoreMembership = { store_id: string; staff_role: StaffRole };

export type Profile = {
  id: string;
  full_name: string;
  phone: string;
  password: string;
  wallet_balance: number; // legacy — for customers this reflects the ACTIVE canteen wallet
  updated_at?: number;
  wallet_anchors?: Record<string, { balance: number; transaction_ids: string[] }>;
  wallets?: Record<string, number>; // per-canteen balances (customers only)
  role: Role;
  staff_role?: StaffRole;
  staff_pin?: string;
  wallet_pin?: string; // customer-set PIN guarding wallet records & QR display
  disabled?: boolean;
  /** Optional per-staff commission override (percent of sales they handled). */
  commission_rate?: number;
  /** Commission already paid out to this staff member (running total). */
  commission_balance?: number;
  photo_url?: string;
  records?: StaffRecord[]; // incidents and praise; never deleted
  section?: string;
  shift_pattern?: string;
  hired_at?: string;
  emergency_contact?: string;
  staff_code?: string; // never changed or reused once given
  last_login?: number;
  created_at?: number;
  store_id?: string; // home canteen (customer signup) / ACTIVE tenant (staff)
  memberships?: StoreMembership[]; // staff only — every store this person belongs to
  /** Password set by staff at registration — the customer must replace it on first sign-in. */
  default_password?: string;
  must_change_password?: boolean;
};

/** Default first-time password for a customer created at the counter. */
export const defaultPasswordFor = (phone: string) => (phone.replace(/\D/g, "").slice(-4) || "0000");


export type SubscriptionStatus = "active" | "suspended" | "expired";
export type Subscription = {
  plan: SubscriptionPlan;
  started_at: number;
  expires_at: number;
  status: SubscriptionStatus;
  monthly_price: number;
  /** Price snapshot from the sale: catalog edits never change what this customer pays. */
  product?: string; currency?: Currency; price?: number; cycle?: Cycle; catalog?: Region;
};

export type Store = {
  margin_policy?: MarginPolicy;
  id: string;
  owner_user_id?: string; // billing owner — groups stores under one account
  name: string;

  business_type?: BusinessType;
  updated_at?: number;
  location: string;
  contact_phone: string;
  /** Receipt header details set by the owner. */
  receipt_logo?: string;
  /** Colour of the printed staff badge (#rrggbb). Unset: the main colour of the logo. */
  badge_color?: string;
  receipt_email?: string;
  tin_number?: string;
  vrn_number?: string;
  /** Owner's module switches (store-modules): switched-off modules disappear from every screen. */
  modules?: import("./store-modules").StoreModules;
  /** VAT policy (Settings → Tax, vat.ts): on/off, prices inclusive or VAT added at the till. */
  tax?: TaxSettings;
  /** GRN default: supplier invoice prices include VAT (true) or exclude it (false, default). */
  grn_vat_inclusive?: boolean;
  /** Thermal paper width: 80mm desktop (default) or 58mm handheld/Bluetooth. */
  receipt_paper?: "80" | "58";
  /** false = the till does not open the print window after a payment (the receipt stays under "Last receipt" for Reprint). Unset = opens it, as before. */
  auto_print_receipt?: boolean;
  admin_email?: string; // billing/admin contact — must be unique across stores
  currency: string;

  low_balance_threshold: number;
  /** Extra charge added at customer checkout, in percent. 0 = charge full amount only. */
  service_rate?: number;
  /** Staff menu requests at or above this amount need owner approval. 0 = off. */
  approval_threshold?: number;
  /** Days a pay-later (debtor) balance may stay open before it is flagged overdue. */
  credit_terms_days?: number;
  customer_debt_limit?: number;
  loyalty_percentage?: number;
  allow_safe_carry_over?: boolean;
  /** Closing a shift includes a stock count. Unset: off for shops/supermarkets, on for food & hospitality (shift-stock). */
  shift_stock_count?: boolean;
  /** Cashiers may copy system quantities into the shift count (each line is audit-marked). Managers always may. */
  allow_cashier_count_autofill?: boolean;
  /** Retail: markup used to suggest selling prices from purchase cost. */
  retail_markup_percentage?: number;
  /** Food: target margin and safety floor for cooked dishes. */
  food_margin_percentage?: number;
  food_margin_floor_percentage?: number;
  /** Store Lipa numbers shown to customers on top-up and to cashiers on POS. */
  lipa_numbers?: import("./lipa-numbers").LipaNumber[];
  /** Default staff commission, in percent of the sales value they handled. */
  commission_rate?: number;
  /** Credit each order to the waiter serving that table/section. */
  enable_waiter_tables?: boolean;
  /** Allow waiters to accept payments at the table. Off = waiters save bills; the cashier collects payment. */
  allow_waiter_payments?: boolean;
  /** none = save bills only; wallet = QR wallet payments only, no cash and no debt; all = every payment. */
  waiter_payment_mode?: "none" | "wallet" | "all";
  /** Flat fee added when a customer chooses delivery. 0 = free delivery. */
  delivery_fee?: number;
  /** Online orders & delivery (delivery.ts): store pin, free radius, per-km fee, max km, pay-on-delivery limit, minimum basket. */
  store_lat?: number;
  store_lng?: number;
  delivery_free_km?: number;
  delivery_per_km?: number;
  delivery_max_km?: number;
  pod_limit?: number;
  delivery_min_order?: number;
  /** Rider cash desk: most cash one rider may hold (0 = no limit) and hours he may keep it (default 12). */
  rider_cash_limit?: number;
  rider_cash_hours?: number;
  /** Minutes an online order may stay on the road before the counter is warned (default 60). */
  road_alert_min?: number;
  road_alert_mode?: "fixed" | "distance";
  road_alert_base_min?: number;
  road_alert_per_km?: number;
  /** Riders' phones share their position while an order is on the road; counter and customers see it (default off). */
  live_tracking?: boolean;
  /** Optional paid map provider: https address with {z}, {x} and {y}. Empty = free OpenStreetMap tiles. */
  map_tile_url?: string;
  enable_mobile_tender: boolean;
  created_at: number;
  subscription: Subscription;
};

/** A store group ("organisation") = every canteen sharing one billing owner. */
export const orgIdOf = (s: Store) => s.owner_user_id ?? s.id;
/** Display name for a store group — the oldest canteen in it. */
export function orgNameOf(stores: Store[], orgId: string): string {
  const list = stores.filter((s) => orgIdOf(s) === orgId).sort((a, b) => a.created_at - b.created_at);
  return list[0]?.name ?? "Store group";
}

/** Normalizers used for duplicate-account detection. */
export const normPhone = (v: string) => (v ?? "").replace(/[^\d]/g, "").replace(/^0+/, "");
export const normEmail = (v?: string) => (v ?? "").trim().toLowerCase();

/** Returns a human error when a store with the same phone or admin email already exists. */
export function duplicateStoreReason(
  stores: Store[],
  input: { name?: string; contact_phone?: string; admin_email?: string },
  ignoreStoreId?: string,
): string | null {
  const phone = normPhone(input.contact_phone ?? "");
  const email = normEmail(input.admin_email);
  const others = stores.filter((s) => s.id !== ignoreStoreId);
  if (phone && others.some((s) => normPhone(s.contact_phone) === phone)) {
    return `A store account already exists with the phone ${input.contact_phone}. Sign in to that account instead, or use a different contact phone.`;
  }
  if (email && others.some((s) => normEmail(s.admin_email) === email)) {
    return `A store account already exists with the admin email ${email}. Sign in to that account instead, or use a different admin email.`;
  }
  return null;
}

export type TicketStatus = "open" | "in_progress" | "resolved" | "closed";
export type TicketPriority = "low" | "normal" | "high" | "urgent";
export type TicketReply = { id: string; from: "store" | "admin"; author_name: string; body: string; created_at: number };
export type Ticket = {
  id: string;
  store_id: string;
  subject: string;
  message: string;
  category: "billing" | "technical" | "feature" | "other";
  priority: TicketPriority;
  status: TicketStatus;
  created_by_id: string;
  created_by_name: string;
  created_at: number;
  updated_at: number;
  replies: TicketReply[];
};

export type SuperAdmin = { username: string; full_name: string };
export type AdminAuditLog = { id: string; action: string; detail: string; created_at: number };

/** Mobile-money account subscriptions are paid into. */
export const BILLING_LIPA = { number: "30030336", provider: "TTCL", account_name: "Computerized Africa" };

export type SubscriptionPaymentStatus = "pending" | "approved" | "rejected";
export type SubscriptionPayment = {
  id: string;
  store_id: string;
  store_name: string;
  plan: SubscriptionPlan;
  amount: number;
  receipt_no: string;
  payer_name: string;
  submitted_by_id: string;
  submitted_by_name: string;
  status: SubscriptionPaymentStatus;
  created_at: number;
  reviewed_at?: number;
  note?: string;
};


export type TopUpRequestStatus = "pending" | "approved" | "rejected";
export type TopUpRequest = {
  id: string;
  store_id: string;
  customer_id: string;
  customer_name: string;
  customer_phone: string;
  amount: number;
  reference: string;
  note?: string;
  status: TopUpRequestStatus;
  created_at: number;
  resolved_at?: number;
  resolved_by?: string;
  resolved_by_name?: string;
  reject_reason?: string;
  /** Customer asked a cashier to verify this receipt manually. */
  assist_requested_at?: number;
};

/** ---- Pay later (debtor) --------------------------------------------------
 * A customer whose wallet cannot cover an order can ask to pay later. Once a
 * supervisor/owner approves, the wallet is allowed to go NEGATIVE up to the
 * approved amount — that negative balance is the debt, shown in red, and it is
 * flagged overdue after the store's credit terms elapse.
 */
export type PayLaterStatus = "pending" | "approved" | "rejected" | "settled";
export type PayLaterRequest = {
  id: string;
  store_id: string;
  customer_id: string;
  customer_name: string;
  customer_phone: string;
  amount: number;
  reason?: string;
  status: PayLaterStatus;
  created_at: number;
  due_at?: number;
  resolved_at?: number;
  resolved_by?: string;
  reject_reason?: string;
  settled_at?: number;
};

/** Immutable audit line for every menu-request event. */
export type MenuRequestAudit = {
  id: string;
  store_id: string;
  request_id: string;
  order_id?: string;
  actor_id: string;
  actor_name: string;
  action:
    | "created" | "quoted" | "confirmed" | "approval_required" | "approved" | "rejected"
    | "stock_reserved" | "stock_returned" | "posted_to_board" | "payment" | "closed_out" | "cancelled" | "fulfilled";
  detail: string;
  created_at: number;
};

/** One money hand-over against an order (supports partial settlement). */
export type OrderPayment = {
  id: string;
  amount: number;
  tender: "cash" | "mobile";
  reference?: string;
  receipt_no: string;
  created_at: number;
  by_name: string;
  by_id?: string;
  /** Rider holding this cash until it is handed over (riderHandovers). */
  held_by?: string;
};

// Funnel: pending → accepted (staff quotes a price) → confirmed (customer accepts
// the quote, wallet is debited) → in_kitchen (owner assigned raw materials, order
// pushed to the live board) → fulfilled. rejected/cancelled are terminal.
export type CustomDishRequestStatus =
  | "pending" | "accepted" | "rejected" | "confirmed" | "awaiting_approval"
  | "in_kitchen" | "fulfilled" | "cancelled";
export type CustomDishRequest = {
  id: string;
  store_id: string;
  customer_id: string;
  customer_name: string;
  customer_phone: string;
  dish_name: string;
  description: string;
  ingredients: string[];
  suggested_price?: number;
  status: CustomDishRequestStatus;
  staff_price?: number;
  staff_note?: string;
  reject_reason?: string;
  created_at: number;
  resolved_at?: number;
  resolved_by?: string;
  // Customer confirmation / prepayment
  paid_amount?: number;
  confirmed_at?: number;
  // Costing performed by the owner when assigning stock
  cost_ingredients?: BatchIngredient[];
  labor_cost?: number;
  raw_cost?: number;
  total_cost?: number;
  assigned_at?: number;
  assigned_by?: string;
  order_id?: string;
  // Who raised it, and how it will be paid.
  created_by?: "customer" | "staff";
  payment_mode?: "wallet" | "on_delivery";
  settled_at?: number;
  settled_tender?: "cash" | "mobile";
  settled_reference?: string;
  // Approval workflow (staff-raised requests above the store threshold)
  requires_approval?: boolean;
  approved_by?: string;
  approved_at?: number;
  // Inventory reservation — raw materials held for production, returned on cancel.
  stock_reserved?: boolean;
  cancelled_reason?: string;
};


export type Product = {
  id: string;
  store_id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  emoji: string;
  gradient: string;
  image?: string; // data URL or asset URL for a dish photo
  updated_at?: number;
  label_price?: number; // price on the printed shelf label
  label_printed_at?: number; // when that label was last printed
  margin_exception?: MarginException;
  price_log?: { old: number; price: number; by: string; at: number }[];
  archived_at?: number; // hidden from POS/menu; kept so past sales still resolve
  unit?: TradeUnit;
  pack_unit?: TradeUnit; // wholesale pack bought from suppliers, e.g. crate
  pack_size?: number; // stocking pieces inside one pack, e.g. 25 bottles
  department?: string; // food | drinks | resale or an owner-created POS section name
  direct_sale?: boolean; // finished good sold as bought (no kitchen batch); listed under Finished Goods
  sku?: string;
  barcode?: string;
  cost_price?: number;
  opening_stock?: number;
  low_stock_threshold?: number;
  /** TRA tax code (vat.ts): A standard 18% (default), B–E no VAT. */
  tax_code?: import("./vat").TaxCode;
};


export type OrderStatus = "new" | "in-progress" | "ready" | "completed";
export type DeliveryType = "pickup" | "delivery";

export type OrderItem = {
  product_id: string; name: string; price: number; qty: number; tax_code?: TaxCode; damaged?: boolean;
  /** Credit-note lines only: the goods are held for the GRN manager and are not back in stock yet (return-cases). */
  held?: boolean;
  /** Credit-note lines only: cost per unit when the goods came back, so the loss can be valued. */
  unit_cost?: number;
  /** Credit-note lines only: why the customer brought it back. */
  return_reason?: string;
};
export type Order = {
  cost_amount?: number;
  id: string;
  store_id: string;
  customer_id: string;
  customer_name: string;
  items: OrderItem[];
  total_amount: number;
  status: OrderStatus;
  delivery_type: DeliveryType;
  payment_status: "paid" | "unpaid";
  created_at: number;
  receipt_no?: string;
  cash_paid?: number;
  amount_received?: number;
  change_returned?: number;
  change_saved?: number;
  change_debt_settled?: number;
  wallet_charge?: number;
  debt_added?: number;
  wallet_balance_after?: number;
  cash_delta?: number;
  bank_delta?: number;
  wallet_paid?: number;
  loyalty_earned?: number;
  tender?: "cash" | "mobile";
  reference?: string;
  reversed?: boolean;
  reversal_of?: string;
  is_reversal?: boolean;
  /** Partial settlement of pay-on-delivery orders. */
  amount_paid?: number;
  payments?: OrderPayment[];
  closed_out?: boolean;
  closeout_reason?: string;
  cashier_id?: string;
  cashier_name?: string;
  shift_id?: string;
  /** Made from a sale that was rung without a connection (the queued sale's id). Sending the same queued sale again can never record it twice. */
  queue_id?: string;
  /** The goods were already sold when this was recorded, but the stock figures could not cover them. The stock page shows the gap. */
  stock_short?: boolean;
  /** Waiter attribution (table service). */
  waiter_id?: string;
  waiter_name?: string;
  table_no?: string;
  /** Room-service bill charged to this guest stay; paid through the room bill. */
  room_stay_id?: string;
  kitchen_note?: string;
  updated_at?: number;
  refund_request?: { reason: string; by_id: string; by_name: string; at: number; status: "pending" | "approved" | "rejected"; reviewed_by?: string; reviewed_at?: number; decision_note?: string };
  /** On a customer-return credit note: the supervisor or owner whose PIN approved a cashier's return, and the waiting request it came from. */
  return_approved_by?: string;
  return_approved_by_id?: string;
  return_request_id?: string;
  /** Where the customer wants the food delivered (delivery orders only). */
  delivery_address?: string;
  delivery_note?: string;
  delivery_fee?: number;
  /** VAT charged on this sale (vat.ts), fixed at sale time. exclusive: total_amount = items + vat_amount. */
  vat_mode?: "inclusive" | "exclusive";
  vat_amount?: number;
  staff_debtor_id?: string;
  pay_channel?: string;
  /** Online order written by the server (online-order.ts). */
  channel?: "online";
  payment_method?: OnlinePayment;
  customer_phone?: string;
  delivery_km?: number;
  delivery_lat?: number;
  delivery_lng?: number;
  lipa_checkout_id?: string;
  lipa_paid_at?: number;
  accepted_at?: number;
  accepted_by?: string;
  packed_at?: number;
  rider_id?: string;
  rider_name?: string;
  assigned_at?: number;
  out_at?: number;
  delivered_at?: number;
  cancel_reason?: string;
  /** Times the rider could not hand this order over (delivery.ts failAttempt). */
  delivery_attempts?: DeliveryAttempt[];
};

/** A saved, unpaid bill (open tab) a waiter keeps adding to until the cashier takes payment. */
export type OpenBill = {
  id: string;
  store_id: string;
  label: string;
  table_no?: string;
  waiter_id?: string;
  waiter_name?: string;
  items: OrderItem[];
  kitchen_note?: string;
  status: "open" | "paid" | "cancelled";
  order_id?: string;
  created_at: number;
  updated_at: number;
  created_by_id: string;
  created_by_name: string;
};

/** A table (inside a section) served by one waiter. */
export type TableAssignment = {
  id: string;
  store_id: string;
  section: string;
  table_no: string;
  waiter_id: string;
  waiter_name: string;
};

/** One nightly commission payout, booked as a Labor expense. */
export type CommissionPayout = {
  id: string;
  store_id: string;
  run_key: string; // yyyy-mm-dd of the trading day paid out
  staff_id: string;
  staff_name: string;
  period_start: number;
  period_end: number;
  sales: number;
  rate: number;
  amount: number;
  expense_id: string;
  created_at: number;
  auto: boolean;
};

export type Transaction = {
  id: string;
  store_id: string;
  customer_id: string;
  order_id?: string;
  type: "topup" | "deduction";
  amount: number;
  description: string;
  created_at: number;
  reference?: string;
  wallet_payout?: boolean;
  balance_before?: number;
  tender?: "cash" | "mobile";
  by_name?: string;
  shift_id?: string;
};

export type RawMaterial = {
  id: string;
  store_id: string;
  name: string;
  category: string;
  unit: "kg" | "liters" | "pcs";
  stock: number;
  stock_anchor?: number;
  updated_at?: number;
  avg_cost: number;
  low_threshold: number;
  /** Wholesale pack the supplier delivers in, e.g. crate of 25 bottles. */
  pack_unit?: TradeUnit;
  pack_size?: number;
  converted_product_id?: string; // moved to Finished Goods; kept so old batches still resolve
};

export type BatchIngredient = { raw_id: string; qty: number };
export type CookingBatch = {
  id: string;
  store_id: string;
  product_id: string;
  ingredients: BatchIngredient[];
  labor_cost: number;
  plates: number;
  raw_cost: number;
  unit_cost: number;
  plates_remaining: number;
  created_at: number;
};

/** A bulk-cooked shared item (for example one 10 kg pot of beans). */
export type CookedCommodityBatch = {
  id: string;
  store_id: string;
  raw_material_id?: string;
  name: string;
  unit: "kg" | "liters" | "pcs";
  initial_quantity: number;
  remaining_quantity: number;
  created_at: number;
  active: boolean;
  updated_at?: number;
  carried_from?: string;
  recipe_id?: string;
  recipe_name?: string;
  base_quantity?: number;
  ingredients_snapshot?: FrozenIngredient[];
  raw_cost?: number | null;
  unit_cost?: number | null;
  estimated_extra?: number;
  estimated_unit_cost?: number | null;
  produced_by?: string;
};

export type StandardPortion = "full" | "half" | "side" | "custom";
/** Quantity drawn from a shared cooked batch for one sold menu item. */
export type MenuPortionMapping = {
  id: string;
  store_id: string;
  product_id: string;
  commodity_name: string;
  portion: StandardPortion;
  quantity: number;
  unit: "kg" | "liters" | "pcs";
};

/** Immutable sale draw-down record; merging devices cannot overwrite each other's usage. */
export type CookedCommodityUsage = {
  id: string;
  store_id: string;
  batch_id: string;
  order_id: string;
  product_id: string;
  quantity: number;
  created_at: number;
  /** "waste" rows record spoiled/discarded stock; absent = sold. */
  kind?: "sale" | "waste" | "carry_over" | "carry_over_release";
  closes_batch?: boolean;
  source_usage_id?: string;
  carried_quantity?: number;
  by_id?: string;
  by_role?: string;
  shift_id?: string;
  reason?: string;
  by_name?: string;
};

export type WastageLog = {
  id: string;
  store_id: string;
  batch_id: string;
  product_name: string;
  plates: number;
  reason: string;
  created_at: number;
};

export type PaymentMethod = "cash" | "bank";
export type Purchase = {
  product_id?: string;
  shift_id?: string;
  id: string;
  store_id: string;
  date: number;
  supplier: string;
  raw_id: string;
  raw_name: string;
  qty: number;
  total_cost: number;
  payment_method: PaymentMethod;
  /** The exact account the money came out of (cash, bank or a mobile money network). `payment_method` keeps the older cash/bank answer. */
  account?: AccountId;
  /** Supplier bill: stock received now, paid later (accounts payable). */
  on_credit?: boolean;
  vendor_id?: string;
  due_date?: number;
  /** Shared by every line of one multi-item supplier voucher. */
  voucher_id?: string;
  invoice_no?: string;
  /** GRN rows: the receipt they belong to, and where the money came from (drawer/safe/bank/credit). */
  goods_receipt_id?: string;
  paid_from?: import("./grn").PaidFrom;
  /** Input VAT (account 1300), not stock. */
  vat_line?: boolean;
  /** Negative rows of a return to supplier / reversal, and the bill row they reduce. */
  return_id?: string;
  waste_reason?: string;
  waste_by?: string;
  counted?: number; // set on stock take adjustments
  loss_value?: number;
  /** Wastage recorded together: one sheet with a number, and the selling value fixed when it was recorded. */
  waste_group?: string;
  waste_no?: number;
  waste_retail?: number;
  credit_for?: string;
};

export type ExpenseCategory = "Labor" | "Utilities" | "Transport" | "Maintenance" | "Other";
export type Expense = {
  shift_id?: string;
  id: string;
  store_id: string;
  date: number;
  category: ExpenseCategory;
  amount: number;
  description: string;
  payment_method: PaymentMethod;
  /** The exact account the money came out of; `payment_method` keeps the older cash/bank answer. */
  account?: AccountId;
  salary_staff_id?: string;
  salary_month?: string;
  salary_gross?: number;
  salary_deduction?: number;
  /** Recorded from the shift screen: who typed it, and the supervisor/owner who approved it (cashiers cannot spend alone). */
  recorded_by?: string;
  approved_by?: string;
};

export type CartItem = { product: Product; qty: number };

export type Shift = {
  id: string;
  store_id: string;
  cashier_id: string;
  cashier_name: string;
  opened_at: number;
  closed_at?: number;
  opening_float: number;
  /** Where the shift was started ("Phone", "Tablet", "Computer"), so a cashier on a second device knows which one holds it. */
  opened_on?: string;
  updated_at?: number;
  expected_cash?: number;
  expected_mobile?: number;
  retained_float?: number;
  cash_drop?: number;
  witness_id?: string;
  witness_name?: string;
  counted_cash?: number;
  counted_mobile?: number;
  cash_variance?: number;
  mobile_variance?: number;
  /** Closed by the simple close (no counting, no receiver). The server froze the figures; only a manager's count is added later. */
  verified_close?: boolean;
  /** The manager's count of the drawer cash, made after the cashier closed. counted_cash and cash_variance then hold it. */
  counted_at?: number;
  counted_by_id?: string;
  counted_by_name?: string;
  count_note?: string;
  /** Earlier counts, kept when the owner counts again. */
  count_history?: { counted_cash: number; by_name: string; at: number }[];
  notes?: string;
  stock_counts?: ShiftStockLine[];
  stock_counted_at?: number;
  voids?: { product_id: string; name: string; price: number; qty: number; at: number }[];
};
export type ShiftStockLine = { product_id: string; name: string; expected: number; counted: number; is_autofilled?: boolean; autofilled_by?: string; autofilled_at?: number; disposition?: LossDisposition; basis?: LossBasis; reason?: string; loss_amount?: number; charges?: LossCharge[]; approved_by?: string };

/** Recording a sale that was rung earlier without a connection: it keeps its time, cashier and queue id, and is not refused for stock or permission. */
export type ReplayOptions = { queue_id: string; at: number; cashier_id?: string; cashier_name?: string };
export type PendingSaleKind = "wallet" | "cash";
export type PendingSale = {
  id: string;
  store_id: string;
  queued_at: number;
  /** The shift this sale was rung on. It is only sent onto that same shift, never onto another one or none. */
  shift_id?: string;
  /** Which mobile money network the customer paid through (cash sales taken as mobile money), so the money lands in that account when the sale is sent. */
  channel?: string;
  kitchen_note?: string;
  prepare?: boolean;
  table_no?: string;
  kind: PendingSaleKind;
  customer_id?: string;
  customer_name?: string;
  items: OrderItem[];
  cash_portion?: number;
  cash_received?: number;
  tender: "cash" | "mobile";
  reference?: string;
  /** Who rang it. A sale sent later is still theirs, whoever presses Send. */
  cashier_id?: string;
  cashier_name?: string;
  /** Queue rows are never removed (the server would hand them back as waiting): they are marked sent or set aside. */
  v?: number;
  updated_at?: number;
  sent_at?: number;
  order_id?: string;
  aside?: { at: number; by_id?: string; by_name?: string; reason: string; shift_id?: string };
  /** Why the last try to send it did not work, and when. */
  error?: string;
  tried_at?: number;
  /** The last try found a recorded order that looks like it; a person said it is a different sale. */
  force_send?: boolean;
  match_order_id?: string;
};

export type SmsChannel = "sms" | "whatsapp";
export type SmsLog = {
  id: string;
  store_id: string;
  channel: SmsChannel;
  to_phone: string;
  to_name: string;
  message: string;
  kind: "receipt" | "nudge";
  created_at: number;
};

export type AppNotification = {
  id: string;
  store_id: string;
  user_id: string;
  title: string;
  body: string;
  kind: "low_balance" | "topup" | "order" | "info";
  created_at: number;
  read: boolean;
};

type SaleResult = { ok: true; order: Order } | { ok: false; reason: string };
export type ItemImportInput = { file_name: string; updates: { id: string; changes: { field: Field; after: string | number }[] }[]; /** Items not in the file that the owner chose to set to zero stock. */ zero: string[] } & (
  | { kind: "product"; news: Omit<Product, "id" | "store_id" | "updated_at">[] }
  | { kind: "raw"; news: Omit<RawMaterial, "id" | "store_id">[] }
);
export type ItemImportDone = { id: string; added: number; updated: number; stock_up: number; stock_down: number; zeroed: number; skipped: number; sheet_no?: number; can_undo: boolean };
export type ItemImportUndone = { restored: number; skipped: number; archived: number; kept: number };
type Ok<T = undefined> = T extends undefined ? { ok: true } : { ok: true; value: T };
type Fail = { ok: false; reason: string };

export type AddStaffInput = {
  full_name: string; phone: string; password: string; role: StaffRole; staff_pin?: string;
  photo_url?: string; section?: string; shift_pattern?: string; hired_at?: string; emergency_contact?: string;
};

type Ctx = {
  currentUser: Profile | null;
  sessionReady: boolean;
  profiles: Profile[]; // filtered to current store
  allProfiles: Profile[]; // unfiltered (for admin / login lookup)
  // Unfiltered, cross-tenant data for the super-admin console only
  adminData: {
    orders: Order[];
    transactions: Transaction[];
    tickets: Ticket[];
    topUpRequests: TopUpRequest[];
    purchases: Purchase[];
    expenses: Expense[];
    wastage: WastageLog[];
    shifts: Shift[];
    customDishRequests: CustomDishRequest[];
    notifications: AppNotification[];
    treasuries: Record<string, { cash: number; bank: number }>;
  };
  products: Product[]; // filtered, active only
  archivedProducts: Product[];
  orders: Order[]; // filtered
  transactions: Transaction[]; // filtered
  cart: CartItem[];
  rawMaterials: RawMaterial[];
  cookedPotRecipes: CookedPotRecipe[];
  rawStockMovements: RawStockMovement[];
  saveCookedPotRecipe: (input: Omit<CookedPotRecipe, "id" | "store_id" | "updated_at"> & { id?: string }) => Ok<CookedPotRecipe> | Fail;
  cookPotRecipe: (recipe_id: string, quantity: number, operation_id: string) => Ok<CookedCommodityBatch> | Fail;
  batches: CookingBatch[];
  cookedCommodityBatches: CookedCommodityBatch[];
  menuPortionMappings: MenuPortionMapping[];
  cookedCommodityUsages: CookedCommodityUsage[];
  wastage: WastageLog[];
  purchases: Purchase[];
  expenses: Expense[];
  cash: number;
  /** Bank and every mobile money account together (what the books call "bank"); `accounts` has each one. */
  bank: number;
  /** Every account with its balance: cash, bank, and one per mobile money network. */
  accounts: { id: AccountId; label: string; balance: number }[];
  /** Balances set by hand, newest first, for the current store. */
  balanceAdjustments: BalanceAdjustment[];
  /** Files that updated items, newest first, for the current store. Only the owner sees them. */
  itemImports: ItemImport[];
  /** Saves a reviewed file: new items, changed fields and counted stock, as one history entry. Owner only. */
  applyItemImport: (input: ItemImportInput) => Ok<ItemImportDone> | Fail;
  /** Takes an import back. Stock goes back by what the import changed (sales since are kept); a field is restored only if nobody has changed it since. Owner only. */
  undoItemImport: (id: string) => Ok<ItemImportUndone> | Fail;
  /** Stock-adjustment losses the owner cleared, newest first, for the current store. Only the owner sees them. */
  lossClears: LossClear[];
  /** Owner only, with the owner's PIN: stops the money value of stock-count rows (or all stock shortage and wastage rows) up to a date from counting as loss or gain. The stock itself is untouched. */
  clearLosses: (opts: { scope: ClearScope; to: number; note?: string }, pin: string) => Ok<{ id: string; count: number; net: number }> | Fail;
  /** Owner only: the cleared rows count again. */
  undoLossClear: (id: string) => Ok | Fail;
  /** A supervisor or the owner sets the real balance of one account. It is logged with the reason; the owner is told when a supervisor does it. */
  setAccountBalance: (account: AccountId, amount: number, reason: string) => Ok | Fail;
  /** Moves money between two accounts (cash, bank, M-Pesa and so on). */
  transferBetween: (from: AccountId, to: AccountId, amount: number) => Ok | Fail;
  shifts: Shift[];
  activeShift: Shift | null;
  /** Sales rung offline that are still waiting to be sent (sent and set-aside ones are not in this list). */
  pendingSales: PendingSale[];
  /** Waiting sales a person gave up on. They stay on record and show in the shift report. */
  setAsideSales: PendingSale[];
  smsLogs: SmsLog[];
  notifications: AppNotification[];
  unreadNotifications: (userId: string) => AppNotification[];
  markNotificationsRead: (userId: string) => void;
  dismissNotification: (id: string) => void;
  isOnline: boolean;
  sync: SyncState & { hydrated: boolean; pushNow: () => Promise<void>; pullNow: () => Promise<void>; resolveConflict: (choice: "local" | "remote") => Promise<void> };
  LOW_BALANCE_THRESHOLD: number;
  store: Store | null; // current tenant's store
  stores: Store[]; // all stores (for admin & customer picker)
  currentStoreId: string | null;
  selectedCanteenId: string | null; // customer's currently-shopping canteen
  setSelectedCanteen: (storeId: string) => void;
  availableCanteens: Store[]; // active canteens a customer can shop from
  /** Active canteens grouped by store group — one wallet per group. */
  canteenGroups: { orgId: string; name: string; canteens: Store[] }[];
  activeOrgId: string | null; // store group backing the customer's active wallet
  hasOwner: boolean;
  myStores: Store[]; // every store the signed-in staff member belongs to
  myRoleAt: (storeId: string) => StaffRole | null;
  /**
   * One store's records for the finance screens (null when unknown). The signed-in staff member's current store is always
   * available; any other store only when they are its supervisor or owner. Arrays keep the same identity until their
   * source changes, so memoised finance maths does not rerun on unrelated updates.
   */
  branchData: (storeId: string | null) => BranchData | null;
  switchStore: (storeId: string) => Ok | Fail;
  createStore: (input: {
    store: Omit<Store, "id" | "created_at" | "subscription" | "owner_user_id">;
    plan?: SubscriptionPlan;
    opening_cash?: number;
    opening_bank?: number;
  }) => Ok | Fail;


  /** `onStage` lets the sign-in screen say what it is waiting for (checking the account, or downloading this business's data). */
  login: (phone: string, password: string, onStage?: (stage: "checking" | "downloading") => void) => Promise<Profile | null>;
  signup: (name: string, phone: string, password: string, store_id: string) => Profile | null;
  logout: () => void;
  hasStaffRole: (min: StaffRole) => boolean;
  can: (perm: Permission) => boolean;
  completeSetup: (input: { store: Omit<Store, "id" | "created_at" | "subscription">; owner: Omit<AddStaffInput, "role">; opening_cash?: number; opening_bank?: number; canonicalIds?: { storeId: string; ownerId: string }; starter?: { raw: Omit<RawMaterial, "id" | "store_id">[]; products: Omit<Product, "id" | "store_id">[] } }) => Ok | Fail;
  updateStore: (patch: Partial<Omit<Store, "id" | "created_at">>) => void;
  addStaff: (input: AddStaffInput) => Ok | Fail;
  updateStaff: (id: string, patch: Partial<Pick<Profile, "full_name" | "phone" | "staff_role" | "photo_url" | "staff_code" | "section" | "shift_pattern" | "hired_at" | "emergency_contact">>) => Ok | Fail;
  disableStaff: (id: string, disabled: boolean) => Ok | Fail;
  addStaffRecord: (staffId: string, input: Pick<StaffRecord, "kind" | "type" | "text" | "happened">) => Ok | Fail;
  updateStaffRecord: (staffId: string, recordId: string, patch: Pick<StaffRecord, "reply" | "outcome" | "withdrawn">) => Ok | Fail;
  resetStaffCredential: (id: string, kind: "password" | "pin", value: string) => Ok | Fail;
  addToCart: (p: Product) => void;
  setQty: (id: string, qty: number) => void;
  clearCart: () => void;
  placeOrder: (deliveryType: DeliveryType, options?: { address?: string; note?: string }) => Promise<{ ok: true; order: Order } | { ok: false; reason: string }>;
  advanceOrder: (id: string) => Ok | Fail;
  topUp: (customerId: string, amount: number, description?: string, tender?: "cash" | "mobile", reference?: string) => void;
  staffTopUp: (input: { customerId: string; amount: number; tender: "cash" | "mobile"; reference?: string; pin: string; requestId?: string }) => Ok | Fail;
  topUpRequests: TopUpRequest[];
  submitTopUpRequest: (input: { amount: number; reference: string; note?: string }) => TopUpRequest | null;
  creditMobileTopUp: (input: { order_id: string; amount: number; network: string }) => Promise<boolean>;
  rejectTopUpRequest: (id: string, reason: string) => void;
  requestTopUpAssist: (id: string) => boolean;
  /** Gateway phone verified this request's SMS on the server: approve and credit once. */
  settleGatewayTopUp: (id: string, outcome: "paid" | "failed", verifiedAmount?: number | null) => boolean;
  setStaffPin: (currentPin: string | null, newPin: string) => Ok | Fail;
  /** Customer-set wallet PIN (guards wallet records + QR display + POS wallet charge). */
  setWalletPin: (currentPin: string | null, newPin: string) => Ok | Fail;
  verifyWalletPin: (customerId: string, pin: string) => boolean;
  scanWalletCustomer: (qr: string) => Profile | null;
  requestRefund: (orderId: string, reason: string) => Ok | Fail;
  reviewRefund: (orderId: string, action: "approve" | "reject", note?: string) => Ok | Fail;
  setKitchenNote: (orderId: string, note: string) => Ok | Fail;
  serviceRate: number;
  /** Flat delivery fee for the active canteen (set by staff in Settings). */
  deliveryFee: number;
  posSale: (input: { customerId: string; items: OrderItem[]; cashPortion?: number; tender?: "cash" | "mobile"; reference?: string; table_no?: string; kitchen_note?: string; prepare?: boolean; waiter_id?: string; allowDebt?: boolean }) => SaleResult;
  posCashSale: (input: { channel?: string; items: OrderItem[]; cashReceived: number; customerName?: string; tender?: "cash" | "mobile"; reference?: string; table_no?: string; kitchen_note?: string; prepare?: boolean; waiter_id?: string; changeCustomer?: { phone: string; name?: string } }) => SaleResult;
  returnWalletCredit: (customerId: string, amount: number, pin: string) => Ok | Fail;
  reverseSale: (orderId: string, reason: string) => SaleResult;
  recordVoid: (item: { product_id: string; name: string; price: number; qty: number }) => void;
  /** `held`: send the goods to the GRN manager for inspection instead of back on the shelf. */
  /** A cashier must also give the PIN of a supervisor or the owner (or use requestReturn); a supervisor or the owner needs none. */
  returnItems: (orderId: string, lines: ReturnLine[], reason: string, held: boolean, approverPin?: string) => SaleResult;
  /** Returns of this store that a cashier sent for approval, newest first. */
  returnRequests: ReturnRequest[];
  /** A cashier sends a return for approval. Nothing moves until a supervisor or the owner approves it with their PIN. */
  requestReturn: (orderId: string, lines: ReturnLine[]) => Ok<{ request: ReturnRequest }> | Fail;
  /** A supervisor or the owner approves a waiting return: logged in as one, no PIN; otherwise their PIN is typed. Writes the credit note. */
  approveReturn: (requestId: string, pin?: string) => SaleResult;
  rejectReturn: (requestId: string, note: string, pin?: string) => Ok | Fail;
  /** The cashier who sent it (or an approver) takes a waiting return back. */
  cancelReturn: (requestId: string) => Ok | Fail;
  /** Append-only inspection decisions and supplier answers for returned goods (return-cases). */
  returnRecords: ReturnRecord[];
  /** Every returned line that was held for inspection, oldest first. */
  returnCases: ReturnCase[];
  decideReturn: (caseId: string, input: DecisionInput) => Ok | Fail;
  settleReturn: (caseId: string, input: SettlementInput) => Ok | Fail;
  findCustomer: (query: string) => Profile | null;
  addCustomer: (input: { full_name: string; phone: string; initial_balance?: number; default_password?: string }) => Profile | null;
  addRawMaterial: (r: Omit<RawMaterial, "id" | "store_id">) => void;
  updateRawMaterial: (id: string, patch: Partial<Omit<RawMaterial, "id" | "store_id">>) => boolean;
  updateRawStock: (id: string, delta: number) => void;
  addProduct: (p: Omit<Product, "id" | "store_id">) => Product | null;
  addProducts: (list: Omit<Product, "id" | "store_id">[]) => number;
  addRawMaterials: (list: Omit<RawMaterial, "id" | "store_id">[]) => number;
  addFinishedGood: (p: Omit<Product, "id" | "store_id">, opening: { qty: number; unit_cost: number }) => Product | null;
  convertRawToFinished: (raw_id: string, input: { price: number; department: "drinks" | "resale" | "food" }) => Product | null;
  updateProduct: (id: string, patch: Partial<Omit<Product, "id" | "store_id">>) => void;
  setProductArchived: (id: string, archived: boolean) => void;

  createBatch: (input: { product_id: string; ingredients: BatchIngredient[]; labor_cost: number; plates: number }) => CookingBatch | null;
  logWastage: (batch_id: string, plates: number, reason: string) => void;
  updateBatch: (batch_id: string, patch: { plates?: number; plates_remaining?: number; labor_cost?: number; ingredients?: BatchIngredient[] }) => Ok | Fail;
  deleteBatch: (batch_id: string) => Ok | Fail;
  createCookedCommodityBatch: (input: { raw_material_id?: string; raw_quantity?: number; name: string; unit: CookedCommodityBatch["unit"]; quantity: number }) => Ok<CookedCommodityBatch> | Fail;
  setProductPortionMappings: (product_id: string, mappings: Array<Omit<MenuPortionMapping, "id" | "store_id" | "product_id">>) => Ok | Fail;
  closeCookedCommodityBatch: (batch_id: string) => Ok | Fail;
  closeAndDisposeCookedBatch: (batch_id: string, quantity: number, mode: DisposalMode, reason: string) => Ok | Fail;
  releaseCookedCarryOver: (usage_id: string, disposition: "sell" | "waste", safetyConfirmed?: boolean) => Ok | Fail;
  logCookedCommodityWaste: (batch_id: string, quantity: number, reason: string) => Ok | Fail;
  goodsReceipts: GoodsReceipt[];
  saveGoodsReceiptDraft: (grn: GoodsReceipt) => { ok: boolean; reason?: string };
  /** A supervisor/owner of this store confirming with their own PIN (GRN differences). */
  checkApproverPin: (approver_id: string, pin: string) => { ok: boolean; reason?: string };
  /** Save and post in one step (stock, money, bill, prices). */
  postGoodsReceipt: (grn: GoodsReceipt) => { ok: boolean; reason?: string; pendingPrices?: number };
  returnGoodsToSupplier: (grnId: string, wanted: { item_id: string; pieces: number }[] | "all", reason: string, approver_id: string, pin: string) => { ok: boolean; reason?: string; value?: number };
  /** Set the TRA tax code of every active product in a category (VAT report). */
  setCategoryTaxCode: (category: string, code: import("./vat").TaxCode) => number;
  /** Online orders & delivery. */
  placeOnlineOrder: (input: { delivery_type: DeliveryType; point?: GeoPoint | null; address?: string; note?: string; payment: OnlinePayment; phone?: string }) => Promise<{ ok: true; order: Order } | { ok: false; reason: string }>;
  riderHandovers: RiderHandover[];
  acceptOnlineOrder: (id: string) => Ok | Fail;
  markOrderPacked: (id: string) => Ok | Fail;
  assignRider: (id: string, riderId: string | null) => Ok | Fail;
  riderPickUp: (id: string) => Ok | Fail;
  completeDelivery: (id: string, pay?: { tender: "cash" | "mobile"; reference?: string }) => Ok | Fail;
  /** The rider (or the counter) could not hand the order over: it goes back to the counter, with the reason kept. */
  failDelivery: (id: string, reason: string, note?: string) => Ok | Fail;
  cancelOnlineOrder: (id: string, reason: string) => Ok | Fail;
  /** Counts a rider's cash into the drawer. `counted` defaults to everything he holds; less leaves a debt on him, more pays his old debt. */
  receiveRiderCash: (riderId: string, riderPin: string, opts?: { counted?: number; reason?: string }) => { ok: true; amount: number; short: number; paid_debt: number; handover_id: string } | Fail;
  /** A supervisor or the owner clears (part of) a rider's debt as a loss. */
  writeOffRiderDebt: (riderId: string, amount: number, reason: string) => Ok | Fail;
  decideGrnPrice: (grnId: string, requestId: string, approve: boolean) => { ok: boolean; reason?: string };
  quickAddProduct: (p: { name: string; price: number; image?: string; barcode?: string; department?: string; category?: string; unit?: TradeUnit; pack_unit?: TradeUnit; pack_size?: number }) => Product | null;
  recordPurchaseVoucher: (input: { supplier: string; vendor_id?: string; on_credit?: boolean; terms_days?: number; payment_method: PaymentMethod; account?: AccountId; invoice_no?: string; lines: { item_id: string; qty: number; total_cost: number; new_price?: number }[] }) => { voucher_id: string; total: number; count: number } | null;
  recordPurchase: (input: { supplier: string; raw_id: string; product_id?: string; qty: number; total_cost: number; payment_method: PaymentMethod; account?: AccountId; date?: number; vendor_id?: string; on_credit?: boolean; terms_days?: number }) => Purchase | null;
  vendors: Vendor[];
  vendorPayments: VendorPayment[];
  saveVendor: (input: { id?: string; name: string; phone?: string; terms_days: number }) => Vendor | null;
  payVendorBill: (input: { purchase_id: string; amount: number; method: AccountId; reference?: string }) => Ok | Fail;
  recordExpense: (input: { category: ExpenseCategory; amount: number; description: string; payment_method: PaymentMethod; account?: AccountId; date?: number }) => Expense | null;
  /** A payment made out of this shift (drawer cash, or mobile money/bank). It lowers the shift's expected cash or expected mobile money. */
  recordShiftPayment: (input: { category: ExpenseCategory; amount: number; description: string; payment_method: PaymentMethod; account?: AccountId; approver_id?: string; approver_pin?: string }) => Ok<Expense> | Fail;
  fundTransfers: FundTransfer[];
  transferFunds: (from: PaymentMethod, amount: number) => boolean;
  availablePlates: (product_id: string) => number | null;
  openShift: (opening_float: number) => Shift | null;
  /** This person's open shifts in the current store (normally one; more only when a second one was opened by mistake). */
  myOpenShifts: Shift[];
  /** Work on one of my open shifts on this device. */
  selectShift: (id: string) => boolean;
  saveShiftStockCount: (lines: ShiftStockLine[]) => boolean;
  resolveStockLosses: (lines: ShiftStockLine[], approver_id: string, pin: string) => Ok | Fail;
  staffDebtPayments: StaffDebtPayment[];
  /** Roster of the current store (roster.ts): shift types, planned days, excuses, clock presses and the grace policy. */
  roster: RosterRow[];
  rosterPolicy: { grace_min: number; tz: string };
  planDay: (staffId: string, date: string, pick: { typeId: string } | "off" | "clear") => Ok | Fail;
  copyRosterWeek: (fromWeek: string, weeks: number, staffIds: string[]) => { ok: true; count: number } | Fail;
  saveShiftType: (input: { id?: string; name: string; start: string; end: string; archived?: boolean }) => Ok | Fail;
  saveRosterPolicy: (patch: { grace_min: number; tz: string }) => Ok | Fail;
  excuseDay: (staffId: string, date: string, reason: string) => Ok | Fail;
  withdrawExcuse: (staffId: string, date: string) => Ok | Fail;
  clockPress: (dir: "in" | "out") => Ok | Fail;
  safeMovements: SafeMovement[];
  hotelRooms: HotelRoom[];
  hotelStays: HotelStay[];
  buffetRates: BuffetRate[];
  membershipPackages: MembershipPackage[];
  members: Member[];
  saveRoom: (input: { id?: string; room_no: string; room_type: string; building?: string; nightly_rate: number }) => Ok | Fail;
  setRoomStatus: (id: string, status: RoomStatus) => Ok | Fail;
  registerGuest: (input: { room_id: string; guest_name: string; phone: string; id_type: IdType; id_number: string; email?: string; occupation?: string; nationality?: string; guests: number; nights: number; self_registered?: boolean; check_in_at?: number; advance?: { amount: number; tender: "cash" | "mobile"; reference?: string }; given_names?: string; last_name?: string; dob?: string; sex?: "M" | "F"; id_expiry?: string; id_issue?: string; id_country?: string; residence?: string; id_details?: Record<string, string>; consent?: boolean; allow_duplicate?: boolean }) => Ok<{ reg_no: string }> | Fail;
  addFolioCharge: (stayId: string, label: string, amount: number) => Ok | Fail;
  payFolio: (stayId: string, amount: number, tender: "cash" | "mobile", reference?: string) => Ok | Fail;
  chargeToRoom: (input: { stayId: string; items: OrderItem[]; kitchen_note?: string; waiter_id?: string }) => SaleResult;
  grantLateCheckout: (stayId: string, hours: number) => Ok | Fail;
  checkOutGuest: (stayId: string, override?: boolean) => Ok | Fail;
  saveBuffetRate: (input: { id?: string; name: string; price: number; season?: string; active: boolean }) => Ok | Fail;
  saveMembershipPackage: (input: { id?: string; name: string; price: number; validity_days: number; discount_percent: number; perks?: string; active: boolean }) => Ok | Fail;
  sellMembership: (input: { full_name: string; phone: string; id_number?: string; package_id: string; tender: "cash" | "mobile"; reference?: string }) => Ok | Fail;
  recordSafeMovement: (input: { kind: "owner" | "bank"; amount: number; reference?: string; note?: string; owner_id?: string; owner_pin?: string }) => Ok | Fail;
  chargeStaff: (staffId: string, items: OrderItem[]) => SaleResult;
  wasteStock: (productId: string, qty: number, reason: string) => Ok | Fail;
  /** Several items wasted at once, saved as one numbered sheet that can be printed. */
  wasteStockBatch: (lines: { productId: string; qty: number; reason: string }[]) => Ok<{ id: string; no: number }> | Fail;
  deleteGrnDraft: (grnId: string) => void;
  receiveExchange: (grnId: string, returnId: string) => Ok | Fail;
  assignBarcodes: (productIds?: string[]) => void;
  markLabelled: (productIds: string[]) => void;
  adjustStock: (lines: { productId: string; counted: number }[], reason: string) => Ok<{ id: string; no: number }> | Fail;
  payGrn: (grnId: string, amount: number, method: AccountId, reference?: string) => Ok | Fail;
  moveToBills: (grnIds: string[]) => Ok | Fail;
  paySalary: (input: { staff_id: string; name: string; month: string; gross: number; deduction: number; method: AccountId }) => Ok | Fail;
  settleStaffDebt: (input: { staff_id: string; amount: number; method: "cash" | "salary" | "writeoff"; note?: string }) => Ok | Fail;
  /** Retail: just `notes`. The older drawer-count form (restaurants, hotels) still sends its counts and a witness. */
  closeShift: (input: { counted_cash?: number; counted_mobile?: number; retained_float?: number; cash_drop?: number; witness_id?: string; witness_pin?: string; notes?: string }) => Promise<Shift>;
  /** A manager (or the owner) records the cash really in the drawer after the cashier closed. Never the cashier of that shift. */
  recordShiftCount: (shiftId: string, countedCash: number, note?: string) => Promise<Shift>;
  enqueueSale: (payload: Omit<PendingSale, "id" | "queued_at" | "store_id">) => void;

  customDishRequests: CustomDishRequest[];
  submitCustomDishRequest: (input: { dish_name: string; description: string; ingredients: string[]; suggested_price?: number }) => CustomDishRequest | null;
  respondCustomDishRequest: (id: string, input: { action: "accept" | "reject"; price?: number; note?: string; reason?: string }) => Ok | Fail;
  // Customer replies to the quote — accepting debits the wallet up-front.
  confirmCustomDishQuote: (id: string) => Promise<Ok | Fail>;
  declineCustomDishQuote: (id: string) => Ok | Fail;
  // Owner assigns raw materials + labour, which costs the job, deducts stock and
  // pushes a paid order onto the live board.
  assignCustomDishStock: (id: string, input: { ingredients: BatchIngredient[]; labor_cost?: number }) => Ok | Fail;
  // Supervisor/owner raises a menu request on behalf of a client (wallet member or
  // pay-on-delivery walk-in), assigns raw materials and posts it straight to the board.
  staffCreateMenuRequest: (input: {
    payment_mode: "wallet" | "on_delivery";
    customer_id?: string;
    customer_name?: string;
    customer_phone?: string;
    dish_name: string;
    description?: string;
    price: number;
    ingredients: BatchIngredient[];
    labor_cost?: number;
    delivery_type?: DeliveryType;
  }) => Ok | Fail;
  // Collect payment for a pay-on-delivery order when the food is handed over.
  settleOnDeliveryOrder: (orderId: string, input: { tender: "cash" | "mobile"; reference?: string }) => Ok | Fail;
  /** Record a full OR partial hand-over payment; returns the payment receipt. */
  recordOrderPayment: (orderId: string, input: { amount: number; tender: "cash" | "mobile"; reference?: string }) =>
    | { ok: true; payment: OrderPayment; outstanding: number }
    | Fail;
  /** Owner-only: write off the remaining balance and close the order. */
  closeOutOrder: (orderId: string, reason: string) => Ok | Fail;
  /** Orders still owing money (pay-on-delivery, partially settled included). */
  receivables: (Order & { outstanding: number })[];

  // ---- Staff activity & commission ----
  /** Effective commission percentage for a staff member (override → store default). */
  commissionRateFor: (staffId: string) => number;
  /** Activity + commission summary for one staff member over an optional period. */
  staffPerformance: (staffId: string, range?: { from?: number; to?: number }) => {
    orders: number;
    customersServed: number;
    sales: number;
    cashCollected: number;
    walletCollected: number;
    commissionRate: number;
    commission: number;
    shifts: number;
    commissionPaid: number;
    commissionDue: number;
    feed: { id: string; at: number; title: string; detail: string; amount?: number }[];
  };

  // ---- Waiter tables & sections ----
  waiterTablesEnabled: boolean;
  tableAssignments: TableAssignment[];
  openBills: OpenBill[];
  saveBill: (input: { id?: string; label: string; table_no?: string; waiter_id?: string; items: OrderItem[]; kitchen_note?: string }) => { ok: true; bill: OpenBill } | Fail;
  closeBill: (id: string, status: "paid" | "cancelled", order_id?: string) => Ok | Fail;
  assignTable: (input: { section: string; table_no: string; waiter_id: string }) => Ok | Fail;
  removeTableAssignment: (id: string) => Ok | Fail;
  waiterForTable: (table_no: string) => TableAssignment | null;

  // ---- Commission payout run ----
  commissionPayouts: CommissionPayout[];
  /** Book commission for a trading day as a Labor expense and credit each member. */
  runCommissionPayout: (input?: { day?: number; auto?: boolean }) =>
    | { ok: true; paid: number; total: number; skipped: boolean }
    | Fail;

  // ---- Collections reporting ----
  collectionsReport: (month: string) => {
    month: string;
    rows: { order_id: string; customer: string; at: number; amount: number; tender: "cash" | "mobile"; reference?: string; receipt_no: string; by: string }[];
    total: number;
    cash: number;
    mobile: number;
    outstanding: number;
  };

  // ---- Menu request governance ----
  menuAudits: MenuRequestAudit[];
  auditsFor: (requestId: string) => MenuRequestAudit[];
  approvalThreshold: number;
  approveMenuRequest: (id: string, action: "approve" | "reject", reason?: string) => Ok | Fail;
  /** Cancel before delivery: returns reserved stock and refunds any wallet charge. */
  cancelMenuRequest: (id: string, reason: string) => Ok | Fail;

  // ---- Pay later / debtors ----
  payLaterRequests: PayLaterRequest[];
  creditLimitOf: (customerId: string, storeId?: string) => number;
  debtorBalance: (customerId: string, storeId?: string) => number;
  isOverdue: (customerId: string, storeId?: string) => boolean;
  submitPayLaterRequest: (input: { amount: number; reason?: string }) => Ok | Fail;
  reviewPayLaterRequest: (id: string, action: "approve" | "reject", input?: { pin?: string; reason?: string; days?: number }) => Ok | Fail;

  // ---- Customer credentials ----
  changeOwnPassword: (newPassword: string) => Ok | Fail;
  resetCustomerPassword: (customerId: string, pin: string) => { ok: true; password: string } | Fail;

  // ---- Public storefront (no sign-in required) ----
  storefront: { storeId: string | null; store: Store | null; products: Product[] };
  cartTotal: number;





  /** Send every waiting sale. `reasons` holds why some could not be sent, for the person to read. */
  syncOutbox: () => { synced: number; failed: number; reasons: string[] };
  /** Give up on one waiting sale that could not be sent. It is kept, shown in the shift report, and no longer stops the shift from closing. */
  setAsideSale: (id: string, reason: string) => { ok: boolean; reason?: string };
  /** The waiting sale is already in the sales list: stop waiting for it. */
  markSaleRecorded: (id: string) => { ok: boolean; reason?: string };
  /** The waiting sale only looks like an old one: it is a different sale, send it. */
  sendQueuedAnyway: (id: string) => void;
  sendReceiptMessage: (order: Order, channel: SmsChannel) => SmsLog | null;

  // Subscription & SaaS admin
  tickets: Ticket[];
  submitTicket: (input: { subject: string; message: string; category: Ticket["category"]; priority: TicketPriority }) => Ticket | null;
  replyToTicket: (ticketId: string, body: string) => Ok | Fail;
  updateTicketStatus: (ticketId: string, status: TicketStatus) => void;
  superAdmin: SuperAdmin;
  isAdminSignedIn: boolean;
  adminLogin: (verified: boolean, token?: string | null) => boolean;
  adminLogout: () => void;
  addSubscriptionDays: (days: number, storeId?: string) => void;
  changePlan: (plan: SubscriptionPlan, storeId?: string) => void;
  setSubscriptionStatus: (status: SubscriptionStatus, storeId?: string) => void;
  adminAuditLog: AdminAuditLog[];
  subscriptionPayments: SubscriptionPayment[];
  submitSubscriptionPayment: (input: { plan: SubscriptionPlan; receipt_no: string; payer_name?: string; amount?: number; storeId?: string }) => Ok | Fail;
  reviewSubscriptionPayment: (id: string, action: "approve" | "reject", note?: string) => Ok | Fail;
  /** Price catalogs, fees, currencies, taxes and offers. Only the platform admin can change them. */
  commercial: CommercialConfig;
  saveCommercial: (next: CommercialConfig, summary: string) => Ok | Fail;
  billingRecords: BillingRecord[];
  recordBilling: (input: Omit<BillingInput, "id" | "number" | "now">) => Ok<{ number: string }> | Fail;
  voidBilling: (id: string, note: string) => Ok | Fail;
  subscriptionDaysLeft: () => number;
  isSubscriptionBlocked: () => boolean;
};

// Keep provider/consumer identity stable when this mixed hook/provider module
// is replaced during preview updates. Never cache user state globally in SSR.
const StoreContext: ReturnType<typeof createContext<Ctx | null>> =
  import.meta.hot?.data.bitepayStoreContext ?? createContext<Ctx | null>(null);
if (import.meta.hot) import.meta.hot.data.bitepayStoreContext = StoreContext;

const PRODUCT_TEMPLATE: Omit<Product, "id" | "store_id">[] = [
  { name: "Chicken Burger", description: "Crispy chicken, lettuce, house sauce", price: 4500, category: "Meals", emoji: "🍔", gradient: "from-orange-400 to-red-500" },
  { name: "Beef Chips", description: "Steak strips with hand-cut fries", price: 6000, category: "Meals", emoji: "🍟", gradient: "from-amber-400 to-orange-600" },
  { name: "Chapati Beans", description: "Soft chapati with stewed beans", price: 2500, category: "Meals", emoji: "🫓", gradient: "from-yellow-400 to-amber-500" },
  { name: "Pilau Rice", description: "Spiced rice with tender beef", price: 5000, category: "Meals", emoji: "🍛", gradient: "from-amber-500 to-red-500" },
  { name: "Samosa (2pc)", description: "Golden crispy triangles", price: 1500, category: "Snacks", emoji: "🥟", gradient: "from-orange-300 to-orange-500" },
  { name: "Mandazi (3pc)", description: "Sweet fluffy pastry", price: 1000, category: "Snacks", emoji: "🥐", gradient: "from-yellow-300 to-amber-400" },
  { name: "Fresh Juice", description: "Passion & mango blend", price: 2000, category: "Drinks", emoji: "🧃", gradient: "from-orange-300 to-pink-400" },
  { name: "Soda 500ml", description: "Chilled bottled soda", price: 1500, category: "Drinks", emoji: "🥤", gradient: "from-red-400 to-rose-500" },
  { name: "Coffee", description: "Freshly brewed Tanzanian coffee", price: 1800, category: "Drinks", emoji: "☕", gradient: "from-amber-700 to-yellow-800" },
];

const RAW_TEMPLATE: Omit<RawMaterial, "id" | "store_id">[] = [
  { name: "Rice", category: "Grains", unit: "kg", stock: 45, avg_cost: 3200, low_threshold: 20 },
  { name: "Beans", category: "Legumes", unit: "kg", stock: 12, avg_cost: 4500, low_threshold: 15 },
  { name: "Cooking Oil", category: "Oils", unit: "liters", stock: 18, avg_cost: 6800, low_threshold: 10 },
  { name: "Chicken", category: "Protein", unit: "kg", stock: 8, avg_cost: 12000, low_threshold: 10 },
  { name: "Wheat Flour", category: "Grains", unit: "kg", stock: 30, avg_cost: 2400, low_threshold: 15 },
  { name: "Onions", category: "Vegetables", unit: "kg", stock: 22, avg_cost: 1800, low_threshold: 10 },
];

const nextOrderId = newOrderId;
const pad = (n: number, w = 3) => String(n).padStart(w, "0");
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}${pad(d.getMonth() + 1, 2)}${pad(d.getDate(), 2)}`;
};

const roleRank: Record<StaffRole, number> = { kitchen: 0, delivery: 0, waiter: 1, cashier: 1, grn_manager: 1, supervisor: 2, owner: 3 };
const RAW_UNIT_LIST: readonly string[] = ["kg", "liters", "pcs"];
const uid = (prefix: string) => `${prefix}${Date.now()}${Math.random().toString(36).slice(2, 6)}`;

/**
 * One stock count (or one import) written as one numbered stock sheet: a signed row for every item whose
 * count differs from the stock it has now. Nothing is saved here; the caller stores the rows.
 * `allowDecimals` lets kg and liter items be counted in fractions; the shelf count keeps whole numbers.
 */
function buildStockSheet(a: {
  storeId: string; by: string; reason: string; allowDecimals: boolean; now: number;
  products: Product[]; bought: Purchase[]; stock: Map<string, number>;
  lines: { productId: string; counted: number }[];
}): { rows: Purchase[]; sheet: string; no: number } {
  const sheet = crypto.randomUUID(), no = nextWasteNo(a.bought, a.storeId);
  const rows = a.lines.flatMap((l): Purchase[] => {
    const product = a.products.find((p) => p.id === l.productId);
    const okCount = a.allowDecimals ? Number.isFinite(l.counted) : Number.isSafeInteger(l.counted);
    if (!product || !okCount || l.counted < 0) return [];
    const diff = a.allowDecimals ? stockDiff(a.stock.get(product.id) ?? 0, l.counted) : l.counted - (a.stock.get(product.id) ?? 0);
    if (!diff) return [];
    return [{ id: crypto.randomUUID(), store_id: a.storeId, product_id: product.id, raw_id: "", raw_name: product.name, qty: diff, total_cost: 0, date: a.now, supplier: "Stock count", payment_method: "cash", waste_reason: a.reason, waste_by: a.by, counted: l.counted, loss_value: Math.round(-diff * retailUnitCost(product, a.bought)), waste_group: sheet, waste_no: no, waste_retail: Math.round(-diff * product.price) }];
  });
  return { rows, sheet, no };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [selectedCanteenId, setSelectedCanteenId] = useState<string | null>(null);

  const [rawInventory, setRawInventory] = useState<{ materials: RawMaterial[]; movements: RawStockMovement[] }>({ materials: [], movements: [] });
  const rawInventoryRef = useRef(rawInventory);
  rawInventoryRef.current = rawInventory;
  const rawStockMovements = rawInventory.movements;
  const rawMaterials = useMemo(() => rawInventory.materials.map((r) => ({ ...r, stock: rawStock(r, rawInventory.movements) })), [rawInventory]);
  const setRawMaterials = useCallback((change: RawMaterial[] | ((prev: RawMaterial[]) => RawMaterial[]), operation_id: string = crypto.randomUUID()) => {
    const before = rawInventoryRef.current;
    const visible = before.materials.map((r) => ({ ...r, stock: rawStock(r, before.movements) }));
    const next = typeof change === "function" ? change(visible) : change;
    const updated = applyRawChanges(visible, next, before.movements, operation_id, Date.now(), currentUserId ?? undefined);
    rawInventoryRef.current = updated;
    setRawInventory(updated);
  }, [currentUserId]);
  const [cookedPotRecipes, setCookedPotRecipes] = useState<CookedPotRecipe[]>([]);
  const productionOps = useRef(new Map<string, CookedCommodityBatch>());
  const [batches, setBatches] = useState<CookingBatch[]>([]);
  const [cookedCommodityBatches, setCookedCommodityBatches] = useState<CookedCommodityBatch[]>([]);
  const [menuPortionMappings, setMenuPortionMappings] = useState<MenuPortionMapping[]>([]);
  const [cookedCommodityUsages, setCookedCommodityUsages] = useState<CookedCommodityUsage[]>([]);
  const [wastage, setWastage] = useState<WastageLog[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [goodsReceipts, setGoodsReceipts] = useState<GoodsReceipt[]>([]);
  const [fundTransfers, setFundTransfers] = useState<FundTransfer[]>([]);
  const [balanceAdjustments, setBalanceAdjustments] = useState<BalanceAdjustment[]>([]);
  const [itemImports, setItemImports] = useState<ItemImport[]>([]);
  const [lossClears, setLossClears] = useState<LossClear[]>([]);
  const [riderHandovers, setRiderHandovers] = useState<RiderHandover[]>([]);
  const [vendorPayments, setVendorPayments] = useState<VendorPayment[]>([]);
  const [staffDebtPayments, setStaffDebtPayments] = useState<StaffDebtPayment[]>([]);
  const [roster, setRoster] = useState<RosterRow[]>([]);
  const [returnRecords, setReturnRecords] = useState<ReturnRecord[]>([]);
  const [returnRequests, setReturnRequests] = useState<ReturnRequest[]>([]);
  const [safeMovements, setSafeMovements] = useState<SafeMovement[]>([]);
  const [hotelRooms, setHotelRooms] = useState<HotelRoom[]>([]);
  const [hotelStays, setHotelStays] = useState<HotelStay[]>([]);
  const [buffetRates, setBuffetRates] = useState<BuffetRate[]>([]);
  const [membershipPackages, setMembershipPackages] = useState<MembershipPackage[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [treasuries, setTreasuries] = useState<Record<string, Treasury>>({});
  const [receiptSeq, setReceiptSeq] = useState<{ day: string; n: number }>({ day: todayKey(), n: 0 });
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [activeShiftId, setActiveShiftId] = useState<string | null>(null);
  const [pendingSales, setPendingSales] = useState<PendingSale[]>([]);
  const [smsLogs, setSmsLogs] = useState<SmsLog[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [topUpRequests, setTopUpRequests] = useState<TopUpRequest[]>([]);
  const [customDishRequests, setCustomDishRequests] = useState<CustomDishRequest[]>([]);
  const [payLaterRequests, setPayLaterRequests] = useState<PayLaterRequest[]>([]);
  const [menuAudits, setMenuAudits] = useState<MenuRequestAudit[]>([]);
  const [tableAssignments, setTableAssignments] = useState<TableAssignment[]>([]);
  const [openBills, setOpenBills] = useState<OpenBill[]>([]);
  const [commissionPayouts, setCommissionPayouts] = useState<CommissionPayout[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [superAdminSignedIn, setSuperAdminSignedIn] = useState(false);
  const [adminAuditLog, setAdminAuditLog] = useState<AdminAuditLog[]>([]);
  const [subscriptionPayments, setSubscriptionPayments] = useState<SubscriptionPayment[]>([]);
  const [commercialConfig, setCommercialConfig] = useState<CommercialConfig[]>([]);
  const [billingRecords, setBillingRecords] = useState<BillingRecord[]>([]);
  const commercial = useMemo(() => normalizeCommercial(commercialConfig[0]), [commercialConfig]);
  const superAdmin: SuperAdmin = { username: "admin", full_name: "BytePay Admin" };
  const [isOnline, setIsOnline] = useState<boolean>(typeof navigator === "undefined" ? true : navigator.onLine);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  // The server's time, so clock-ins and shift openings cannot be moved by changing the phone's clock (server-clock).
  useEffect(() => {
    if (typeof window === "undefined" || !isOnline) return;
    const ask = () => { void syncClock(() => serverTime()); };
    ask();
    const t = window.setInterval(ask, 10 * 60_000);
    return () => window.clearInterval(t);
  }, [isOnline]);

  // ---- Keep the signed-in user across page refreshes ---------------------
  const sessionRestored = useRef(false);
  const [restoredUid, setRestoredUid] = useState<string | null>(null);
  const [restoreDone, setRestoreDone] = useState(false);
  const [restoreTimedOut, setRestoreTimedOut] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem("bitepay.session");
      if (raw) {
        const s = JSON.parse(raw) as {
          currentUserId?: string | null;
          selectedCanteenId?: string | null;
          superAdminSignedIn?: boolean;
        };
        if (s.currentUserId) { setCurrentUserId(s.currentUserId); setRestoredUid(s.currentUserId); }
        if (s.selectedCanteenId) setSelectedCanteenId(s.selectedCanteenId);
        // Older admin sign-ins had no server session; ask them to sign in once more.
        if (s.superAdminSignedIn && getSessionToken()) setSuperAdminSignedIn(true);
      }
    } catch { /* ignore corrupt storage */ }
    sessionRestored.current = true;
    setRestoreDone(true);
    // Refresh the 30-day sign-in key on every launch so uploads never lapse.
    void renewSession().then((r) => {
      if (r.ok) saveSessionToken(r.token);
      else if (getSessionToken()) saveSessionToken(null);
    }).catch(() => { /* offline: keep the saved key */ });
    const t = window.setTimeout(() => setRestoreTimedOut(true), 6000);
    return () => window.clearTimeout(t);
  }, []);


  useEffect(() => {
    if (typeof window === "undefined" || !sessionRestored.current) return;
    try {
      window.localStorage.setItem(
        "bitepay.session",
        JSON.stringify({ currentUserId, selectedCanteenId, superAdminSignedIn }),
      );
    } catch { /* storage full or blocked */ }
  }, [currentUserId, selectedCanteenId, superAdminSignedIn]);

  // ---- Offline-first snapshot sync (localStorage ⇄ Postgres) -------------
  const snapshot = useMemo(
    () => ({
      profiles, products, orders, transactions, rawMaterials, rawStockMovements, cookedPotRecipes, batches, cookedCommodityBatches, menuPortionMappings, cookedCommodityUsages, wastage,
      purchases, expenses, treasuries, shifts, activeShiftId, pendingSales,
      smsLogs, notifications, topUpRequests, customDishRequests, payLaterRequests, menuAudits, stores, tickets,
      tableAssignments, commissionPayouts, openBills, vendors, goodsReceipts, riderHandovers, vendorPayments, fundTransfers, balanceAdjustments, itemImports, lossClears, returnRequests, staffDebtPayments, roster, returnRecords, safeMovements, hotelRooms, hotelStays, buffetRates, membershipPackages, members,
      adminAuditLog, subscriptionPayments, commercialConfig, billingRecords, receiptSeq,
    }),
    [profiles, products, orders, transactions, rawMaterials, rawStockMovements, cookedPotRecipes, batches, cookedCommodityBatches, menuPortionMappings, cookedCommodityUsages, wastage,
     purchases, expenses, treasuries, shifts, activeShiftId, pendingSales,
     smsLogs, notifications, topUpRequests, customDishRequests, payLaterRequests, menuAudits, stores, tickets,
     tableAssignments, commissionPayouts, openBills, vendors, goodsReceipts, riderHandovers, vendorPayments, fundTransfers, balanceAdjustments, itemImports, lossClears, returnRequests, staffDebtPayments, roster, returnRecords, safeMovements, hotelRooms, hotelStays, buffetRates, membershipPackages, members,
     adminAuditLog, subscriptionPayments, commercialConfig, billingRecords, receiptSeq],
  );
  type Snapshot = typeof snapshot;

  const applySnapshot = useCallback((s: Snapshot) => {
    if (!s || typeof s !== "object") return;
    if (s.profiles) setProfiles(s.profiles);
    if (s.products) setProducts(s.products);
    if (s.orders) setOrders(s.orders);
    if (s.transactions) setTransactions(s.transactions);
    if (s.rawMaterials) {
      const restored = { materials: s.rawMaterials, movements: s.rawStockMovements ?? [] };
      rawInventoryRef.current = restored;
      setRawInventory(restored);
    }
    setCookedPotRecipes(s.cookedPotRecipes ?? []);
    if (s.batches) setBatches(s.batches);
    if (s.cookedCommodityBatches) setCookedCommodityBatches(s.cookedCommodityBatches);
    if (s.menuPortionMappings) setMenuPortionMappings(s.menuPortionMappings);
    if (s.cookedCommodityUsages) setCookedCommodityUsages(s.cookedCommodityUsages);
    if (s.wastage) setWastage(s.wastage);
    if (s.purchases) setPurchases(s.purchases);
    if (s.expenses) setExpenses(s.expenses);
    if (s.treasuries) setTreasuries(s.treasuries);
    if (s.shifts) setShifts(s.shifts);
    setActiveShiftId(s.activeShiftId ?? null);
    if (s.pendingSales) setPendingSales(s.pendingSales);
    if (s.smsLogs) setSmsLogs(s.smsLogs);
    if (s.notifications) setNotifications(s.notifications);
    if (s.topUpRequests) setTopUpRequests(s.topUpRequests);
    if (s.customDishRequests) setCustomDishRequests(s.customDishRequests);
    if (s.payLaterRequests) setPayLaterRequests(s.payLaterRequests);
    if (s.menuAudits) setMenuAudits(s.menuAudits);
    if (s.tableAssignments) setTableAssignments(s.tableAssignments);
    if (s.openBills) setOpenBills(s.openBills);
    if (s.vendors) setVendors(s.vendors);
    if (s.goodsReceipts) setGoodsReceipts(s.goodsReceipts);
    if (s.riderHandovers) setRiderHandovers(s.riderHandovers);
    if (s.vendorPayments) setVendorPayments(s.vendorPayments);
    if (s.staffDebtPayments) setStaffDebtPayments(s.staffDebtPayments);
    if (s.roster) setRoster(s.roster);
    if (s.returnRecords) setReturnRecords(s.returnRecords);
    if (s.safeMovements) setSafeMovements(s.safeMovements);
    if (s.hotelRooms) setHotelRooms(s.hotelRooms);
    if (s.hotelStays) setHotelStays(s.hotelStays);
    if (s.buffetRates) setBuffetRates(s.buffetRates);
    if (s.membershipPackages) setMembershipPackages(s.membershipPackages);
    if (s.members) setMembers(s.members);
    if (s.fundTransfers) setFundTransfers(s.fundTransfers);
    if (s.balanceAdjustments) setBalanceAdjustments(s.balanceAdjustments);
    if (s.itemImports) setItemImports(s.itemImports);
    if (s.lossClears) setLossClears(s.lossClears);
    if (s.returnRequests) setReturnRequests(s.returnRequests);
    if (s.commissionPayouts) setCommissionPayouts(s.commissionPayouts);
    if (s.stores) setStores(s.stores);
    if (s.tickets) setTickets(s.tickets);
    if (s.adminAuditLog) setAdminAuditLog(s.adminAuditLog);
    if (s.subscriptionPayments) setSubscriptionPayments(s.subscriptionPayments);
    if (s.commercialConfig) setCommercialConfig(s.commercialConfig);
    if (s.billingRecords) setBillingRecords(s.billingRecords);
    if (s.receiptSeq) setReceiptSeq(s.receiptSeq);
  }, []);

  const sync = useSnapshotSync<Snapshot>({ snapshot, apply: applySnapshot, isOnline });

  const rawUser = profiles.find((p) => p.id === currentUserId) ?? null;
  // Sign-in state is settled once storage has been read and, when a session
  // was stored, its profile has arrived from the local snapshot.
  const sessionReady =
    restoreDone && (restoreTimedOut || !restoredUid || currentUserId !== restoredUid || !!rawUser);
  const availableCanteens = useMemo(
    () => stores.filter((s) => s.subscription.status === "active" && !isRetail(s.business_type)),
    [stores],
  );
  // For customers, the "active" store is whichever canteen they picked (or a sane default).
  // For staff, it's always their tenant.
  const activeStoreId: string | null =
    rawUser?.role === "customer"
      ? (selectedCanteenId && stores.some((s) => s.id === selectedCanteenId) ? selectedCanteenId : (rawUser.store_id ?? null))
      : (rawUser?.store_id ?? null);
  const currentStoreId = activeStoreId;
  const store = stores.find((s) => s.id === currentStoreId) ?? null;
  /** Returned goods the GRN manager put back on the shelf, per product, for the active store. */
  const restockedHere = useMemo(() => restockedMap(returnRecords.filter((r) => r.store_id === currentStoreId)), [returnRecords, currentStoreId]);
  const hasOwner = profiles.some((p) => p.role === "staff" && p.staff_role === "owner" && !p.disabled);
  const LOW_BALANCE_THRESHOLD = store?.low_balance_threshold ?? 3000;

  // ---- Organisation (store group) helpers --------------------------------
  // A "store group" is every canteen sharing the same billing owner. Customer
  // wallets live at the GROUP level: one top-up spends at every canteen in it.
  const orgIdOfId = useCallback(
    (sid: string | null): string | null => {
      if (!sid) return null;
      const s = stores.find((x) => x.id === sid);
      return s ? orgIdOf(s) : sid;
    },
    [stores],
  );
  const canteensInOrg = useCallback(
    (orgId: string | null): Store[] => (orgId ? stores.filter((s) => orgIdOf(s) === orgId) : []),
    [stores],
  );

  // Customer's wallet balance for the store group that owns `sid`. Legacy
  // per-canteen balances inside the same group are merged into the total.
  const walletFor = (p: Profile, sid: string | null): number => {
    const org = orgIdOfId(sid);
    if (!org) return 0;
    return liveWallet(p, org, canteensInOrg(org).map((c) => c.id), transactions);
  };

  // A staff member's effective role is the one attached to the store they are
  // currently working in (falls back to the legacy single-store staff_role).
  const membershipsOf = (p: Profile): StoreMembership[] => {
    const list = p.memberships ?? [];
    if (list.length) return list;
    return p.role === "staff" && p.store_id
      ? [{ store_id: p.store_id, staff_role: p.staff_role ?? "cashier" }]
      : [];
  };
  const roleAt = (p: Profile, sid: string | null): StaffRole | null => {
    if (!sid || p.role !== "staff") return null;
    return membershipsOf(p).find((m) => m.store_id === sid)?.staff_role ?? null;
  };

  const currentUser: Profile | null = rawUser
    ? rawUser.role === "customer"
      ? { ...rawUser, wallet_balance: walletFor(rawUser, activeStoreId) }
      : { ...rawUser, staff_role: roleAt(rawUser, activeStoreId) ?? rawUser.staff_role }
    : null;

  const myStores = useMemo(() => {
    if (!rawUser || rawUser.role !== "staff") return [];
    const ids = new Set(membershipsOf(rawUser).map((m) => m.store_id));
    return stores.filter((s) => ids.has(s.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawUser, stores]);


  // Filtered per-tenant views
  const storeProducts = useMemo(() => currentStoreId ? products.filter((p) => p.store_id === currentStoreId) : [], [products, currentStoreId]);
  const scopedProducts = useMemo(() => storeProducts.filter((p) => !p.archived_at), [storeProducts]);
  const archivedProducts = useMemo(() => storeProducts.filter((p) => p.archived_at), [storeProducts]);
  // Customers belong to the whole store GROUP, so every canteen in the group
  // can serve them; staff are scoped to the individual canteen.
  const orgOfCurrent = useMemo(() => orgIdOfId(currentStoreId), [orgIdOfId, currentStoreId]);
  const orgCanteenIds = useMemo(() => new Set(canteensInOrg(orgOfCurrent).map((s) => s.id)), [canteensInOrg, orgOfCurrent]);
  const scopedProfiles = useMemo(
    () => currentStoreId
      ? profiles.filter((p) =>
          p.role === "customer"
            ? orgCanteenIds.has(p.store_id ?? "") || p.store_id === orgOfCurrent
            : p.store_id === currentStoreId || (p.memberships ?? []).some((m) => m.store_id === currentStoreId))
      : [],
    [profiles, currentStoreId, orgCanteenIds, orgOfCurrent],
  );

  // Active canteens grouped by store group (one shared wallet per group).
  const canteenGroups = useMemo(() => {
    const map = new Map<string, Store[]>();
    for (const s of availableCanteens) {
      const o = orgIdOf(s);
      map.set(o, [...(map.get(o) ?? []), s]);
    }
    return [...map.entries()]
      .map(([orgId, canteens]) => ({ orgId, name: orgNameOf(stores, orgId), canteens }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [availableCanteens, stores]);



  const scopedOrders = useMemo(() => currentStoreId ? orders.filter((o) => o.store_id === currentStoreId) : [], [orders, currentStoreId]);
  const scopedTx = useMemo(() => currentStoreId ? transactions.filter((t) => t.store_id === currentStoreId) : [], [transactions, currentStoreId]);
  const scopedRaw = useMemo(() => currentStoreId ? rawMaterials.filter((r) => r.store_id === currentStoreId) : [], [rawMaterials, currentStoreId]);
  const scopedBatches = useMemo(() => currentStoreId ? batches.filter((b) => b.store_id === currentStoreId) : [], [batches, currentStoreId]);
  const scopedWaste = useMemo(() => currentStoreId ? wastage.filter((w) => w.store_id === currentStoreId) : [], [wastage, currentStoreId]);
  const scopedPurchases = useMemo(() => currentStoreId ? purchases.filter((p) => p.store_id === currentStoreId) : [], [purchases, currentStoreId]);
  const scopedExpenses = useMemo(() => currentStoreId ? expenses.filter((e) => e.store_id === currentStoreId) : [], [expenses, currentStoreId]);
  const scopedShifts = useMemo(() => currentStoreId ? shifts.filter((s) => s.store_id === currentStoreId) : [], [shifts, currentStoreId]);
  const scopedPending = useMemo(() => currentStoreId ? pendingSales.filter((p) => p.store_id === currentStoreId && isOpenQueued(p)) : [], [pendingSales, currentStoreId]);
  const scopedAside = useMemo(() => currentStoreId ? pendingSales.filter((p) => p.store_id === currentStoreId && !!p.aside) : [], [pendingSales, currentStoreId]);
  const scopedSms = useMemo(() => currentStoreId ? smsLogs.filter((s) => s.store_id === currentStoreId) : [], [smsLogs, currentStoreId]);
  const scopedNotifs = useMemo(() => currentStoreId ? notifications.filter((n) => n.store_id === currentStoreId) : notifications, [notifications, currentStoreId]);
  const scopedRequests = useMemo(() => currentStoreId ? topUpRequests.filter((r) => r.store_id === currentStoreId) : [], [topUpRequests, currentStoreId]);
  const scopedCustomDishes = useMemo(() => {
    if (!currentUserId) return [];
    if (rawUser?.role === "customer") return customDishRequests.filter((r) => r.customer_id === currentUserId);
    return currentStoreId ? customDishRequests.filter((r) => r.store_id === currentStoreId) : [];
  }, [customDishRequests, currentStoreId, currentUserId, rawUser]);
  const scopedTickets = useMemo(() => superAdminSignedIn ? tickets : (currentStoreId ? tickets.filter((t) => t.store_id === currentStoreId) : []), [tickets, currentStoreId, superAdminSignedIn]);

  const treasury: Treasury = (currentStoreId && treasuries[currentStoreId]) || { cash: 0, bank: 0 };
  const cash = treasury.cash;
  const bank = bankAndMobile(treasury);

  // The shift follows the cashier, not the device: the device pointer only decides between a person's several open
  // shifts (and keeps a shared till working for staff who have none of their own).
  const activeShift = pickActiveShift(scopedShifts, currentStoreId, currentUser?.id, activeShiftId);
  const myOpenShifts = useMemo(() => ownOpenShiftsOf(scopedShifts, currentStoreId, currentUser?.id), [scopedShifts, currentStoreId, currentUser?.id]);
  const rosterHere = useMemo(() => (currentStoreId ? roster.filter((r) => r.store_id === currentStoreId) : []), [roster, currentStoreId]);
  const rosterPolicy = useMemo(() => {
    const p = rosterHere.find((r): r is PolicyRow => r.kind === "policy");
    return { grace_min: p?.grace_min ?? DEFAULT_GRACE_MIN, tz: p && validZone(p.tz) ? p.tz : DEFAULT_TZ };
  }, [rosterHere]);
  const rosterActor = () => currentUser && currentUser.role === "staff" && currentStoreId
    ? { id: currentUser.id, name: currentUser.full_name, role: hasStaffRole("owner") ? "owner" : hasStaffRole("supervisor") ? "supervisor" : "other" }
    : null;
  const putRoster = (rows: RosterRow[]) => setRoster((prev) => { const m = new Map(prev.map((r) => [r.id, r])); for (const r of rows) m.set(r.id, r); return [...m.values()]; });
  /**
   * A counter sale must go on a shift, and not on one that was forgotten open: otherwise it lands in no report, or in the wrong one.
   * Offline the old shift can still be used, because closing it needs the internet.
   */
  const shiftBlock = (): { ok: false; reason: string } | null => {
    if (!activeShift) return { ok: false, reason: "Open a shift first" };
    if (isOnline && isStaleShift(activeShift)) return { ok: false, reason: `This shift has been open for ${Math.floor((Date.now() - activeShift.opened_at) / 86_400_000)} days. Close it on the Shift page, then open a new one before selling.` };
    return null;
  };

  const adjustCash = useCallback((updater: number | ((c: number) => number), sid?: string) => {
    const targetId = sid ?? currentStoreId;
    if (!targetId) return;
    setTreasuries((prev) => {
      const cur = prev[targetId] ?? { cash: 0, bank: 0 };
      const nv = typeof updater === "function" ? updater(cur.cash) : updater;
      return { ...prev, [targetId]: { ...cur, cash: nv } };
    });
  }, [currentStoreId]);

  const adjustBank = useCallback((updater: number | ((b: number) => number), sid?: string) => {
    const targetId = sid ?? currentStoreId;
    if (!targetId) return;
    setTreasuries((prev) => {
      const cur = prev[targetId] ?? { cash: 0, bank: 0 };
      const nv = typeof updater === "function" ? updater(cur.bank) : updater;
      return { ...prev, [targetId]: { ...cur, bank: nv } };
    });
  }, [currentStoreId]);

  /** Money into (+) or out of (-) one account: cash, bank, or a mobile money network. */
  const adjustAccount = useCallback((account: AccountId, delta: number, sid?: string) => {
    const targetId = sid ?? currentStoreId;
    if (!targetId || !delta) return;
    setTreasuries((prev) => ({ ...prev, [targetId]: applyDelta(prev[targetId], account, delta) }));
  }, [currentStoreId]);

  const hasStaffRole = useCallback((min: StaffRole) => {
    if (!currentUser || currentUser.role !== "staff") return false;
    const rank = roleRank[currentUser.staff_role ?? "cashier"];
    return rank >= roleRank[min];
  }, [currentUser]);

  /** A supervisor or owner of the current store confirming with their own staff PIN. */
  const verifyStoreApprover = (approver_id: string, pin: string): { ok: boolean; reason?: string } => {
    const approver = profiles.find((p) => p.id === approver_id && p.role === "staff" && !p.disabled);
    const role = approver?.memberships?.find((m) => m.store_id === currentStoreId)?.staff_role ?? (approver?.store_id === currentStoreId ? approver?.staff_role : undefined);
    if (!approver || (role !== "owner" && role !== "supervisor")) return { ok: false, reason: "A supervisor or the owner must approve" };
    if (!secretMatches(approver.staff_pin, pin, approver.id, "staff_pin")) return { ok: false, reason: "Wrong approver PIN" };
    return { ok: true };
  };

  const can = useCallback((perm: Permission) => {
    if (!currentUser || currentUser.role !== "staff") return false;
    const features = storeFeatures(store);
    if (!features.staffPermissions && ["team.manage_all", "team.manage_cashier"].includes(perm)) return false;
    const role = currentUser.staff_role ?? "cashier";
    return PERMISSIONS[role].includes(perm);
  }, [currentUser, store]);

  const pushNotification = useCallback((n: Omit<AppNotification, "id" | "created_at" | "read">) => {
    setNotifications((prev) => [{ ...n, id: uid("n"), created_at: Date.now(), read: false }, ...prev]);
  }, []);

  const pushNudgeIfLow = useCallback((customer: Profile) => {
    if (!customer.store_id) return;
    const threshold = stores.find((s) => s.id === customer.store_id)?.low_balance_threshold ?? 3000;
    if (customer.wallet_balance >= threshold) return;
    setNotifications((prev) => {
      if (prev.some((n) => n.user_id === customer.id && n.kind === "low_balance" && !n.read)) return prev;
      return [{
        id: uid("n"), store_id: customer.store_id!, user_id: customer.id,
        title: "Wallet running low",
        body: `Your balance is TZS ${customer.wallet_balance.toLocaleString()}. Top up now so you don't get stuck at checkout.`,
        kind: "low_balance", created_at: Date.now(), read: false,
      }, ...prev];
    });
  }, [stores]);

  // Update a customer's GROUP wallet. Legacy per-canteen balances inside the
  // same group are merged into the group key on first write (one-time, lossless).
  const setWallet = useCallback((profileId: string, storeId: string, delta: number) => {
    setProfiles((prev) => prev.map((p) => {
      if (p.id !== profileId) return p;
      const target = stores.find((s) => s.id === storeId);
      const org = target ? orgIdOf(target) : storeId;
      const siblings = stores.filter((s) => orgIdOf(s) === org).map((s) => s.id);
      const wallets = { ...(p.wallets ?? {}) };
      const anchor = p.wallet_anchors?.[org] ?? { balance: canonicalWallet(p, org, siblings), transaction_ids: transactions.filter((t) => t.customer_id === p.id && (t.store_id === org || siblings.includes(t.store_id))).map((t) => t.id) };
      const cur = liveWallet({ ...p, wallet_anchors: { ...p.wallet_anchors, [org]: anchor } }, org, siblings, transactions);
      for (const cid of siblings) if (cid !== org) delete wallets[cid];
      const nv = cur + delta;
      wallets[org] = nv;
      const inOrg = siblings.includes(p.store_id ?? "") || p.store_id === org;
      return { ...p, wallet_anchors: { ...p.wallet_anchors, [org]: anchor }, wallets, wallet_balance: inOrg ? nv : p.wallet_balance, updated_at: Date.now() };
    }));
  }, [stores, transactions]);



  /** Deduct sold plates and shared cooked portions, FIFO by creation date. */
  const consumePlates = useCallback((items: OrderItem[], sid: string, orderId: string) => {
    setBatches((prev) => {
      const taken: Record<string, number> = {};
      for (const it of items) {
        if (menuPortionMappings.some((m) => m.store_id === sid && m.product_id === it.product_id)) continue;
        let remaining = it.qty;
        const order = prev
          .map((b, idx) => ({ b, idx }))
          .filter(({ b }) => b.store_id === sid && b.product_id === it.product_id && b.plates_remaining > 0)
          .sort((a, z) => a.b.created_at - z.b.created_at);
        for (const { b, idx } of order) {
          if (remaining <= 0) break;
          const free = b.plates_remaining - (taken[idx] ?? 0);
          if (free <= 0) continue;
          const take = Math.min(free, remaining);
          taken[idx] = (taken[idx] ?? 0) + take;
          remaining -= take;
        }
      }
      if (Object.keys(taken).length === 0) return prev;
      return prev.map((b, idx) => taken[idx] ? { ...b, plates_remaining: Math.max(0, b.plates_remaining - taken[idx]) } : b);
    });

    const usage: CookedCommodityUsage[] = [];
    const available = cookedCommodityBatches
      .filter((b) => b.store_id === sid && b.active)
      .sort((a, b) => a.created_at - b.created_at)
      .map((b) => ({
        ...b,
        remaining_quantity: potRemaining(b, cookedCommodityUsages),
      }));
    for (const item of items) {
      const mappings = menuPortionMappings.filter((m) => m.store_id === sid && m.product_id === item.product_id);
      for (const mapping of mappings) {
        let needed = mapping.quantity * item.qty;
        for (const batch of available) {
          if (needed <= 0) break;
          if (batch.name.trim().toLowerCase() !== mapping.commodity_name.trim().toLowerCase() || batch.unit !== mapping.unit) continue;
          const take = Math.min(batch.remaining_quantity, needed);
          if (take <= 0) continue;
          batch.remaining_quantity -= take;
          needed -= take;
          usage.push({
            id: uid("cu"), store_id: sid, batch_id: batch.id, order_id: orderId,
            product_id: item.product_id, quantity: take, created_at: Date.now(),
          });
        }
      }
    }
    if (usage.length) {
      // Usage rows are immutable and merge safely across tills; the cached balance is for quick display.
      setCookedCommodityUsages((prev) => [...usage, ...prev]);
      const usedByBatch = new Map<string, number>();
      for (const row of usage) usedByBatch.set(row.batch_id, (usedByBatch.get(row.batch_id) ?? 0) + row.quantity);
      setCookedCommodityBatches((prev) => prev.map((b) => usedByBatch.has(b.id)
        ? { ...b, remaining_quantity: Math.max(0, b.remaining_quantity - (usedByBatch.get(b.id) ?? 0)) }
        : b));
    }
  }, [cookedCommodityBatches, cookedCommodityUsages, menuPortionMappings]);

  // ---- Pay-later / debtor helpers ---------------------------------------
  const scopedPayLater = useMemo(
    () => rawUser?.role === "customer"
      ? payLaterRequests.filter((r) => r.customer_id === rawUser.id)
      : (currentStoreId ? payLaterRequests.filter((r) => r.store_id === currentStoreId) : []),
    [payLaterRequests, currentStoreId, rawUser],
  );
  const scopedAudits = useMemo(
    () => currentStoreId ? menuAudits.filter((a) => a.store_id === currentStoreId) : [],
    [menuAudits, currentStoreId],
  );
  const scopedTables = useMemo(
    () => currentStoreId ? tableAssignments.filter((t) => t.store_id === currentStoreId) : [],
    [tableAssignments, currentStoreId],
  );
  const scopedPayouts = useMemo(
    () => currentStoreId ? commissionPayouts.filter((c) => c.store_id === currentStoreId) : [],
    [commissionPayouts, currentStoreId],
  );

  /** Approved, unsettled pay-later lines = how far the wallet may go negative. */
  const creditLimitOf = useCallback((customerId: string, storeId?: string) => {
    const sid = storeId ?? currentStoreId;
    const org = orgIdOfId(sid);
    return payLaterRequests
      .filter((r) => r.customer_id === customerId && r.status === "approved" && orgIdOfId(r.store_id) === org)
      .reduce((s, r) => s + r.amount, 0);
  }, [payLaterRequests, currentStoreId, orgIdOfId]);

  const debtorBalance = useCallback((customerId: string, storeId?: string) => {
    const sid = storeId ?? currentStoreId;
    const p = profiles.find((x) => x.id === customerId);
    if (!p || !sid) return 0;
    const bal = walletFor(p, sid);
    return bal < 0 ? -bal : 0;
  }, [profiles, currentStoreId, stores]); // eslint-disable-line react-hooks/exhaustive-deps

  const isOverdue = useCallback((customerId: string, storeId?: string) => {
    const sid = storeId ?? currentStoreId;
    const org = orgIdOfId(sid);
    if (debtorBalance(customerId, sid ?? undefined) <= 0) return false;
    const approvedOverdue = payLaterRequests.some((r) =>
      r.customer_id === customerId && r.status === "approved" &&
      orgIdOfId(r.store_id) === org && (r.due_at ?? Infinity) < Date.now());
    const customer = profiles.find((p) => p.id === customerId);
    if (!customer || !sid) return approvedOverdue;
    const since = debtSince(transactions.filter((t) => t.customer_id === customerId && orgIdOfId(t.store_id) === org), walletFor(customer, sid));
    const days = stores.find((s) => s.id === sid)?.credit_terms_days ?? 7;
    return approvedOverdue || since + days * 86400000 < Date.now();
  }, [payLaterRequests, currentStoreId, orgIdOfId, debtorBalance, profiles, transactions, stores]);

  const logAudit = useCallback((entry: Omit<MenuRequestAudit, "id" | "created_at">) => {
    setMenuAudits((prev) => [{ ...entry, id: uid("ma"), created_at: Date.now() }, ...prev]);
  }, []);

  // ---- Public storefront (visible before sign-in) ------------------------
  const storefrontStore = useMemo(() => {
    if (store) return store;
    if (selectedCanteenId) return stores.find((s) => s.id === selectedCanteenId) ?? null;
    return availableCanteens[0] ?? stores[0] ?? null;
  }, [store, stores, selectedCanteenId, availableCanteens]);
  const storefrontProducts = useMemo(
    () => storefrontStore ? products.filter((p) => p.store_id === storefrontStore.id) : [],
    [products, storefrontStore],
  );
  const cartTotal = useMemo(() => cart.reduce((s, c) => s + c.product.price * c.qty, 0), [cart]);


  /** Each credit note gets its own number for the day: one more than the credit notes already issued today. */
  const creditNoteNo = () => {
    const prefix = `CN-${todayKey()}-`;
    return `${prefix}${pad(orders.filter((o) => o.is_reversal && (o.receipt_no ?? "").startsWith(prefix)).length + 1)}`;
  };
  /**
   * Writes a customer return: the credit note, the money out of the account it came in on, and the notices.
   * One place for both ways in (a cashier with a supervisor's PIN, and a waiting request that gets approved).
   */
  const writeReturn = (a: { original: Order; lines: ReturnLine[]; reason: string; held: boolean; cashier: { id: string; name: string }; shift_id?: string; approver?: { id: string; name: string }; credit_id?: string; request_id?: string; actor: { id: string; name: string } }): SaleResult => {
    if (!currentStoreId) return { ok: false, reason: "No store" };
    const costs = retailUnitCostMap(products.filter((p) => p.store_id === currentStoreId), purchases.filter((r) => r.store_id === currentStoreId));
    const note = creditNoteFor({ original: a.original, orders, lines: a.lines, reason: a.reason, held: a.held, unitCost: (id) => costs.get(id) ?? 0, id: a.credit_id ?? nextOrderId(), receipt_no: creditNoteNo(), now: Date.now(), shift_id: a.shift_id, cashier: a.cashier, approved_by: a.approver, request_id: a.request_id });
    if (!note) return { ok: false, reason: "Check the quantities to return" };
    const { credit, amount, why, mobile, anyHeld } = note;
    setOrders((prev) => [credit, ...prev.filter((o) => o.id !== credit.id)]);
    adjustAccount(accountForReceipt(mobile ? "mobile" : "cash", a.original.pay_channel), -amount);
    const tail = a.approver ? ` · approved by ${a.approver.name}` : "";
    for (const manager of scopedProfiles.filter((p) => p.role === "staff" && !p.disabled && p.id !== a.approver?.id && p.id !== a.actor.id && canApproveRefund(p.staff_role))) {
      if (a.cashier.id !== manager.id && (currentUser?.staff_role === "cashier" || a.request_id)) pushNotification({ store_id: currentStoreId, user_id: manager.id, kind: "info", title: "Customer return", body: `${a.cashier.name} refunded TZS ${amount.toLocaleString()} on ${a.original.receipt_no ?? a.original.id}: ${why}${tail}` });
    }
    if (anyHeld) for (const person of scopedProfiles.filter((p) => p.role === "staff" && !p.disabled && p.id !== a.actor.id && (p.staff_role === "grn_manager" || canApproveRefund(p.staff_role)))) pushNotification({ store_id: currentStoreId, user_id: person.id, kind: "info", title: "Returned goods to inspect", body: `${note.heldItems.map((i) => `${-i.qty} × ${i.name}`).join(", ")} · ${why} · ${credit.receipt_no}` });
    return { ok: true, order: credit };
  };
  /** Why a sale cannot be returned item by item (null when it can). */
  const returnBlocked = (original: Order | undefined): string | null => {
    if (!original || !currentStoreId || !isRetail(store?.business_type) || original.reversed || original.is_reversal || original.payment_status !== "paid") return "This sale cannot be returned";
    if (original.staff_debtor_id || (original.wallet_paid ?? 0) > 0 || (original.change_saved ?? 0) > 0 || (original.debt_added ?? 0) > 0) return "Wallet or credit sale: use the full Refund";
    return null;
  };
  /** Who is deciding a waiting return: a supervisor or the owner who is logged in, otherwise whoever's PIN was typed. A reason text when it is nobody. */
  const decideBy = (pin?: string): { id: string; name: string } | string => {
    if (currentUser && canApproveRefund(currentUser.staff_role)) return { id: currentUser.id, name: currentUser.full_name };
    if (!pin?.trim()) return "Type the PIN of a supervisor or the owner";
    const who = approverByPin(profiles, currentStoreId ?? "", pin, (p, typed) => secretMatches(p.staff_pin, typed, p.id, "staff_pin"));
    return who ? { id: who.id, name: who.full_name } : WRONG_PIN;
  };
  const nextReceiptNo = () => {
    const day = todayKey();
    // Skip numbers another device already used today (the counter itself is per device).
    const used = orders.map((o) => o.receipt_no);
    let no = "";
    setReceiptSeq((prev) => {
      const next = nextReceiptSeq(prev, day, used);
      no = `R-${day}-${pad(next.n)}`;
      return next;
    });
    return no || `R-${day}-${pad(nextReceiptSeq(receiptSeq, day, used).n)}`;
  };

  /** Resolve the waiter credited with a table-service order (feature-flagged). */
  const attributionFor = useCallback((table_no?: string) => {
    if (!table_no || !currentStoreId) return null;
    const s2 = stores.find((x) => x.id === currentStoreId);
    if (isRetail(s2?.business_type) || (!s2?.enable_waiter_tables && !hasTableService(s2?.business_type))) return null;
    const t = tableAssignments.find((x) => x.store_id === currentStoreId && x.table_no.toLowerCase() === table_no.trim().toLowerCase());
    return t ?? null;
  }, [tableAssignments, currentStoreId, stores]);

  /** Waiter credited on a sale: an explicit pick (cashier selector / saved bill) wins over the table assignment. */
  const waiterFor = useCallback((table_no?: string, waiterId?: string) => {
    const picked = waiterId ? profiles.find((p) => p.id === waiterId && p.role === "staff") : null;
    if (picked) return { waiter_id: picked.id, waiter_name: picked.full_name };
    const t = attributionFor(table_no);
    return { waiter_id: t?.waiter_id, waiter_name: t?.waiter_name };
  }, [profiles, attributionFor]);

  const scanGrants = useRef(new Map<string, ScanGrant>());
  const taxCodeById = useMemo(() => new Map(products.filter((p) => p.tax_code).map((p) => [p.id, p.tax_code as TaxCode])), [products]);
  const taxCodeOf = useCallback((id: string) => taxCodeById.get(id), [taxCodeById]);

  const _executePosSale = useCallback((customerId: string, items: OrderItem[], cashPortion: number, tender: "cash" | "mobile", reference?: string, table_no?: string, kitchen_note?: string, prepare = false, waiterId?: string, allowDebt = false, replay?: ReplayOptions): SaleResult => {
    if (!currentStoreId) return { ok: false, reason: "No store context" };
    // A sale that already happened (rung offline) is not asked for permission again by whoever presses Send.
    if (!replay && !can("pos.wallet") && !(can("pos.wallet_qr") && validScanGrant(scanGrants.current.get(customerId), customerId, currentUser?.id ?? "", currentStoreId, Date.now()))) return { ok: false, reason: "Scan the customer QR and authorize this payment first" };
    if (!currentStoreId) return { ok: false, reason: "No store context" };
    if (!items.length || items.some((i) => !Number.isFinite(i.qty) || i.qty <= 0 || !Number.isFinite(i.price) || i.price < 0)) return { ok: false, reason: "Invalid basket" };
    const tax = saleTax(items, store, taxCodeOf);
    items = tax.lines;
    const total = tax.total;
    if (total <= 0) return { ok: false, reason: "Invalid basket" };
    // Cross-canteen: any customer can be served at any canteen. Their wallet at THIS
    // canteen must cover the wallet portion (per-canteen balance).
    const cust = profiles.find((p) => p.id === customerId && p.role === "customer");
    if (!cust) return { ok: false, reason: "Customer not found" };
    const custWallet = walletFor(cust, currentStoreId);
    const limit = Math.max(0, stores.find((s) => s.id === currentStoreId)?.customer_debt_limit ?? 0);
    const settlement = walletSettlement(custWallet, total, cashPortion, limit, allowDebt);
    if (!settlement.ok) return settlement;
    const cashPart = settlement.received;
    const walletPart = settlement.walletPaid;
    const walletCharge = settlement.walletCharge;
    let stockShort = false;
    if (isRetail(store?.business_type)) {
      const quantities = new Map<string, number>();
      for (const i of items) quantities.set(i.product_id, (quantities.get(i.product_id) ?? 0) + i.qty);
      for (const [productId, qty] of quantities) {
        const p = products.find((p) => p.id === productId && p.store_id === currentStoreId && !p.archived_at);
        if (!p || qty > retailStock(p, purchases.filter((r) => r.store_id === currentStoreId), orders.filter((o) => o.store_id === currentStoreId), restockedHere)) {
          // Goods already left the shop: record the sale and let the stock figure show the gap, instead of refusing it forever.
          if (!replay) return { ok: false, reason: "Not enough product stock" };
          stockShort = true;
        }
      }
      prepare = false;
    }
    const cost_amount = isRetail(store?.business_type) ? Math.round(items.reduce((n, i) => { const p = products.find((p) => p.id === i.product_id); return n + (p ? retailUnitCost(p, purchases.filter((r) => r.store_id === currentStoreId)) * i.qty : 0); }, 0)) : undefined;
    const id = nextOrderId();
    const receipt_no = nextReceiptNo();
    const loyalty = loyaltyReward(total, store?.loyalty_percentage ?? 1, settlement.balanceAfter);
    const order: Order = {
      id, cost_amount, store_id: currentStoreId, customer_id: cust.id, customer_name: cust.full_name, items,
      total_amount: total, ...orderTaxFields(tax), status: prepare ? "new" : "completed", kitchen_note: kitchen_note?.trim() || undefined, delivery_type: "pickup", payment_status: "paid",
      created_at: replay?.at ?? Date.now(), receipt_no, queue_id: replay?.queue_id, stock_short: stockShort || undefined, cash_paid: cashPart, wallet_paid: walletPart, wallet_charge: walletCharge, debt_added: settlement.debtAdded, wallet_balance_after: settlement.balanceAfter + loyalty, loyalty_earned: loyalty, cash_delta: tender === "cash" ? cashPart : 0, bank_delta: tender === "mobile" ? cashPart : 0,
      tender: cashPart > 0 ? tender : undefined, reference: cashPart > 0 && tender === "mobile" ? reference : undefined,
      cashier_id: replay?.cashier_id ?? currentUser?.id, cashier_name: replay?.cashier_name ?? currentUser?.full_name, shift_id: activeShift?.id,
      table_no: table_no?.trim() || undefined,
      ...waiterFor(table_no, waiterId),
    };
    scanGrants.current.delete(customerId);
    setOrders((prev) => [order, ...prev]);
    consumePlates(items, currentStoreId, id);
    setWallet(cust.id, currentStoreId, -walletCharge + loyalty);
    setTransactions((prev) => {
      const tx: Transaction[] = [];
      if (walletCharge > 0) tx.push({ id: uid("t"), store_id: currentStoreId, customer_id: cust.id, order_id: id, type: "deduction", balance_before: custWallet, amount: walletCharge, description: `POS ${receipt_no}`, created_at: Date.now() });
      if (loyalty > 0) tx.push({ id: uid("tl"), store_id: currentStoreId, customer_id: cust.id, order_id: id, type: "topup", balance_before: settlement.balanceAfter, amount: loyalty, description: `Loyalty reward (${receipt_no})`, created_at: Date.now() + 1 });
      return [...tx, ...prev];
    });
    if (cashPart > 0) adjustAccount(accountForReceipt(tender), cashPart);
    const post = { ...cust, wallet_balance: custWallet - walletCharge + loyalty, store_id: currentStoreId };
    pushNudgeIfLow(post);
    return { ok: true, order };
  }, [can, profiles, currentUser, activeShift, pushNudgeIfLow, currentStoreId, adjustBank, adjustCash, adjustAccount, setWallet, consumePlates, attributionFor, waiterFor, stores, products, purchases, orders, store, taxCodeOf, restockedHere]);


  const _executeCashSale = useCallback((items: OrderItem[], cashReceived: number, customerName: string, tender: "cash" | "mobile", reference?: string, table_no?: string, kitchen_note?: string, prepare = false, waiterId?: string, changeCustomer?: { phone: string; name?: string }, replay?: ReplayOptions, channel?: string): SaleResult => {
    if (!replay && !can("pos.sell")) return { ok: false, reason: "Not allowed to sell" };
    if (!currentStoreId) return { ok: false, reason: "No store context" };
    if (!items.length || items.some((i) => !Number.isFinite(i.price) || i.price < 0 || !Number.isFinite(i.qty) || i.qty <= 0)) return { ok: false, reason: "Invalid basket" };
    const tax = saleTax(items, store, taxCodeOf);
    items = tax.lines;
    const total = tax.total;
    // The change was already handed out: do not refuse the sale because the drawer figure is short today.
    const settlement = cashSettlement(total, cashReceived, tender, !!changeCustomer, replay ? Number.MAX_SAFE_INTEGER : cash);
    if (!settlement.ok) return settlement;
    let changeProfile: Profile | undefined;
    if (settlement.changeSaved > 0 && changeCustomer) {
      if (!can("customers.topup")) return { ok: false, reason: "Ask a cashier to save customer change" };
      const phone = changeCustomer.phone.trim();
      if (!/^\+?\d[\d\s-]{7,16}\d$/.test(phone)) return { ok: false, reason: "Enter a valid customer phone number" };
      const canonical = (v: string) => v.replace(/\D/g, "").replace(/^0/, "255");
      const existing = profiles.find((p) => canonical(p.phone) === canonical(phone));
      if (existing && (existing.role !== "customer" || existing.disabled)) return { ok: false, reason: "This phone cannot receive customer change" };
      changeProfile = existing ?? { id: uid("u"), full_name: changeCustomer.name?.trim() || phone, phone, password: defaultPasswordFor(phone), default_password: defaultPasswordFor(phone), must_change_password: true, wallet_balance: 0, wallet_anchors: { [orgIdOfId(currentStoreId) ?? currentStoreId]: { balance: 0, transaction_ids: [] } }, wallets: { [orgIdOfId(currentStoreId) ?? currentStoreId]: 0 }, role: "customer", store_id: currentStoreId, created_at: Date.now() };
    }
    let stockShort = false;
    if (isRetail(store?.business_type)) {
      const quantities = new Map<string, number>();
      for (const i of items) quantities.set(i.product_id, (quantities.get(i.product_id) ?? 0) + i.qty);
      for (const [productId, qty] of quantities) {
        const p = products.find((p) => p.id === productId && p.store_id === currentStoreId && !p.archived_at);
        if (!p || qty > retailStock(p, purchases.filter((r) => r.store_id === currentStoreId), orders.filter((o) => o.store_id === currentStoreId), restockedHere)) {
          // Goods already left the shop: record the sale and let the stock figure show the gap, instead of refusing it forever.
          if (!replay) return { ok: false, reason: "Not enough product stock" };
          stockShort = true;
        }
      }
      prepare = false;
    }
    const cost_amount = isRetail(store?.business_type) ? Math.round(items.reduce((n, i) => { const p = products.find((p) => p.id === i.product_id); return n + (p ? retailUnitCost(p, purchases.filter((r) => r.store_id === currentStoreId)) * i.qty : 0); }, 0)) : undefined;
    const id = nextOrderId();
    const receipt_no = nextReceiptNo();
    const order: Order = {
      id, cost_amount, store_id: currentStoreId, customer_id: changeProfile?.id ?? "walkin", customer_name: changeProfile?.full_name ?? customerName, items,
      total_amount: total, ...orderTaxFields(tax), status: prepare ? "new" : "completed", kitchen_note: kitchen_note?.trim() || undefined, delivery_type: "pickup", payment_status: "paid",
      created_at: replay?.at ?? Date.now(), receipt_no, queue_id: replay?.queue_id, stock_short: stockShort || undefined, cash_paid: total, wallet_paid: 0, tender, amount_received: settlement.received, change_returned: settlement.changeReturned, change_saved: settlement.changeSaved, change_debt_settled: changeProfile ? Math.min(settlement.changeSaved, Math.max(0, -walletFor(changeProfile, currentStoreId))) : 0, cash_delta: settlement.cashDelta, bank_delta: settlement.bankDelta, wallet_balance_after: changeProfile ? walletFor(changeProfile, currentStoreId) + settlement.changeSaved : undefined,
      reference: tender === "mobile" ? reference : undefined,
      cashier_id: replay?.cashier_id ?? currentUser?.id, cashier_name: replay?.cashier_name ?? currentUser?.full_name, shift_id: activeShift?.id,
      table_no: table_no?.trim() || undefined,
      ...waiterFor(table_no, waiterId),
    };
    setOrders((prev) => [order, ...prev]);
    consumePlates(items, currentStoreId, id);
    // Mobile money lands in the network the cashier chose; change handed back from the drawer leaves cash.
    adjustAccount(accountForReceipt("mobile", channel), settlement.bankDelta);
    adjustCash((c) => c + settlement.cashDelta);
    if (changeProfile && settlement.changeSaved > 0) {
      const target = changeProfile;
      if (!profiles.some((p) => p.id === target.id)) {
        setProfiles((prev) => [...prev, target]);
        void savePassword({ data: { targetId: target.id, password: target.password, mustChange: true, newCustomer: { id: target.id, full_name: target.full_name, phone: target.phone, store_id: currentStoreId } } }).catch(() => {});
      }
      setWallet(target.id, currentStoreId, settlement.changeSaved);
      setTransactions((prev) => [{ id: uid("change"), store_id: currentStoreId, customer_id: target.id, order_id: id, type: "topup", balance_before: walletFor(target, currentStoreId), amount: settlement.changeSaved, description: `Change saved · ${receipt_no}`, created_at: Date.now(), tender, by_name: currentUser?.full_name }, ...prev]);
    }
    return { ok: true, order };
  }, [can, currentUser, activeShift, currentStoreId, adjustBank, adjustCash, adjustAccount, consumePlates, attributionFor, waiterFor, profiles, setWallet, cash, orgIdOfId, products, purchases, orders, store, taxCodeOf, restockedHere]);

  // Stock lookups are built once per data change so screens with thousands of items read them instantly.
  const retailMode = isRetail(store?.business_type);
  const returnCasesHere = useMemo(() => buildReturnCases(scopedOrders), [scopedOrders]);
  const retailStockById = useMemo(() => retailMode && currentStoreId ? retailStockMap(products.filter((p) => p.store_id === currentStoreId), scopedPurchases, scopedOrders, restockedHere) : null, [retailMode, currentStoreId, products, scopedPurchases, scopedOrders, restockedHere]);
  const batchPlatesById = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of scopedBatches) m.set(b.product_id, (m.get(b.product_id) ?? 0) + b.plates_remaining);
    return m;
  }, [scopedBatches]);
  const potTotalsNow = useMemo(() => currentStoreId ? potTotals(cookedCommodityBatches, cookedCommodityUsages, currentStoreId) : null, [cookedCommodityBatches, cookedCommodityUsages, currentStoreId]);

  // ---- Per-store finance records (Dashboard, several-stores view) --------------------------------------------
  const branchMemo = useRef(createMemo()).current;
  const branchData = useCallback((storeId: string | null): BranchData | null => {
    if (!storeId || !rawUser || rawUser.role !== "staff") return null;
    const st = stores.find((x) => x.id === storeId);
    if (!st) return null;
    if (storeId !== currentStoreId) {
      const rank = roleRank[roleAt(rawUser, storeId) ?? "kitchen"];
      if (!roleAt(rawUser, storeId) || rank < roleRank.supervisor) return null;
    }
    const k = (f: string) => `${storeId}:${f}`;
    const orgId = orgIdOf(st);
    const siblings = new Set(canteensInOrg(orgId).map((c) => c.id));
    const treasury = treasuries[storeId] ?? { cash: 0, bank: 0 };
    const storeOrders = branchMemo(k("orders"), [orders], () => orders.filter((o) => o.store_id === storeId));
    const out: BranchData = {
      store: st, orgId, orders: storeOrders,
      purchases: branchMemo(k("purchases"), [purchases], () => purchases.filter((x) => x.store_id === storeId)),
      expenses: branchMemo(k("expenses"), [expenses], () => expenses.filter((x) => x.store_id === storeId)),
      products: branchMemo(k("products"), [products], () => products.filter((x) => x.store_id === storeId && !x.archived_at)),
      rawMaterials: branchMemo(k("raw"), [rawMaterials], () => rawMaterials.filter((x) => x.store_id === storeId)),
      batches: branchMemo(k("batches"), [batches], () => batches.filter((x) => x.store_id === storeId)),
      cookedCommodityBatches: branchMemo(k("cpb"), [cookedCommodityBatches], () => cookedCommodityBatches.filter((x) => x.store_id === storeId)),
      cookedCommodityUsages: branchMemo(k("cpu"), [cookedCommodityUsages], () => cookedCommodityUsages.filter((x) => x.store_id === storeId)),
      vendorPayments: branchMemo(k("vpay"), [vendorPayments], () => vendorPayments.filter((x) => x.store_id === storeId)),
      fundTransfers: branchMemo(k("xfer"), [fundTransfers], () => fundTransfers.filter((x) => x.store_id === storeId)),
      transactions: branchMemo(k("tx"), [transactions], () => transactions.filter((x) => x.store_id === storeId)),
      shifts: branchMemo(k("shifts"), [shifts], () => shifts.filter((x) => x.store_id === storeId)),
      staffDebtPayments: branchMemo(k("debtpay"), [staffDebtPayments], () => staffDebtPayments.filter((x) => x.store_id === storeId)),
      returnRecords: branchMemo(k("retrec"), [returnRecords], () => returnRecords.filter((x) => x.store_id === storeId)),
      lossClears: branchMemo(k("lossclr"), [lossClears], () => lossClears.filter((x) => x.store_id === storeId)),
      cash: treasury.cash, bank: bankAndMobile(treasury),
      customers: branchMemo(k("customers"), [profiles, transactions, stores], () => profiles
        .filter((p) => p.role === "customer" && (siblings.has(p.store_id ?? "") || p.store_id === orgId))
        .map((p) => ({ ...p, wallet_balance: walletFor(p, storeId) }))),
      receivableOrders: branchMemo(k("ar"), [storeOrders], () => storeOrders
        .filter((o) => o.payment_status === "unpaid" && !o.closed_out && !o.is_reversal)
        .map((o) => ({ ...o, outstanding: Math.max(0, o.total_amount - (o.amount_paid ?? 0)) }))),
      openBills: branchMemo(k("tabs"), [openBills], () => openBills.filter((b) => b.store_id === storeId && b.status === "open")),
      payLater: branchMemo(k("paylater"), [payLaterRequests], () => payLaterRequests.filter((r) => r.store_id === storeId)),
      riderHandovers: branchMemo(k("riders"), [riderHandovers], () => riderHandovers.filter((h) => h.store_id === storeId)),
    };
    // Same object while nothing in it changed, so results cached on it stay valid.
    return branchMemo(k("obj"), Object.values(out), () => out);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawUser, stores, currentStoreId, treasuries, orders, purchases, expenses, products, rawMaterials, batches, cookedCommodityBatches, cookedCommodityUsages, vendorPayments, fundTransfers, transactions, shifts, staffDebtPayments, returnRecords, lossClears, profiles, openBills, payLaterRequests, riderHandovers]);

  /** Wastage lines saved together as one numbered sheet. Reads the same state the memoised actions below depend on. */
  const recordWaste = (lines: { productId: string; qty: number; reason: string }[]): Ok<{ id: string; no: number }> | Fail => {
    if (!currentStoreId || !currentUser || !can("grn.receive")) return { ok: false, reason: "Not allowed to record wastage" };
    const mine = products.filter((p) => p.store_id === currentStoreId);
    const bought = purchases.filter((p) => p.store_id === currentStoreId);
    const stock = retailStockMap(mine, bought, orders.filter((o) => o.store_id === currentStoreId), restockedHere);
    const built = buildWasteRows({ lines, products: mine, purchases: bought, stock, storeId: currentStoreId, by: currentUser.full_name, now: Date.now(), newId: () => crypto.randomUUID() });
    if (!built.ok) return built;
    setPurchases((prev) => [...(built.rows as Purchase[]), ...prev]);
    return { ok: true, value: { id: built.id, no: built.no } };
  };

  const value: Ctx = useMemo(() => ({
    currentUser, sessionReady, profiles: scopedProfiles.map((p) => p.role === "customer" ? { ...p, wallet_balance: walletFor(p, currentStoreId) } : p), allProfiles: profiles, products: scopedProducts, archivedProducts,
    adminData: {
      orders, transactions, tickets, topUpRequests, purchases, expenses,
      wastage, shifts, customDishRequests, notifications, treasuries,
    },
    orders: scopedOrders, transactions: scopedTx, cart,
    rawMaterials: scopedRaw, batches: scopedBatches,
    cookedPotRecipes: cookedPotRecipes.filter((r) => r.store_id === currentStoreId),
    rawStockMovements: rawStockMovements.filter((r) => r.store_id === currentStoreId),
    cookedCommodityBatches: currentStoreId ? cookedCommodityBatches.filter((b) => b.store_id === currentStoreId) : [],
    menuPortionMappings: currentStoreId ? menuPortionMappings.filter((m) => m.store_id === currentStoreId) : [],
    cookedCommodityUsages: currentStoreId ? cookedCommodityUsages.filter((u) => u.store_id === currentStoreId) : [],
    wastage: scopedWaste,
    purchases: scopedPurchases, expenses: scopedExpenses, cash, bank,
    vendors: currentStoreId ? vendors.filter((v) => v.store_id === currentStoreId).sort((a, b) => a.name.localeCompare(b.name)) : [],
    vendorPayments: currentStoreId ? vendorPayments.filter((v) => v.store_id === currentStoreId).sort((a, b) => b.created_at - a.created_at) : [],
    goodsReceipts: currentStoreId ? goodsReceipts.filter((g) => g.store_id === currentStoreId).sort((a, b) => b.updated_at - a.updated_at) : [],
    saveVendor({ id, name, phone, terms_days }) {
      const clean = name.trim();
      if (!currentStoreId || !clean) return null;
      const now = Date.now();
      const existing = id ? vendors.find((v) => v.id === id && v.store_id === currentStoreId) : undefined;
      const v: Vendor = {
        id: existing?.id ?? crypto.randomUUID(), store_id: currentStoreId, name: clean, phone: phone?.trim() || undefined,
        terms_days: Math.max(0, Math.round(terms_days || 0)), created_at: existing?.created_at ?? now, updated_at: now,
      };
      setVendors((prev) => [v, ...prev.filter((x) => x.id !== v.id)]);
      return v;
    },
    payVendorBill({ purchase_id, amount, method, reference }) {
      if (!currentStoreId) return { ok: false, reason: "No store selected" };
      const bill = purchases.find((p) => p.id === purchase_id && p.store_id === currentStoreId);
      if (!bill || !bill.on_credit) return { ok: false, reason: "Supplier bill not found" };
      const amt = Math.round(amount);
      const mine = vendorPayments.filter((v) => v.store_id === currentStoreId);
      const credits = purchases.filter((p) => p.store_id === currentStoreId);
      if (!validPayment(bill, mine, amt, credits)) return { ok: false, reason: `Enter an amount up to ${formatTZS(billBalance(bill, mine, credits))}` };
      if (!isAccountId(method)) return { ok: false, reason: "Choose where the money comes from" };
      const lack = shortfall(treasuries[currentStoreId], method, amt);
      if (lack) return { ok: false, reason: lack };
      setVendorPayments((prev) => [{
        id: crypto.randomUUID(), store_id: currentStoreId, vendor_id: bill.vendor_id ?? "", purchase_id, amount: amt, method: methodOf(method), account: method,
        reference: reference?.trim() || undefined, paid_by_name: currentUser?.full_name, created_at: Date.now(), shift_id: activeShift?.id,
      }, ...prev]);
      adjustAccount(method, -amt);
      return { ok: true };
    },
    shifts: scopedShifts, activeShift, pendingSales: scopedPending, setAsideSales: scopedAside, smsLogs: scopedSms,
    isOnline, sync, LOW_BALANCE_THRESHOLD, topUpRequests: scopedRequests, store, stores, currentStoreId, hasOwner,
    selectedCanteenId, availableCanteens, canteenGroups, activeOrgId: orgOfCurrent,
    setSelectedCanteen(storeId) {
      if (!stores.some((s) => s.id === storeId)) return;
      setSelectedCanteenId((prev) => {
        if (prev !== storeId) setCart([]);
        return storeId;
      });
    },

    notifications: scopedNotifs,
    unreadNotifications: (userId) => scopedNotifs.filter((n) => n.user_id === userId && !n.read),
    markNotificationsRead(userId) { setNotifications((prev) => prev.map((n) => n.user_id === userId ? { ...n, read: true } : n)); },
    dismissNotification(id) { setNotifications((prev) => prev.filter((n) => n.id !== id)); },
    can, hasStaffRole,
    completeSetup({ store: s, owner, opening_cash = 0, opening_bank = 0, canonicalIds, starter }) {
      if (!s.name.trim() || !s.contact_phone.trim()) return { ok: false, reason: "Store name and contact phone are required" };
      if (!owner.full_name.trim() || !owner.phone.trim() || !owner.password) return { ok: false, reason: "All owner fields are required" };
      if (!/^\d{4,6}$/.test(owner.staff_pin ?? "")) return { ok: false, reason: "Staff PIN must be 4–6 digits" };
      if (opening_cash < 0 || opening_bank < 0) return { ok: false, reason: "Opening balances cannot be negative" };
      if (!canonicalIds && profiles.some((p) => normPhone(p.phone) === normPhone(owner.phone))) return { ok: false, reason: "That owner phone is already registered. Sign in instead." };
      const dup = duplicateStoreReason(stores, s);
      if (dup && !canonicalIds) return { ok: false, reason: dup };

      const now = Date.now();
      const trialDays = 14;
      const storeId = canonicalIds?.storeId ?? uid("s");
      const ownerId = canonicalIds?.ownerId ?? uid("u");
      const newStore: Store = {
        id: storeId, ...s, owner_user_id: ownerId, name: s.name.trim(), created_at: now,
        subscription: { plan: "trial", started_at: now, expires_at: now + trialDays * 86400000, status: "active", monthly_price: 0 },
      };
      const ownerProfile: Profile = {
        id: ownerId, full_name: owner.full_name.trim(), phone: owner.phone.trim(),
        password: owner.password, wallet_balance: 0, role: "staff", staff_role: "owner",
        staff_pin: owner.staff_pin, created_at: now, store_id: storeId,
        memberships: [{ store_id: storeId, staff_role: "owner" }],
      };
      // New stores start empty — no seeded products, raw materials, customers, or transactions.
      setStores((prev) => prev.some((s) => s.id === storeId) ? prev : [...prev, newStore]);
      setProfiles((prev) => prev.some((p) => p.id === ownerId) ? prev : [...prev, ownerProfile]);

      setTreasuries((prev) => ({ [storeId]: { cash: opening_cash, bank: opening_bank }, ...prev }));
      // Owner-chosen starter items only (never automatic); stock starts at 0 until a real purchase.
      if (starter?.raw.length) setRawMaterials((prev) => prev.some((r) => r.store_id === storeId) ? prev : [...prev, ...starter.raw.map((r, i) => ({ ...r, id: `setup-raw-${storeId}-${i}`, store_id: storeId }))]);
      if (starter?.products.length) setProducts((prev) => prev.some((x) => x.store_id === storeId) ? prev : [...prev, ...starter.products.map((x, i) => ({ ...x, id: `setup-product-${storeId}-${i}`, store_id: storeId, updated_at: now }))]);
      setCurrentUserId(ownerProfile.id);
      return { ok: true };
    },
    myStores,
    myRoleAt: (storeId) => (rawUser ? roleAt(rawUser, storeId) : null),
    branchData,
    switchStore(storeId) {
      if (!rawUser || rawUser.role !== "staff") return { ok: false, reason: "Staff only" };
      const target = stores.find((s) => s.id === storeId);
      if (!target) return { ok: false, reason: "Store not found" };
      const role = roleAt(rawUser, storeId);
      if (!role) return { ok: false, reason: "You are not a member of that store" };
      setProfiles((prev) => prev.map((p) => p.id === rawUser.id ? { ...p, store_id: storeId, staff_role: role } : p));
      return { ok: true };
    },
    createStore({ store: s, plan = "starter", opening_cash = 0, opening_bank = 0 }) {
      if (!rawUser || rawUser.role !== "staff") return { ok: false, reason: "Staff only" };
      // Only someone who already owns at least one store can open another.
      if (!membershipsOf(rawUser).some((m) => m.staff_role === "owner")) {
        return { ok: false, reason: "Only a store owner can create another store" };
      }
      if (!s.name.trim() || !s.contact_phone.trim()) return { ok: false, reason: "Store name and contact phone are required" };
      if (opening_cash < 0 || opening_bank < 0) return { ok: false, reason: "Opening balances cannot be negative" };
      const dupStore = duplicateStoreReason(stores, s);
      if (dupStore) return { ok: false, reason: dupStore };
      const capReason = storeCreationReason(stores, rawUser.id);
      if (capReason) return { ok: false, reason: capReason };
      const account = ownerPackage(stores, rawUser.id);
      if (!account.billing) return { ok: false, reason: "No account package found" };

      const now = Date.now();
      const storeId = uid("s");
      // The free trial applies to the first store only — additional stores start
      // on a paid plan immediately, billed to the same owner account.
      const newStore: Store = {
        id: storeId, ...s, name: s.name.trim(), owner_user_id: rawUser.id, created_at: now,
        subscription: { ...account.billing.subscription },
      };
      setStores((prev) => [...prev, newStore]);
      setProfiles((prev) => prev.map((p) => p.id === rawUser.id
        ? { ...p, store_id: storeId, staff_role: "owner", memberships: [...membershipsOf(p), { store_id: storeId, staff_role: "owner" as StaffRole }] }
        : p));
      setTreasuries((prev) => ({ ...prev, [storeId]: { cash: opening_cash, bank: opening_bank } }));
      return { ok: true };
    },

    updateStore(patch) {
      if (!can("settings.manage") && !(can("settings.credit") && Object.keys(patch).every((k) => ["customer_debt_limit", "loyalty_percentage"].includes(k)))) return;
      if (!currentStoreId) return;
      if (patch.loyalty_percentage != null && (!Number.isFinite(patch.loyalty_percentage) || patch.loyalty_percentage < 0 || patch.loyalty_percentage > 100)) return;
      for (const k of ["retail_markup_percentage", "food_margin_percentage", "food_margin_floor_percentage"] as const) if (patch[k] != null && !validPercent(patch[k])) return;
      if (patch.customer_debt_limit != null && (!Number.isSafeInteger(patch.customer_debt_limit) || patch.customer_debt_limit < 0)) return;
      setStores((prev) => prev.map((s) => s.id === currentStoreId ? { ...s, ...patch, updated_at: Date.now(), name: (patch.name ?? s.name).trim() || s.name } : s));
    },
    addStaff({ full_name, phone, password, role, staff_pin, photo_url, section, shift_pattern, hired_at, emergency_contact }) {
      if (!can("team.view")) return { ok: false, reason: "Not allowed" };
      if (!currentStoreId) return { ok: false, reason: "No store context" };
      if (!businessFeatures(store?.business_type, store?.subscription.plan).staffPermissions) return { ok: false, reason: "Staff permissions require Growth. Upgrade in Settings; existing staff stay saved." };
      if (!canAssignStaffRole(role, can("team.manage_all"))) return { ok: false, reason: "Only the owner can add supervisors or owners" };
      const error = validateStaffInput({ full_name, phone, password, role, staff_pin });
      if (error) return { ok: false, reason: error };
      if (profiles.some((p) => p.phone === phone.trim())) return { ok: false, reason: "Phone already in use" };
      const p: Profile = {
        id: uid("u"), full_name: full_name.trim(), phone: phone.trim(), password,
        wallet_balance: 0, role: "staff", staff_role: role, photo_url, section, shift_pattern, hired_at, emergency_contact, staff_code: nextStaffCode(store?.name ?? "", role, profiles.map((x) => x.staff_code)), staff_pin: requiresStaffPin(role) ? staff_pin : undefined, created_at: Date.now(),
        store_id: currentStoreId,
        memberships: [{ store_id: currentStoreId, staff_role: role }],
      };

      setProfiles((prev) => [...prev, p]);
      return { ok: true };
    },
    addStaffRecord(staffId, input) {
      const target = profiles.find((p) => p.id === staffId && p.role === "staff");
      if (!currentUser || !currentStoreId || !target) return { ok: false, reason: "Staff not found" };
      const block = recordBlock({ id: currentUser.id, isSupervisor: hasStaffRole("supervisor"), isOwner: hasStaffRole("owner") }, { id: staffId, role: roleAt(target, currentStoreId) ?? target.staff_role ?? "cashier" });
      if (block) return { ok: false, reason: block };
      const text = input.text.trim();
      if (!text || text.length > 500 || !/^\d{4}-\d{2}-\d{2}$/.test(input.happened)) return { ok: false, reason: "Write what happened and its date" };
      const record: StaffRecord = { ...input, text, id: crypto.randomUUID(), store_id: currentStoreId, by_id: currentUser.id, by: currentUser.full_name, at: Date.now() };
      setProfiles((prev) => prev.map((p) => (p.id === staffId ? { ...p, records: [record, ...(p.records ?? [])], updated_at: Date.now() } : p)));
      return { ok: true };
    },
    updateStaffRecord(staffId, recordId, patch) {
      const target = profiles.find((p) => p.id === staffId);
      const record = target?.records?.find((r) => r.id === recordId && r.store_id === currentStoreId);
      if (!currentUser || !target || !record || record.closed_at || record.withdrawn) return { ok: false, reason: "This record can no longer be changed" };
      const block = recordBlock({ id: currentUser.id, isSupervisor: hasStaffRole("supervisor"), isOwner: hasStaffRole("owner") }, { id: staffId, role: roleAt(target, currentStoreId) ?? target.staff_role ?? "cashier" });
      if (block) return { ok: false, reason: block };
      if ((patch.outcome !== undefined || patch.withdrawn) && !hasStaffRole("owner")) return { ok: false, reason: "Only the owner can close or withdraw a record" };
      const change = { ...patch, ...(patch.outcome !== undefined ? { closed_at: Date.now() } : {}) };
      setProfiles((prev) => prev.map((p) => (p.id === staffId ? { ...p, records: p.records?.map((r) => (r.id === recordId ? { ...r, ...change } : r)), updated_at: Date.now() } : p)));
      return { ok: true };
    },
    updateStaff(id, patch) {
      if (!can("team.view")) return { ok: false, reason: "Not allowed" };
      const target = profiles.find((p) => p.id === id && (p.store_id === currentStoreId || (p.memberships ?? []).some((m) => m.store_id === currentStoreId)));
      if (!target || target.role !== "staff") return { ok: false, reason: "Staff not found" };
      const targetRole = roleAt(target, currentStoreId) ?? target.staff_role;
      if (patch.staff_role && !canAssignStaffRole(patch.staff_role, can("team.manage_all"))) return { ok: false, reason: "Only the owner can promote to supervisor or owner" };
      if (targetRole === "owner" && !can("team.manage_all")) return { ok: false, reason: "Only an owner can edit an owner" };
      if (patch.phone && profiles.some((p) => p.phone === patch.phone?.trim() && p.id !== id)) return { ok: false, reason: "Phone already in use" };
      setProfiles((prev) => prev.map((p) => {
        if (p.id !== id) return p;
        const nextRole = patch.staff_role ?? targetRole;
        const memberships = membershipsOf(p).map((m) => m.store_id === currentStoreId && nextRole ? { ...m, staff_role: nextRole } : m);
        return {
          ...p, full_name: patch.full_name?.trim() || p.full_name,
          phone: patch.phone?.trim() || p.phone,
          staff_role: p.store_id === currentStoreId ? (nextRole ?? p.staff_role) : p.staff_role,
          memberships,
          photo_url: patch.photo_url ?? p.photo_url,
          section: patch.section ?? p.section,
          shift_pattern: patch.shift_pattern ?? p.shift_pattern,
          hired_at: patch.hired_at ?? p.hired_at,
          emergency_contact: patch.emergency_contact ?? p.emergency_contact,
          staff_code: p.staff_code ?? patch.staff_code,
          updated_at: Date.now(),
          staff_pin: nextRole === "waiter" ? undefined : p.staff_pin,
        };
      }));
      return { ok: true };
    },
    disableStaff(id, disabled) {
      if (!can("team.view")) return { ok: false, reason: "Not allowed" };
      const target = profiles.find((p) => p.id === id && (p.store_id === currentStoreId || (p.memberships ?? []).some((m) => m.store_id === currentStoreId)));
      if (!target || target.role !== "staff") return { ok: false, reason: "Staff not found" };
      const targetRole = roleAt(target, currentStoreId) ?? target.staff_role;
      if (targetRole === "owner" && !can("team.manage_all")) return { ok: false, reason: "Only an owner can disable an owner" };
      if (target.id === currentUser?.id) return { ok: false, reason: "You cannot disable yourself" };
      if (disabled && targetRole === "owner") {
        const activeOwners = profiles.filter((p) => p.id !== id && !p.disabled && roleAt(p, currentStoreId) === "owner").length;
        if (activeOwners === 0) return { ok: false, reason: "At least one active owner is required" };
      }
      setProfiles((prev) => prev.map((p) => p.id === id ? { ...p, disabled } : p));
      return { ok: true };

    },
    resetStaffCredential(id, kind, value) {
      const target = profiles.find((p) => p.id === id);
      if (!target) return { ok: false, reason: "User not found" };
      const isSelf = currentUser?.id === id;
      if (!isSelf && !can("team.view")) return { ok: false, reason: "Not allowed" };
      if (!isSelf && target.staff_role === "owner" && !can("team.manage_all")) return { ok: false, reason: "Only an owner can reset an owner's credentials" };
      if (kind === "pin" && roleAt(target, currentStoreId) === "waiter") return { ok: false, reason: "Waiters do not use staff PINs" };
      if (kind === "pin" && !/^\d{4,6}$/.test(value)) return { ok: false, reason: "PIN must be 4–6 digits" };
      if (kind === "password" && value.length < 4) return { ok: false, reason: "Password must be at least 4 characters" };
      setProfiles((prev) => prev.map((p) => p.id === id ? (kind === "pin" ? { ...p, staff_pin: value } : { ...p, password: value }) : p));
      return { ok: true };
    },
    submitTopUpRequest({ amount, reference, note }) {
      if (!currentUser || currentUser.role !== "customer") return null;
      const sid = activeStoreId;
      if (!sid) return null;
      if (amount <= 0 || !reference.trim()) return null;
      const req: TopUpRequest = {
        id: `TR-${Date.now()}`, store_id: sid,

        customer_id: currentUser.id, customer_name: currentUser.full_name,
        customer_phone: currentUser.phone, amount, reference: reference.trim(), note,
        status: "pending", created_at: Date.now(),
      };
      setTopUpRequests((prev) => [req, ...prev]);
      // Alert every staff member of this canteen so a cashier confirms promptly.
      const staffIds = profiles.filter((p) => p.role === "staff" && p.store_id === sid).map((p) => p.id);
      if (staffIds.length) {
        const now = Date.now();
        setNotifications((prev) => [
          ...staffIds.map((uidStaff) => ({
            id: uid("n"), store_id: sid, user_id: uidStaff,
            title: "Top-up waiting for confirmation",
            body: `${currentUser.full_name} sent TZS ${amount.toLocaleString()} · ref ${req.reference}. Check it and credit the wallet.`,
            kind: "topup" as const, created_at: now, read: false,
          })),
          ...prev,
        ]);
      }
      return req;
    },
    async creditMobileTopUp() {
      // The server already wrote the credit when the payment was claimed; fetch it.
      if (!currentUser || currentUser.role !== "customer") return false;
      try { await sync.pullNow(); } catch { /* next check picks it up */ }
      return true;
    },
    settleGatewayTopUp(id, outcome, verifiedAmount) {
      const r = topUpRequests.find((x) => x.id === id);
      if (!r || r.status !== "pending" || !currentUser || currentUser.id !== r.customer_id) return false;
      if (outcome === "failed") {
        setTopUpRequests((prev) => prev.map((x) => x.id === id && x.status === "pending" && !x.assist_requested_at ? { ...x, status: "rejected", resolved_at: Date.now(), reject_reason: "No matching payment SMS within 10 minutes" } : x));
        return true;
      }
      const ref = `gw:${id}`;
      // Credit the amount the payment phone received, never what the customer typed.
      const amt = verifiedAmount && verifiedAmount > 0 ? Math.round(verifiedAmount) : r.amount;
      setTopUpRequests((prev) => prev.map((x) => x.id === id ? { ...x, status: "approved", amount: amt, resolved_at: Date.now() } : x));
      if (transactions.some((t) => t.reference === ref)) return true;
      setWallet(r.customer_id, r.store_id, amt);
      setTransactions((prev) => prev.some((t) => t.reference === ref) ? prev : [{ id: `gw-${id}`, store_id: r.store_id, customer_id: r.customer_id, type: "topup", amount: amt, description: `Lipa Namba top-up confirmed by BytePay (receipt ${r.reference})`, balance_before: walletFor(currentUser, r.store_id), tender: "mobile", created_at: Date.now(), reference: ref }, ...prev]);
      adjustAccount("mobile_other", amt, r.store_id);
      pushNotification({ store_id: r.store_id, user_id: r.customer_id, title: "Payment confirmed by BytePay", body: `Receipt ${r.reference} · TZS ${amt.toLocaleString()} added to your wallet.`, kind: "topup" });
      return true;
    },
    requestTopUpAssist(id) {
      const r = topUpRequests.find((x) => x.id === id);
      if (!r || r.status === "approved" || !currentUser || currentUser.id !== r.customer_id) return false;
      const now = Date.now();
      setTopUpRequests((prev) => prev.map((x) => x.id === id && x.status !== "approved" ? { ...x, status: "pending", assist_requested_at: now, reject_reason: undefined, resolved_at: undefined } : x));
      const staffIds = profiles.filter((p) => p.role === "staff" && p.store_id === r.store_id).map((p) => p.id);
      if (staffIds.length) setNotifications((prev) => [
        ...staffIds.map((sid) => ({ id: uid("n"), store_id: r.store_id, user_id: sid, title: "Customer needs top-up verification", body: `${r.customer_name} (${r.customer_phone}) · receipt ${r.reference} · TZS ${r.amount.toLocaleString()}. Verify manually on Top-ups.`, kind: "topup" as const, created_at: now, read: false })),
        ...prev,
      ]);
      return true;
    },
    rejectTopUpRequest(id, reason) {
      setTopUpRequests((prev) => prev.map((r) => r.id === id ? { ...r, status: "rejected", resolved_at: Date.now(), resolved_by: currentUser?.id, resolved_by_name: currentUser?.full_name, reject_reason: reason } : r));
    },
    serviceRate: (stores.find((st) => st.id === (activeStoreId ?? currentStoreId))?.service_rate ?? 5),
    deliveryFee: (stores.find((st) => st.id === (activeStoreId ?? currentStoreId))?.delivery_fee ?? 0),
    setWalletPin(currentPin, newPin) {
      if (!currentUser || currentUser.role !== "customer") return { ok: false, reason: "Customers only" };
      if (currentUser.staff_role === "waiter") return { ok: false, reason: "Waiters do not use staff PINs" };
      if (!/^\d{4,6}$/.test(newPin)) return { ok: false, reason: "Wallet PIN must be 4–6 digits" };
      if (currentUser.wallet_pin && !secretMatches(currentUser.wallet_pin, currentPin, currentUser.id, "wallet_pin")) return { ok: false, reason: "Current PIN is incorrect" };
      setProfiles((prev) => prev.map((p) => p.id === currentUser.id ? { ...p, wallet_pin: newPin } : p));
      return { ok: true };
    },
    scanWalletCustomer(qr) {
      if ((!can("pos.wallet") && !can("pos.wallet_qr")) || !currentUser || !currentStoreId) return null;
      const c = scopedProfiles.find((p) => p.role === "customer" && !p.disabled && p.id === qr.trim());
      if (!c) return null;
      scanGrants.current.set(c.id, { customerId: c.id, staffId: currentUser.id, storeId: currentStoreId, expiresAt: Date.now() + 120000, pinVerified: !c.wallet_pin });
      return { ...c, wallet_balance: walletFor(c, currentStoreId) };
    },
    verifyWalletPin(customerId, pin) {
      const c = profiles.find((p) => p.id === customerId);
      if (!c) return false;
      if (!c.wallet_pin) return true; // not set yet — no gate
      const valid = secretMatches(c.wallet_pin, pin, c.id, "wallet_pin");
      const grant = scanGrants.current.get(customerId);
      if (valid && grant) scanGrants.current.set(customerId, { ...grant, pinVerified: true });
      return valid;
    },
    setStaffPin(currentPin, newPin) {
      if (!currentUser || currentUser.role !== "staff") return { ok: false, reason: "Not staff" };
      if (currentUser.staff_role === "waiter") return { ok: false, reason: "Waiters do not use staff PINs" };
      if (!/^\d{4,6}$/.test(newPin)) return { ok: false, reason: "PIN must be 4–6 digits" };
      if (currentUser.staff_pin && !secretMatches(currentUser.staff_pin, currentPin, currentUser.id, "staff_pin")) return { ok: false, reason: "Current PIN is incorrect" };
      setProfiles((prev) => prev.map((p) => p.id === currentUser.id ? { ...p, staff_pin: newPin } : p));
      return { ok: true };
    },
    staffTopUp({ customerId, amount, tender, reference, pin, requestId }) {
      if (!currentUser || currentUser.role !== "staff") return { ok: false, reason: "Not signed in as staff" };
      if (!can("customers.topup")) return { ok: false, reason: "Not allowed" };
      if (!pin || (!secretMatches(currentUser.staff_pin, pin, currentUser.id, "staff_pin") && !secretMatches(currentUser.password, pin, currentUser.id, "password"))) return { ok: false, reason: "Incorrect password or PIN" };
      if (!currentStoreId || !Number.isSafeInteger(amount) || amount <= 0) return { ok: false, reason: "Enter a whole positive amount" };
      if (requestId && topUpRequests.find((r) => r.id === requestId)?.status !== "pending") return { ok: false, reason: "Top-up already processed" };
      if (tender === "mobile" && !reference?.trim()) return { ok: false, reason: "Mobile payment reference required" };
      const cust = profiles.find((p) => p.id === customerId && p.role === "customer");
      if (!cust) return { ok: false, reason: "Customer not found" };
      const desc = tender === "mobile" ? `Mobile top-up · ref ${reference}` : "Cash top-up at counter";
      setWallet(customerId, currentStoreId, amount);
      setTransactions((prev) => [{ id: uid("t"), store_id: currentStoreId, customer_id: customerId, type: "topup", amount, description: `${desc} · confirmed by ${currentUser.full_name}`, created_at: Date.now(), reference, tender, balance_before: walletFor(cust, currentStoreId), shift_id: activeShift?.id, by_name: currentUser.full_name }, ...prev]);
      adjustAccount(accountForReceipt(tender), amount);
      if (requestId) {
        setTopUpRequests((prev) => prev.map((r) => r.id === requestId ? { ...r, status: "approved", resolved_at: Date.now(), resolved_by: currentUser.id, resolved_by_name: currentUser.full_name } : r));
      }
      const prevBal = walletFor(cust, currentStoreId);
      pushNotification({
        store_id: currentStoreId, user_id: customerId,
        title: "Wallet topped up",
        body: `TZS ${amount.toLocaleString()} added by ${currentUser.full_name}. New balance for this store group: TZS ${(prevBal + amount).toLocaleString()}.`,
        kind: "topup",
      });
      return { ok: true };

    },
    async login(phone, password, onStage) {
      const started = Date.now();
      let result: Awaited<ReturnType<typeof loginUser>>;
      try {
        // A phone that has signed in here before only waits a short while for the server: on a weak connection it would
        // otherwise sit until the network itself gives up (often ~30 s) and only then open without internet.
        const wait = hasOfflineLogin(phone) ? SIGNIN_SERVER_WAIT_MS : FIRST_SIGNIN_SERVER_WAIT_MS;
        result = await withinTime(loginUser({ data: { phone, password } }), wait);
      } catch (error) {
        // No (usable) connection: allow someone who signed in on this device recently.
        const id = await offlineLogin(phone, password);
        const known = profiles.find((p) => p.id === id && !p.disabled);
        if (!known) { recordSignIn({ at: started, route: "failed", ms: Date.now() - started }); throw error instanceof SignInTimeout ? new Error("The server did not answer. Check your internet and try again.") : error; }
        recordSignIn({ at: started, route: error instanceof SignInTimeout ? "offline-after-timeout" : "offline", ms: Date.now() - started });
        setCurrentUserId(known.id);
        return known;
      }
      if (!result.ok) { forgetLogin(phone); return null; }
      saveSessionToken(result.token);
      void rememberLogin(phone, password, result.user.id);
      let u = profiles.find((p) => p.id === result.user.id);
      let pullMs: number | undefined;
      if (!u) {
        // Created on another device: fetch the latest records, then continue.
        onStage?.("downloading");
        const pullStart = Date.now();
        try { await sync.pullNow(); } catch { /* fall back below */ }
        pullMs = Date.now() - pullStart;
        u = { id: result.user.id, full_name: result.user.full_name, phone, password, wallet_balance: 0, role: result.user.role as Profile["role"], staff_role: (result.user.staff_role ?? undefined) as Profile["staff_role"], store_id: result.store_id ?? undefined, created_at: Date.now() } as Profile;
      }
      recordSignIn({ at: started, route: "online", ms: Date.now() - started, pull_ms: pullMs });
      if (u.disabled) return null;
      setCurrentUserId(u.id);
      setProfiles((prev) => prev.map((p) => p.id === u.id ? { ...p, last_login: Date.now() } : p));
      if (u.role === "customer") {
        // Prefer last-ordered canteen, else home store, else first active canteen.
        const lastOrder = orders.filter((o) => o.customer_id === u.id).sort((a, b) => b.created_at - a.created_at)[0];
        const pick = lastOrder?.store_id ?? u.store_id ?? stores.find((s) => s.subscription.status === "active")?.id ?? null;
        setSelectedCanteenId(pick);
      }
      return u;
    },

    signup(name, phone, password, store_id) {
      // `store_id` may be a canteen id or a store-group id — the wallet is keyed to the group.
      const target = stores.find((s) => s.id === store_id);
      const org = target ? orgIdOf(target) : (stores.some((s) => orgIdOf(s) === store_id) ? store_id : null);
      if (!org) return null;
      if (profiles.some((p) => p.phone === phone)) return null;
      const home = target?.id ?? stores.filter((s) => orgIdOf(s) === org).sort((a, b) => a.created_at - b.created_at)[0]?.id ?? org;
      const u: Profile = { id: uid("u"), full_name: name, phone, password, wallet_balance: 0, wallets: { [org]: 0 }, role: "customer", created_at: Date.now(), store_id: home };
      setProfiles((prev) => [...prev, u]);
      setCurrentUserId(u.id);
      setSelectedCanteenId(home);
      // Save the account in the database right away so it can sign in anywhere.
      void registerCustomer({ data: { id: u.id, full_name: name, phone, password, store_id: home } }).then((r) => { if (r && "token" in r) saveSessionToken(r.token); }).catch(() => {});
      return u;
    },


    logout() { saveSessionToken(null); void logoutSession(); setCurrentUserId(null); setSelectedCanteenId(null); setCart([]); },
    addToCart(p) {
      const shop = stores.find((s) => s.id === p.store_id);
      if (isRetail(shop?.business_type) && !storeFeatures(shop).onlineOrders) return;
      setCart((prev) => {
        const found = prev.find((c) => c.product.id === p.id);
        if (found) return prev.map((c) => c.product.id === p.id ? { ...c, qty: c.qty + 1 } : c);
        return [...prev, { product: p, qty: 1 }];
      });
    },
    setQty(id, qty) {
      setCart((prev) => qty <= 0 ? prev.filter((c) => c.product.id !== id) : prev.map((c) => c.product.id === id ? { ...c, qty } : c));
    },
    clearCart() { setCart([]); },
    async placeOrder(deliveryType, options) {
      if (!currentUser || currentUser.role !== "customer") return { ok: false, reason: "Sign in with a customer account to order" };
      const sid = activeStoreId;
      if (!sid || !cart.length) return { ok: false, reason: "Your basket is empty" };
      if (!isOnline) return { ok: false, reason: "Connect to the internet to place an order" };
      // The server prices the order and charges the wallet; the phone only shows the result.
      try {
        const r = await placeMenuOrderFn({ data: { store_id: sid, items: cart.map((c) => ({ product_id: c.product.id, qty: c.qty })), delivery_type: deliveryType, address: options?.address?.trim(), note: options?.note?.trim() } });
        if (!r.ok) return r;
        const order = r.order as unknown as Order;
        setCart([]);
        setOrders((prev) => prev.some((o) => o.id === order.id) ? prev : [order, ...prev]);
        void sync.pullNow().catch(() => {});
        pushNudgeIfLow({ ...currentUser, wallet_balance: Number(order.wallet_balance_after ?? 0), store_id: sid });
        return { ok: true, order };
      } catch (e) {
        return { ok: false, reason: e instanceof Error ? e.message : "Could not place the order. Check your internet and try again." };
      }
    },

    advanceOrder(id) {
      if (!can("pos.sell") && !can("kitchen.produce")) return { ok: false, reason: "Staff only" };
      const flow: Record<OrderStatus, OrderStatus> = { "new": "in-progress", "in-progress": "ready", "ready": "completed", "completed": "completed" };
      const current = orders.find((o) => o.id === id);
      if (current && current.status === "ready" && current.payment_status === "unpaid" && !current.closed_out && !current.room_stay_id) {
        const owing = Math.max(0, current.total_amount - (current.amount_paid ?? 0));
        return { ok: false, reason: `Collect ${formatTZS(owing)} on hand-over before completing this order` };
      }
      let becameCompleted = false;
      setOrders((prev) => prev.map((o) => {
        if (o.id !== id) return o;
        const next = flow[o.status];
        if (next === "completed" && o.status !== "completed") becameCompleted = true;
        return { ...o, status: next, updated_at: Date.now() };
      }));
      if (becameCompleted) {
        setCustomDishRequests((prev) => prev.map((r) => r.order_id === id && r.status === "in_kitchen"
          ? { ...r, status: "fulfilled", resolved_at: Date.now() } : r));
      }
      if (current?.status === "in-progress") {
        const waiterId = current.waiter_id ?? current.cashier_id;
        if (waiterId) pushNotification({ store_id: current.store_id, user_id: waiterId, kind: "order", title: "Order ready to serve", body: `${current.customer_name} · ${current.items.map((i) => `${i.qty}× ${i.name}`).join(", ")} · ${current.table_no ? `Table ${current.table_no}` : current.delivery_type}` });
      }
      // Notify the customer at every step — delivery orders get courier wording.
      const target = orders.find((o) => o.id === id);
      if (target && target.customer_id !== "walkin") {
        const next = flow[target.status];
        const isDelivery = target.delivery_type === "delivery";
        const copy: Partial<Record<OrderStatus, { title: string; body: string }>> = {
          "in-progress": { title: "Order accepted 👨‍🍳", body: `${target.receipt_no ?? target.id} is being prepared in the kitchen.` },
          "ready": isDelivery
            ? { title: "Out for delivery 🛵", body: `${target.receipt_no ?? target.id} has left the kitchen and is on its way to you.` }
            : { title: "Ready for pickup 🍽️", body: `${target.receipt_no ?? target.id} is ready at the counter.` },
          "completed": isDelivery
            ? { title: "Delivered ✅", body: `${target.receipt_no ?? target.id} was delivered. Enjoy your meal!` }
            : { title: "Order completed ✅", body: `${target.receipt_no ?? target.id} was handed over. Enjoy your meal!` },
        };
        const c = copy[next];
        if (c && next !== target.status) {
          pushNotification({ store_id: target.store_id, user_id: target.customer_id, kind: "order", title: c.title, body: c.body });
        }
      }
      return { ok: true };
    },
    topUp(customerId, amount, description = "Cash top-up at counter", tender = "cash", reference) {
      if (!can("customers.topup")) return;
      if (!currentStoreId || !Number.isSafeInteger(amount) || amount <= 0) return;
      const cust = profiles.find((p) => p.id === customerId && p.role === "customer");
      if (!cust) return;
      setWallet(customerId, currentStoreId, amount);
      const desc = tender === "mobile" && reference ? `${description} · ref ${reference}` : description;
      setTransactions((prev) => [{ id: uid("t"), store_id: currentStoreId, customer_id: customerId, type: "topup", amount, description: desc, created_at: Date.now(), reference, tender, balance_before: walletFor(cust, currentStoreId), shift_id: activeShift?.id, by_name: currentUser?.full_name }, ...prev]);
      adjustAccount(accountForReceipt(tender), amount);
    },

    posSale({ customerId, items, cashPortion = 0, tender = "cash", reference, table_no, kitchen_note, prepare, waiter_id, allowDebt }) {
      const blocked = shiftBlock();
      if (blocked) return blocked;
      return _executePosSale(customerId, items, cashPortion, tender, reference, table_no, kitchen_note, prepare, waiter_id, allowDebt);
    },
    posCashSale({ items, cashReceived, customerName = "Walk-in", tender = "cash", reference, table_no, kitchen_note, prepare, waiter_id, changeCustomer, channel }) {
      const blocked = shiftBlock();
      if (blocked) return blocked;
      const res = _executeCashSale(items, cashReceived, customerName || (tender === "mobile" ? "Mobile Money" : "Walk-in Cash"), tender, reference, table_no, kitchen_note, prepare, waiter_id, changeCustomer, undefined, channel);
      if (!res.ok || !channel) return res;
      setOrders((prev) => prev.map((o) => (o.id === res.order.id ? { ...o, pay_channel: channel } : o)));
      return { ok: true, order: { ...res.order, pay_channel: channel } };
    },
    setKitchenNote(orderId, note) {
      if (!can("pos.sell")) return { ok: false, reason: "Staff only" };
      const order = scopedOrders.find((o) => o.id === orderId);
      if (!order || order.status === "completed") return { ok: false, reason: "Order is not active" };
      setOrders((prev) => prev.map((o) => o.id === orderId ? { ...o, kitchen_note: note.trim(), updated_at: Date.now() } : o));
      return { ok: true };
    },
    requestRefund(orderId, reason) {
      if (!can("pos.sell") || !currentUser) return { ok: false, reason: "Staff only" };
      const order = scopedOrders.find((o) => o.id === orderId);
      if (!order || order.reversed || order.is_reversal || order.payment_status !== "paid") return { ok: false, reason: "This order cannot be refunded" };
      if (!reason.trim()) return { ok: false, reason: "Enter a refund reason" };
      if (order.refund_request?.status === "pending") return { ok: false, reason: "Already awaiting manager approval" };
      const now = Date.now();
      setOrders((prev) => prev.map((o) => o.id === orderId ? { ...o, updated_at: now, refund_request: { reason: reason.trim(), by_id: currentUser.id, by_name: currentUser.full_name, at: now, status: "pending" } } : o));
      for (const manager of scopedProfiles.filter((p) => p.role === "staff" && canApproveRefund(p.staff_role))) pushNotification({ store_id: order.store_id, user_id: manager.id, kind: "info", title: "Refund approval requested", body: `${currentUser.full_name} · ${order.receipt_no ?? order.id} · ${reason.trim()}` });
      return { ok: true };
    },
    reviewRefund(orderId, action, note) {
      if (!currentUser || currentUser.role !== "staff" || !canApproveRefund(currentUser.staff_role)) return { ok: false, reason: "Manager approval required" };
      const order = scopedOrders.find((o) => o.id === orderId);
      if (!order?.refund_request || order.refund_request.status !== "pending") return { ok: false, reason: "No pending refund request" };
      if (action === "approve") {
        const result = valueRef.current.reverseSale(orderId, order.refund_request.reason);
        if (!result.ok) return result;
      }
      const now = Date.now();
      setOrders((prev) => prev.map((o) => o.id === orderId && o.refund_request ? { ...o, updated_at: now, refund_request: { ...o.refund_request, status: action === "approve" ? "approved" : "rejected", reviewed_by: currentUser.full_name, reviewed_at: now, decision_note: note?.trim() } } : o));
      pushNotification({ store_id: order.store_id, user_id: order.refund_request.by_id, kind: "info", title: `Refund ${action === "approve" ? "approved" : "rejected"}`, body: `${order.receipt_no ?? order.id} · ${currentUser.full_name}${note ? ` · ${note}` : ""}` });
      return { ok: true };
    },
    returnWalletCredit(customerId, amount, pin) {
      if (!can("customers.topup") || !currentUser || !currentStoreId || !activeShift) return { ok: false, reason: "A cashier with an open shift is required" };
      if (!secretMatches(currentUser.staff_pin, pin, currentUser.id, "staff_pin")) return { ok: false, reason: "Incorrect staff PIN" };
      const customer = profiles.find((p) => p.id === customerId && p.role === "customer");
      if (!customer) return { ok: false, reason: "Customer not found" };
      const balance = walletFor(customer, currentStoreId);
      if (!validWalletPayout(balance, amount, cash)) return { ok: false, reason: "Amount exceeds customer credit or cash available" };
      setWallet(customerId, currentStoreId, -amount);
      adjustCash((c) => c - amount);
      setTransactions((prev) => [{ id: uid("payout"), store_id: currentStoreId, customer_id: customerId, type: "deduction", amount, description: `Customer change returned in cash · by ${currentUser.full_name}`, created_at: Date.now(), wallet_payout: true, tender: "cash", balance_before: balance, by_name: currentUser.full_name, shift_id: activeShift.id }, ...prev]);
      return { ok: true };
    },
    returnItems(orderId, lines, reason, held, approverPin) {
      if (!currentUser || currentUser.role !== "staff" || !["owner", "supervisor", "cashier"].includes(currentUser.staff_role ?? "")) return { ok: false, reason: "Only a cashier, supervisor or the owner can receive returns" };
      const original = orders.find((o) => o.id === orderId && o.store_id === currentStoreId);
      const blocked = returnBlocked(original);
      if (blocked || !original || !currentStoreId) return { ok: false, reason: blocked ?? "This sale cannot be returned" };
      if (lines.some((l) => !(l.reason ?? reason).trim())) return { ok: false, reason: "Choose the reason for each item" };
      // A cashier cannot give money back alone: a supervisor or the owner types their PIN, or the return waits for approval.
      let approver: { id: string; name: string } | undefined;
      if (returnNeedsApproval(currentUser.staff_role)) {
        if (!approverPin?.trim()) return { ok: false, reason: "A supervisor or the owner must approve this return with their PIN, or send it for approval" };
        const who = approverByPin(profiles, currentStoreId, approverPin, (p, pin) => secretMatches(p.staff_pin, pin, p.id, "staff_pin"));
        if (!who) return { ok: false, reason: WRONG_PIN };
        approver = { id: who.id, name: who.full_name };
      }
      return writeReturn({ original, lines, reason, held, cashier: { id: currentUser.id, name: currentUser.full_name }, shift_id: activeShift?.id, approver, actor: { id: currentUser.id, name: currentUser.full_name } });
    },
    requestReturn(orderId, lines) {
      if (!currentUser || currentUser.role !== "staff" || !currentStoreId) return { ok: false, reason: "Only staff can send a return" };
      if (!returnNeedsApproval(currentUser.staff_role)) return { ok: false, reason: "You can complete this return yourself" };
      if (!activeShift) return { ok: false, reason: "Open a shift first: the money comes out of your drawer" };
      const original = orders.find((o) => o.id === orderId && o.store_id === currentStoreId);
      const blocked = returnBlocked(original);
      if (blocked || !original) return { ok: false, reason: blocked ?? "This sale cannot be returned" };
      if (lines.some((l) => !(l.reason ?? "").trim())) return { ok: false, reason: "Choose the reason for each item" };
      const liveShifts = new Set(shifts.filter((x) => x.store_id === currentStoreId && !x.closed_at).map((x) => x.id));
      // A request whose shift has closed can no longer be paid out, so it does not block a new one on the same sale.
      if (pendingOnOrder(returnRequests.filter((r) => r.store_id === currentStoreId && !!r.shift_id && liveShifts.has(r.shift_id)), original.id)) return { ok: false, reason: "A return for this sale is already waiting for approval" };
      const back = buildReturn(original, orders, lines, false);
      if (!back) return { ok: false, reason: "Check the quantities to return" };
      const now = Date.now();
      const request: ReturnRequest = {
        id: crypto.randomUUID(), store_id: currentStoreId, order_id: original.id, receipt_no: original.receipt_no ?? original.id,
        lines: lines.map((l) => ({ index: l.index, qty: l.qty, ...(l.reason ? { reason: l.reason } : {}), ...(l.held ? { held: true } : {}) })),
        summary: back.items.map((i) => `${-i.qty} × ${i.name}`), amount: back.amount, tender: original.tender === "mobile" ? "mobile" : "cash",
        shift_id: activeShift.id, status: "pending", by_id: currentUser.id, by_name: currentUser.full_name, created_at: now, updated_at: now,
      };
      setReturnRequests((prev) => [request, ...prev]);
      for (const manager of scopedProfiles.filter((p) => p.role === "staff" && !p.disabled && canApproveRefund(p.staff_role))) pushNotification({ store_id: currentStoreId, user_id: manager.id, kind: "info", title: "Return waiting for approval", body: `${currentUser.full_name} · ${request.receipt_no} · TZS ${back.amount.toLocaleString()} · ${request.summary.join(", ")}` });
      return { ok: true, value: { request } };
    },
    approveReturn(requestId, pin) {
      if (!currentUser || currentUser.role !== "staff" || !currentStoreId) return { ok: false, reason: "Only staff can approve a return" };
      const r = returnRequests.find((x) => x.id === requestId && x.store_id === currentStoreId);
      if (!r) return { ok: false, reason: "Return not found" };
      if (r.status !== "pending") return { ok: false, reason: r.status === "approved" ? "This return was already approved" : `This return was ${r.status}` };
      const who = decideBy(pin);
      if (typeof who === "string") return { ok: false, reason: who };
      const shift = shifts.find((s) => s.id === r.shift_id && s.store_id === currentStoreId);
      if (!shift || shift.closed_at) return { ok: false, reason: `${r.by_name}'s shift is closed, so this return cannot be paid out any more. Reject it.` };
      const original = orders.find((o) => o.id === r.order_id && o.store_id === currentStoreId);
      const blocked = returnBlocked(original);
      if (blocked || !original) return { ok: false, reason: blocked ?? "This sale cannot be returned" };
      const res = writeReturn({ original, lines: r.lines, reason: "", held: false, cashier: { id: r.by_id, name: r.by_name }, shift_id: r.shift_id, approver: who, credit_id: creditIdFor(r), request_id: r.id, actor: { id: currentUser.id, name: currentUser.full_name } });
      if (!res.ok) return res;
      setReturnRequests((prev) => prev.map((x) => (x.id === r.id ? decided(x, "approved", who, Date.now(), { credit_id: res.order.id, credit_no: res.order.receipt_no }) : x)));
      pushNotification({ store_id: currentStoreId, user_id: r.by_id, kind: "info", title: "Return approved", body: `${r.receipt_no} · give back TZS ${r.amount.toLocaleString()} (${r.tender === "mobile" ? "mobile money" : "cash"}) · approved by ${who.name}` });
      return res;
    },
    rejectReturn(requestId, note, pin) {
      if (!currentUser || currentUser.role !== "staff" || !currentStoreId) return { ok: false, reason: "Only staff can reject a return" };
      const r = returnRequests.find((x) => x.id === requestId && x.store_id === currentStoreId);
      if (!r) return { ok: false, reason: "Return not found" };
      if (r.status !== "pending") return { ok: false, reason: `This return was already ${r.status}` };
      const who = decideBy(pin);
      if (typeof who === "string") return { ok: false, reason: who };
      setReturnRequests((prev) => prev.map((x) => (x.id === r.id ? decided(x, "rejected", who, Date.now(), note.trim() ? { note: note.trim() } : {}) : x)));
      pushNotification({ store_id: currentStoreId, user_id: r.by_id, kind: "info", title: "Return rejected", body: `${r.receipt_no} · ${who.name}${note.trim() ? ` · ${note.trim()}` : ""}` });
      return { ok: true };
    },
    cancelReturn(requestId) {
      if (!currentUser || currentUser.role !== "staff" || !currentStoreId) return { ok: false, reason: "Only staff can cancel a return" };
      const r = returnRequests.find((x) => x.id === requestId && x.store_id === currentStoreId);
      if (!r) return { ok: false, reason: "Return not found" };
      if (r.status !== "pending") return { ok: false, reason: `This return was already ${r.status}` };
      if (r.by_id !== currentUser.id && !canApproveRefund(currentUser.staff_role)) return { ok: false, reason: "Only the cashier who sent it, a supervisor or the owner can cancel it" };
      setReturnRequests((prev) => prev.map((x) => (x.id === r.id ? decided(x, "cancelled", { id: currentUser.id, name: currentUser.full_name }, Date.now()) : x)));
      return { ok: true };
    },
    recordVoid(item) {
      if (!activeShift || item.qty <= 0) return;
      const now = Date.now();
      setShifts((prev) => prev.map((s) => s.id === activeShift.id ? { ...s, updated_at: now, voids: [...(s.voids ?? []), { ...item, at: now }] } : s));
    },
    reverseSale(orderId, reason) {
      if (!currentUser || currentUser.role !== "staff" || !canApproveRefund(currentUser.staff_role)) return { ok: false, reason: "Manager approval required" };
      if (!currentStoreId || !reason.trim()) return { ok: false, reason: "Store and refund reason required" };
      const original = orders.find((o) => o.id === orderId && o.store_id === currentStoreId);
      if (!original) return { ok: false, reason: "Order not found" };
      if (original.reversed || original.is_reversal) return { ok: false, reason: "Already reversed" };
      if (orders.some((o) => o.reversal_of === original.id)) return { ok: false, reason: "Items already returned: use Customer return for the rest" };
      const id = nextOrderId();
      const receipt_no = creditNoteNo();
      const credit: Order = {
        ...original, id, receipt_no,
        items: original.items.map((i) => ({ ...i, qty: -i.qty })),
        total_amount: -original.total_amount,
        cost_amount: original.cost_amount == null ? undefined : -original.cost_amount,
        vat_amount: original.vat_amount == null ? undefined : -original.vat_amount,
        cash_paid: -(original.cash_paid ?? 0),
        wallet_paid: -(original.wallet_paid ?? 0),
        loyalty_earned: -(original.loyalty_earned ?? 0),
        wallet_charge: original.wallet_charge == null ? undefined : -original.wallet_charge,
        debt_added: original.debt_added == null ? undefined : -original.debt_added,
        amount_received: original.amount_received == null ? undefined : -original.amount_received,
        change_returned: original.change_returned == null ? undefined : -original.change_returned,
        change_saved: original.change_saved == null ? undefined : -original.change_saved,
        change_debt_settled: original.change_debt_settled == null ? undefined : -original.change_debt_settled,
        cash_delta: original.cash_delta == null ? undefined : -original.cash_delta,
        bank_delta: original.bank_delta == null ? undefined : -original.bank_delta,
        created_at: Date.now(), status: "completed", shift_id: activeShift?.id, cashier_id: currentUser.id, cashier_name: currentUser.full_name,
        is_reversal: true, reversal_of: original.id,
      };
      setOrders((prev) => prev.map((o) => o.id === original.id ? { ...o, reversed: true, updated_at: Date.now() } : o).concat([credit]).sort((a, b) => b.created_at - a.created_at));
      if ((original.wallet_charge ?? original.wallet_paid ?? 0) > 0 && original.customer_id !== "walkin") {
        const refund = (original.wallet_charge ?? original.wallet_paid ?? 0) - (original.loyalty_earned ?? 0);
        setWallet(original.customer_id, currentStoreId, refund);
        setTransactions((prev) => [{ id: uid("tr"), store_id: currentStoreId, customer_id: original.customer_id, order_id: id, type: "topup", amount: refund, description: `Refund ${original.receipt_no ?? original.id} · ${reason}`, created_at: Date.now() }, ...prev]);
      }

      if ((original.change_saved ?? 0) > 0) {
        setWallet(original.customer_id, currentStoreId, -(original.change_saved ?? 0));
        setTransactions((prev) => [{ id: uid("change-reversal"), store_id: currentStoreId, customer_id: original.customer_id, order_id: id, type: "deduction", amount: original.change_saved ?? 0, description: `Saved change reversed · ${reason}`, created_at: Date.now() }, ...prev]);
      }
      const cashPart = original.cash_paid ?? 0;
      adjustCash((c) => c - (original.cash_delta ?? (original.tender === "mobile" ? 0 : cashPart)));
      adjustAccount(accountForReceipt("mobile", original.pay_channel), -(original.bank_delta ?? (original.tender === "mobile" ? cashPart : 0)));
      const commodityRows = cookedCommodityUsages.filter((u) => u.order_id === original.id && u.quantity > 0);
      if (commodityRows.length) {
        const restored = commodityRows.map((u) => ({ ...u, id: uid("cur"), order_id: id, quantity: -u.quantity, created_at: Date.now() }));
        setCookedCommodityUsages((prev) => [...restored, ...prev]);
        const returnedByBatch = new Map<string, number>();
        for (const row of commodityRows) returnedByBatch.set(row.batch_id, (returnedByBatch.get(row.batch_id) ?? 0) + row.quantity);
        setCookedCommodityBatches((prev) => prev.map((b) => returnedByBatch.has(b.id)
          ? { ...b, remaining_quantity: Math.min(b.initial_quantity, b.remaining_quantity + (returnedByBatch.get(b.id) ?? 0)) }
          : b));
      }
      return { ok: true, order: credit };
    },
    findCustomer(query) {
      const q = query.trim().toLowerCase();
      if (!q) return null;
      const found = scopedProfiles.find((p) => p.role === "customer" && (p.phone.includes(q) || p.id.toLowerCase() === q));
      return found ? { ...found, wallet_balance: walletFor(found, currentStoreId) } : null;
    },
    addCustomer({ full_name, phone, initial_balance = 0, default_password }) {
      if (!currentStoreId) return null;
      const name = full_name.trim();
      const ph = phone.trim();
      if (!name || !ph || !Number.isSafeInteger(initial_balance) || initial_balance < 0) return null;
      if (profiles.some((p) => p.phone === ph)) return null;
      const pw = (default_password ?? "").trim() || defaultPasswordFor(ph);
      const u: Profile = {
        id: uid("u"), full_name: name, phone: ph, password: pw,
        default_password: pw, must_change_password: true,
        wallet_balance: initial_balance, wallets: { [orgIdOfId(currentStoreId) ?? currentStoreId]: initial_balance }, wallet_anchors: { [orgIdOfId(currentStoreId) ?? currentStoreId]: { balance: 0, transaction_ids: [] } }, role: "customer", updated_at: Date.now(), created_at: Date.now(), store_id: currentStoreId,
      };
      setProfiles((prev) => [...prev, u]);
      void savePassword({ data: { targetId: u.id, password: pw, mustChange: true, newCustomer: { id: u.id, full_name: name, phone: ph, store_id: currentStoreId } } }).catch(() => {});
      if (initial_balance > 0) {
        setTransactions((prev) => [{ id: uid("t"), store_id: currentStoreId, customer_id: u.id, type: "topup", amount: initial_balance, description: "Opening balance", tender: "cash", balance_before: 0, shift_id: activeShift?.id, created_at: Date.now() }, ...prev]);
        adjustCash((c) => c + initial_balance);
      }
      return u;
    },
    addRawMaterial(r) {
      if (!currentStoreId) return;
      const pack = normalizePack(r.pack_unit, r.pack_size);
      setRawMaterials((prev) => [...prev, { ...r, pack_unit: pack.pack_unit, pack_size: pack.pack_size, id: uid("r"), store_id: currentStoreId }]);
    },
    // Editing an item must never invent stock: quantity, cost and pack fields are
    // taken as typed, and an invalid pack (no unit, or fewer than 2 pieces) is dropped.
    updateRawMaterial(id, patch) {
      if (!currentStoreId) return false;
      const cur = rawMaterials.find((r) => r.id === id && r.store_id === currentStoreId);
      if (!cur) return false;
      const name = patch.name != null ? patch.name.trim() : cur.name;
      if (!name) return false;
      const num = (v: number | undefined, fallback: number, round = false) => {
        const n = Number(v);
        if (v == null || !Number.isFinite(n) || n < 0) return fallback;
        return round ? Math.round(n) : n;
      };
      const pack = ("pack_unit" in patch || "pack_size" in patch)
        ? normalizePack(patch.pack_unit, patch.pack_size)
        : normalizePack(cur.pack_unit, cur.pack_size);
      setRawMaterials((prev) => prev.map((r) => r.id === id && r.store_id === currentStoreId ? {
        ...cur,
        name,
        category: patch.category != null ? patch.category.trim() : cur.category,
        unit: patch.unit ?? cur.unit,
        stock: num(patch.stock, cur.stock),
        avg_cost: num(patch.avg_cost, cur.avg_cost, true),
        low_threshold: num(patch.low_threshold, cur.low_threshold),
        pack_unit: pack.pack_unit,
        pack_size: pack.pack_size,
      } : r));
      return true;
    },
    updateRawStock(id, delta) { setRawMaterials((prev) => prev.map((r) => r.id === id ? { ...r, stock: Math.max(0, r.stock + delta) } : r)); },
    addProduct(p) {
      if (!currentStoreId || !can("inventory.edit") || !Number.isSafeInteger(p.price) || p.price <= 0 || !Number.isFinite(p.opening_stock ?? 0) || (p.opening_stock ?? 0) < 0 || !Number.isSafeInteger(p.cost_price ?? 0) || (p.cost_price ?? 0) < 0) return null;
      const code = p.tax_code ?? (validTaxCode(store?.tax?.default_code) ? store?.tax?.default_code : undefined);
      const prod: Product = { ...p, ...(code ? { tax_code: code } : {}), id: uid("p"), store_id: currentStoreId, updated_at: Date.now() };
      setProducts((prev) => [...prev, prod]);
      return prod;
    },
    // Bulk import: one state update for the whole file, with collision-free ids.
    addProducts(list) {
      if (!currentStoreId || !can("inventory.edit")) return 0;
      const now = Date.now();
      const ok = list.filter((p) => Number.isSafeInteger(p.price) && p.price > 0 && Number.isFinite(p.opening_stock ?? 0) && (p.opening_stock ?? 0) >= 0 && Number.isSafeInteger(p.cost_price ?? 0) && (p.cost_price ?? 0) >= 0)
        .map((p): Product => ({ ...p, id: `p${crypto.randomUUID()}`, store_id: currentStoreId, updated_at: now }));
      if (ok.length) setProducts((prev) => [...prev, ...ok]);
      return ok.length;
    },
    addRawMaterials(list) {
      if (!currentStoreId) return 0;
      const rows = list.map((r) => { const pack = normalizePack(r.pack_unit, r.pack_size); return { ...r, pack_unit: pack.pack_unit, pack_size: pack.pack_size, id: `r${crypto.randomUUID()}`, store_id: currentStoreId }; });
      if (rows.length) setRawMaterials((prev) => [...prev, ...rows]);
      return rows.length;
    },
    // Finished goods go straight to POS: opening stock becomes a ready-to-sell batch with no ingredients.
    addFinishedGood(p, opening) {
      if (!currentStoreId || !can("inventory.edit") || !Number.isSafeInteger(p.price) || p.price <= 0) return null;
      const q = Math.floor(Number(opening.qty) || 0), c = Math.max(0, Math.round(Number(opening.unit_cost) || 0));
      if (q < 0) return null;
      const pack = normalizePack(p.pack_unit, p.pack_size);
      const now = Date.now();
      const prod: Product = { ...p, ...pack, pack_unit: pack.pack_unit, pack_size: pack.pack_size, direct_sale: true, cost_price: c || undefined, id: uid("p"), store_id: currentStoreId, updated_at: now };
      setProducts((prev) => [...prev, prod]);
      if (q > 0) setBatches((prev) => [{ id: `B-${now}-fg`, store_id: currentStoreId, product_id: prod.id, ingredients: [], labor_cost: 0, plates: q, raw_cost: q * c, unit_cost: c, plates_remaining: q, created_at: now }, ...prev]);
      return prod;
    },
    // Moves a mis-filed raw item (e.g. beer) to Finished Goods: its counted stock and average cost carry over, nothing is invented.
    convertRawToFinished(raw_id, { price, department }) {
      if (!currentStoreId || !can("inventory.edit") || !Number.isSafeInteger(price) || price <= 0) return null;
      const r = rawMaterials.find((x) => x.id === raw_id && x.store_id === currentStoreId && !x.converted_product_id);
      if (!r) return null;
      const now = Date.now(); const q = Math.floor(r.stock);
      const prod: Product = { id: uid("p"), store_id: currentStoreId, name: r.name, description: "", price, category: r.category, emoji: department === "drinks" ? "🥤" : "📦", gradient: "from-amber-400 to-orange-500", unit: "pcs", pack_unit: r.pack_unit, pack_size: r.pack_size, department, direct_sale: true, cost_price: r.avg_cost || undefined, updated_at: now };
      setProducts((prev) => [...prev, prod]);
      if (q > 0) setBatches((prev) => [{ id: `B-${now}-cv`, store_id: currentStoreId, product_id: prod.id, ingredients: [], labor_cost: 0, plates: q, raw_cost: q * r.avg_cost, unit_cost: r.avg_cost, plates_remaining: q, created_at: now }, ...prev]);
      setRawMaterials((prev) => prev.map((x) => x.id === raw_id ? { ...x, stock: x.stock - q, converted_product_id: prod.id } : x));
      return prod;
    },
    updateProduct(id, patch) {
      const by = currentUser?.full_name ?? "";
      if (!can("inventory.edit") || patch.price != null && (!Number.isSafeInteger(patch.price) || patch.price <= 0) || patch.cost_price != null && (!Number.isSafeInteger(patch.cost_price) || patch.cost_price < 0)) return;
      // Opening quantities are immutable; subsequent receipts use procurement rows.
      const { opening_stock, ...editable } = patch;
      setProducts((prev) => prev.map((x) => x.id === id && x.store_id === currentStoreId ? { ...repriced(x, editable.price ?? x.price, by), ...editable, updated_at: Date.now() } : x));
    },
    setCategoryTaxCode(category, code) {
      if (!currentStoreId || !can("inventory.edit") || !["A", "B", "C", "D", "E"].includes(code)) return 0;
      const now = Date.now();
      const hit = (x: Product) => x.store_id === currentStoreId && !x.archived_at && (x.category || "Other") === category && (x.tax_code ?? "A") !== code;
      const n = products.filter(hit).length;
      if (n) setProducts((prev) => prev.map((x) => (hit(x) ? { ...x, tax_code: code, updated_at: now } : x)));
      return n;
    },
    setProductArchived(id, archived) {
      const now = Date.now();
      setProducts((prev) => prev.map((x) => x.id === id && x.store_id === currentStoreId ? { ...x, archived_at: archived ? now : undefined, updated_at: now } : x));
    },
    createBatch({ product_id, ingredients, labor_cost, plates }) {
      if (!currentStoreId || plates <= 0 || ingredients.length === 0) return null;
      let raw_cost = 0;
      for (const ing of ingredients) {
        const raw = rawMaterials.find((r) => r.id === ing.raw_id && r.store_id === currentStoreId);
        if (!raw || raw.stock < ing.qty) return null;
        raw_cost += raw.avg_cost * ing.qty;
      }
      const unit_cost = Math.round((raw_cost + labor_cost) / plates);
      const batch: CookingBatch = {
        id: `B-${Date.now()}`, store_id: currentStoreId, product_id, ingredients, labor_cost, plates,
        raw_cost, unit_cost, plates_remaining: plates, created_at: Date.now(),
      };
      setRawMaterials((prev) => prev.map((r) => {
        const ing = ingredients.find((i) => i.raw_id === r.id);
        return ing ? { ...r, stock: Math.max(0, r.stock - ing.qty) } : r;
      }));
      setBatches((prev) => [batch, ...prev]);
      return batch;
    },
    saveCookedPotRecipe(input) {
      if (!currentStoreId || !can("inventory.edit") || isRetail(store?.business_type)) return { ok: false, reason: "Only a supervisor or owner can edit recipes" };
      const existing = input.id ? cookedPotRecipes.find((r) => r.id === input.id && r.store_id === currentStoreId) : undefined;
      if (input.id && !existing) return { ok: false, reason: "Recipe not found" };
      const recipe: CookedPotRecipe = { ...input, id: input.archived_at && existing ? existing.id : crypto.randomUUID(), store_id: currentStoreId, name: input.name.trim(), updated_at: Date.now() };
      const preview = scalePotRecipe({ ...recipe, archived_at: undefined }, 1, rawMaterials, false);
      if (!preview.ok) return preview;
      if (cookedPotRecipes.some((r) => r.id !== existing?.id && !r.archived_at && r.store_id === currentStoreId && r.name.toLowerCase() === recipe.name.toLowerCase())) return { ok: false, reason: "A recipe with this name already exists" };
      if (existing && cookedCommodityBatches.some((b) => b.recipe_id === existing.id) && (existing.name !== recipe.name || existing.output_unit !== recipe.output_unit)) return { ok: false, reason: "Used recipe name and output unit cannot change" };
      const ingredients = preview.value.ingredients.map((i) => ({ raw_id: i.raw_id, unit: i.unit, qty_per_base_unit: i.qty }));
      const saved = { ...recipe, ingredients };
      setCookedPotRecipes((prev) => [...prev.filter((r) => r.id !== saved.id).map((r) => r.id === existing?.id ? { ...r, archived_at: recipe.updated_at, updated_at: recipe.updated_at } : r), saved]);
      return { ok: true, value: saved };
    },
    cookPotRecipe(recipe_id, quantity, operation_id) {
      if (!currentStoreId || !currentUser || isRetail(store?.business_type) || (!can("inventory.edit") && !can("kitchen.produce"))) return { ok: false, reason: "Not allowed" };
      if (!/^[0-9a-f-]{36}$/i.test(operation_id)) return { ok: false, reason: "Invalid production reference" };
      const previous = productionOps.current.get(operation_id) ?? cookedCommodityBatches.find((b) => b.id === operation_id);
      if (previous) return previous.store_id === currentStoreId ? { ok: true, value: previous } : { ok: false, reason: "Not allowed" };
      const recipe = cookedPotRecipes.find((r) => r.id === recipe_id && r.store_id === currentStoreId && !r.archived_at);
      if (!recipe) return { ok: false, reason: "Recipe not found" };
      const current = rawInventoryRef.current;
      const stock = current.materials.map((r) => ({ ...r, stock: rawStock(r, current.movements) }));
      const plan = scalePotRecipe(recipe, quantity, stock);
      if (!plan.ok) return plan;
      const now = Date.now(), v = plan.value;
      const batch: CookedCommodityBatch = { id: operation_id, store_id: currentStoreId, name: recipe.name, unit: recipe.output_unit,
        initial_quantity: v.output, remaining_quantity: v.output, active: true, created_at: now, recipe_id, recipe_name: recipe.name,
        base_quantity: quantity, ingredients_snapshot: v.ingredients, raw_cost: v.raw_cost, unit_cost: v.unit_cost,
        estimated_extra: v.estimated_extra, estimated_unit_cost: v.estimated_unit_cost, produced_by: currentUser.id };
      productionOps.current.set(operation_id, batch);
      const used = new Map(v.ingredients.map((i) => [i.raw_id, i.qty]));
      setRawMaterials((prev) => prev.map((r) => used.has(r.id) ? { ...r, stock: r.stock - (used.get(r.id) ?? 0) } : r), operation_id);
      setCookedCommodityBatches((prev) => prev.some((b) => b.id === batch.id) ? prev : [batch, ...prev]);
      return { ok: true, value: batch };
    },
    createCookedCommodityBatch({ raw_material_id, raw_quantity, name, unit, quantity }) {
      if (!currentStoreId) return { ok: false, reason: "No store context" };
      if (!can("inventory.edit") && !can("kitchen.produce")) return { ok: false, reason: "Only kitchen staff, a supervisor or owner can log cooked pots" };
      const cleanName = name.trim();
      if (cookedPotRecipes.some((r) => r.store_id === currentStoreId && !r.archived_at && r.name.toLowerCase() === cleanName.toLowerCase())) return { ok: false, reason: "Use the saved recipe to cook this item" };
      if (!cleanName || !Number.isFinite(quantity) || quantity <= 0) return { ok: false, reason: "Enter an item and cooked quantity" };
      const operationId = crypto.randomUUID();
      let legacyIngredients: FrozenIngredient[] | undefined;
      if (raw_material_id) {
        const raw = rawMaterials.find((r) => r.id === raw_material_id && r.store_id === currentStoreId);
        if (!raw) return { ok: false, reason: "Raw material not found" };
        // Raw used may differ from portions cooked (e.g. 10 kg beans -> 70 plates); legacy callers pass none.
        const rawUsed = raw_quantity ?? (raw.unit === unit ? quantity : 0);
        if (raw_quantity === undefined && raw.unit !== unit) return { ok: false, reason: `Enter how many ${raw.unit} of ${raw.name} were used` };
        if (!Number.isFinite(rawUsed) || !(rawUsed > 0)) return { ok: false, reason: `Enter how many ${raw.unit} of ${raw.name} were used` };
        if (raw.stock < rawUsed) return { ok: false, reason: `Not enough ${raw.name} in raw stock` };
        legacyIngredients = [{ raw_id: raw.id, name: raw.name, unit: raw.unit, qty: rawUsed, unit_cost: raw.avg_cost > 0 ? raw.avg_cost : null }];
        setRawMaterials((prev) => prev.map((r) => r.id === raw.id ? { ...r, stock: r.stock - rawUsed } : r), operationId);
      }
      const now = Date.now();
      const batch: CookedCommodityBatch = {
        id: operationId, store_id: currentStoreId, raw_material_id, name: cleanName, unit,
        ingredients_snapshot: legacyIngredients, produced_by: currentUser?.id,
        initial_quantity: quantity, remaining_quantity: quantity, created_at: now, active: true,
      };
      // Extra pots add to what is left; older pots are used first and stay open until empty or closed.
      setCookedCommodityBatches((prev) => [batch, ...prev]);
      return { ok: true, value: batch };
    },
    setProductPortionMappings(product_id, mappings) {
      if (!currentStoreId) return { ok: false, reason: "No store context" };
      if (!can("inventory.edit")) return { ok: false, reason: "Only a supervisor or owner can edit portions" };
      if (!products.some((p) => p.id === product_id && p.store_id === currentStoreId)) return { ok: false, reason: "Dish not found" };
      const valid = mappings.filter((m) => m.commodity_name.trim() && m.quantity > 0);
      setMenuPortionMappings((prev) => [
        ...prev.filter((m) => !(m.store_id === currentStoreId && m.product_id === product_id)),
        ...valid.map((m) => ({ ...m, id: uid("mp"), store_id: currentStoreId, product_id, commodity_name: m.commodity_name.trim() })),
      ]);
      return { ok: true };
    },
    logCookedCommodityWaste(batch_id, quantity, reason) {
      if (!can("inventory.edit") && !can("kitchen.produce")) return { ok: false, reason: "Not allowed" };
      if (!currentStoreId || !currentUser) return { ok: false, reason: "Sign in first" };
      const b = cookedCommodityBatches.find((x) => x.id === batch_id && x.store_id === currentStoreId);
      if (!b) return { ok: false, reason: "Cooked batch not found" };
      if (!b.active || cookedCommodityUsages.some((u) => u.batch_id === b.id && u.closes_batch)) return { ok: false, reason: "This pot is already closed" };
      if (!Number.isFinite(quantity) || !(quantity > 0)) return { ok: false, reason: "Enter a quantity above zero" };
      if (!reason.trim()) return { ok: false, reason: "Give a reason" };
      const remaining = potRemaining(b, cookedCommodityUsages);
      if (quantity > remaining + 1e-9) return { ok: false, reason: `Only ${remaining} ${b.unit} left in this batch` };
      setCookedCommodityUsages((prev) => [{
        id: uid("cw"), store_id: currentStoreId, batch_id, order_id: "WASTE", product_id: "",
        quantity, created_at: Date.now(), kind: "waste", reason: reason.trim(), by_name: currentUser.full_name, by_id: currentUser.id, by_role: currentUser.staff_role, shift_id: activeShift?.id,
      }, ...prev]);
      setCookedCommodityBatches((prev) => prev.map((x) => x.id === batch_id ? { ...x, remaining_quantity: Math.max(0, remaining - quantity) } : x));
      return { ok: true };
    },
    closeAndDisposeCookedBatch(batch_id, quantity, mode, reason) {
      if (!currentStoreId || !currentUser) return { ok: false, reason: "Sign in first" };
      if (!can("inventory.edit") && !can("kitchen.produce")) return { ok: false, reason: "Not allowed" };
      const batch = cookedCommodityBatches.find((b) => b.id === batch_id && b.store_id === currentStoreId);
      if (!batch) return { ok: false, reason: "Cooked batch not found" };
      if (!reason.trim()) return { ok: false, reason: "Give a reason" };
      if (mode !== "waste" && mode !== "carry_over") return { ok: false, reason: "Not allowed" };
      const plan = planPotClosure(batch, cookedCommodityUsages, quantity, mode, store?.allow_safe_carry_over === true);
      if (!plan.ok) return plan;
      const now = Date.now();
      const base = { store_id: currentStoreId, batch_id, order_id: "CLOSURE", product_id: "", created_at: now,
        by_name: currentUser.full_name, by_id: currentUser.id, by_role: currentUser.staff_role, shift_id: activeShift?.id };
      const rows: CookedCommodityUsage[] = [{ ...base, id: `close:${batch_id}`, quantity: plan.quantity,
        kind: mode, closes_batch: true, reason: reason.trim() }];
      if (plan.discrepancy > 0) rows.push({ ...base, id: `close-gap:${batch_id}`, quantity: plan.discrepancy,
        kind: "waste", reason: "Physical count shortage" });
      setCookedCommodityUsages((prev) => [...rows.filter((r) => !prev.some((u) => u.id === r.id)), ...prev]);
      setCookedCommodityBatches((prev) => prev.map((b) => b.id === batch_id ? { ...b, active: false, remaining_quantity: 0, updated_at: now } : b));
      return { ok: true };
    },
    closeCookedCommodityBatch(batch_id) {
      const batch = cookedCommodityBatches.find((b) => b.id === batch_id && b.store_id === currentStoreId);
      if (!batch) return { ok: false, reason: "Cooked batch not found" };
      return value.closeAndDisposeCookedBatch(batch_id, potRemaining(batch, cookedCommodityUsages), "waste", "Unsold / End of Day");
    },
    releaseCookedCarryOver(usage_id, disposition, safetyConfirmed = false) {
      if (!currentStoreId || !currentUser) return { ok: false, reason: "Sign in first" };
      if (!can("inventory.edit") && !can("kitchen.produce")) return { ok: false, reason: "Not allowed" };
      const source = pendingCarryOvers(cookedCommodityUsages).find((u) => u.id === usage_id);
      const batch = source && cookedCommodityBatches.find((b) => b.id === source.batch_id && b.store_id === currentStoreId);
      if (!source || !batch) return { ok: false, reason: "This carry-over has already been handled" };
      const now = Date.now();
      if (disposition !== "sell" && disposition !== "waste") return { ok: false, reason: "Not allowed" };
      if (disposition === "sell" && (!store?.allow_safe_carry_over || !safetyConfirmed || !isNextKitchenDay(source.created_at, now)))
        return { ok: false, reason: "Confirm food safety on the next day before selling" };
      const release: CookedCommodityUsage = { id: `release:${usage_id}`, store_id: currentStoreId, batch_id: batch.id,
        order_id: "CARRY_RELEASE", product_id: "", quantity: 0, carried_quantity: source.quantity,
        kind: "carry_over_release", source_usage_id: usage_id, created_at: now,
        reason: disposition === "sell" ? "Food safety checked" : "Carry-over discarded",
        by_name: currentUser.full_name, by_id: currentUser.id, by_role: currentUser.staff_role, shift_id: activeShift?.id };
      const rows = [release];
      if (disposition === "waste") rows.push({ ...release, id: `carry-waste:${usage_id}`, quantity: source.quantity,
        kind: "waste", source_usage_id: usage_id, reason: "Carry-over discarded" });
      setCookedCommodityUsages((prev) => [...rows.filter((r) => !prev.some((u) => u.id === r.id)), ...prev]);
      if (disposition === "sell") {
        const fresh: CookedCommodityBatch = { ...batch, id: `carry:${usage_id}`, store_id: currentStoreId, name: batch.name, unit: batch.unit,
          initial_quantity: source.quantity, remaining_quantity: source.quantity, created_at: now, active: true, carried_from: usage_id };
        // No new production or raw deduction: these portions were cooked yesterday.
        setCookedCommodityBatches((prev) => prev.some((b) => b.id === fresh.id) ? prev : [fresh, ...prev]);
      }
      return { ok: true };
    },
    updateBatch(batch_id, patch) {
      if (!can("inventory.edit")) return { ok: false, reason: "Only a supervisor or owner can edit batches" };
      const b = batches.find((x) => x.id === batch_id);
      if (!b) return { ok: false, reason: "Batch not found" };
      const plates = patch.plates != null ? Math.max(1, Math.round(patch.plates)) : b.plates;
      const labor_cost = patch.labor_cost != null ? Math.max(0, patch.labor_cost) : b.labor_cost;
      const remaining = Math.min(
        plates,
        Math.max(0, Math.round(patch.plates_remaining ?? b.plates_remaining)),
      );

      let ingredients = b.ingredients;
      let raw_cost = b.raw_cost;
      if (patch.ingredients) {
        const next = patch.ingredients.filter((i) => i.raw_id && i.qty > 0);
        // Compute stock deltas: give back old qty, take new qty.
        const delta = new Map<string, number>();
        for (const i of b.ingredients) delta.set(i.raw_id, (delta.get(i.raw_id) ?? 0) + i.qty);
        for (const i of next) delta.set(i.raw_id, (delta.get(i.raw_id) ?? 0) - i.qty);
        for (const [raw_id, d] of delta) {
          const raw = rawMaterials.find((r) => r.id === raw_id);
          if (!raw) return { ok: false, reason: "Raw material not found" };
          if (raw.stock + d < 0) return { ok: false, reason: `Not enough ${raw.name} in stock` };
        }
        setRawMaterials((prev) => prev.map((r) => delta.has(r.id)
          ? { ...r, stock: Math.max(0, r.stock + (delta.get(r.id) ?? 0)) }
          : r));
        ingredients = next;
        raw_cost = next.reduce((s, i) => {
          const raw = rawMaterials.find((r) => r.id === i.raw_id);
          return s + (raw ? raw.avg_cost * i.qty : 0);
        }, 0);
      }

      const unit_cost = Math.round((raw_cost + labor_cost) / plates);
      setBatches((prev) => prev.map((x) => x.id === batch_id
        ? { ...x, plates, plates_remaining: remaining, labor_cost, ingredients, raw_cost, unit_cost }
        : x));
      return { ok: true };
    },
    deleteBatch(batch_id) {
      if (!can("inventory.edit")) return { ok: false, reason: "Only a supervisor or owner can delete batches" };
      const b = batches.find((x) => x.id === batch_id);
      if (!b || !currentStoreId) return { ok: false, reason: "Batch not found" };
      const sold = Math.max(0, b.plates - b.plates_remaining);
      const ratio = b.plates > 0 ? b.plates_remaining / b.plates : 1;

      // Return the un-sold share of raw materials back to inventory.
      if (ratio > 0) {
        setRawMaterials((prev) => prev.map((r) => {
          const ing = b.ingredients.find((i) => i.raw_id === r.id);
          return ing ? { ...r, stock: r.stock + ing.qty * ratio } : r;
        }));
      }

      // If plates were already sold, the leftovers are dumped — log as wastage.
      if (sold > 0 && b.plates_remaining > 0) {
        const prod = products.find((p) => p.id === b.product_id);
        setWastage((prev) => [{
          id: uid("w"), store_id: currentStoreId, batch_id,
          product_name: prod?.name ?? b.product_id,
          plates: b.plates_remaining,
          reason: "Batch deleted after sales — leftover plates dumped",
          created_at: Date.now(),
        }, ...prev]);
      }

      setBatches((prev) => prev.filter((x) => x.id !== batch_id));
      return { ok: true };
    },
    logWastage(batch_id, plates, reason) {
      const b = batches.find((x) => x.id === batch_id);
      if (!b || plates <= 0 || !currentStoreId) return;
      const prod = products.find((p) => p.id === b.product_id);
      setBatches((prev) => prev.map((x) => x.id === batch_id ? { ...x, plates_remaining: Math.max(0, x.plates_remaining - plates) } : x));
      setWastage((prev) => [{ id: uid("w"), store_id: currentStoreId, batch_id, product_name: prod?.name ?? b.product_id, plates, reason, created_at: Date.now() }, ...prev]);
    },
    recordPurchase({ supplier, raw_id, product_id, qty, total_cost, payment_method, account, date, vendor_id, on_credit, terms_days }) {
      if (!currentStoreId || !can("finance.edit") || !Number.isFinite(qty) || qty <= 0 || !Number.isSafeInteger(total_cost) || total_cost < 0) return null;
      const paidFrom: AccountId = account && isAccountId(account) ? account : payment_method;
      if (!on_credit && shortfall(treasuries[currentStoreId], paidFrom, total_cost)) return null;
      const product = product_id ? products.find((p) => p.id === product_id && p.store_id === currentStoreId && !p.archived_at) : undefined;
      const raw = rawMaterials.find((r) => r.id === raw_id && r.store_id === currentStoreId);
      if (!raw && !product) return null;
      if (raw && !product) {
        const newStock = raw.stock + qty;
        const newAvg = newStock > 0 ? Math.round((raw.avg_cost * raw.stock + total_cost) / newStock) : raw.avg_cost;
        setRawMaterials((prev) => prev.map((r) => r.id === raw_id ? { ...r, stock: newStock, avg_cost: newAvg } : r));
      }
      if (!on_credit) adjustAccount(paidFrom, -total_cost);
      const when = date ?? Date.now();
      const purchase: Purchase = {
        id: uid("PO"), store_id: currentStoreId, date: when, supplier, raw_id: product ? "" : raw_id, raw_name: product?.name ?? raw?.name ?? "", ...(product ? { product_id: product.id } : {}),
        qty, total_cost, payment_method: methodOf(paidFrom), ...(on_credit ? {} : { account: paidFrom }), shift_id: activeShift?.id,
        ...(vendor_id ? { vendor_id } : {}),
        ...(on_credit ? { on_credit: true, due_date: dueDate(when, terms_days ?? 0) } : {}),
      };
      setPurchases((prev) => [purchase, ...prev]);
      return purchase;
    },
    // ---- Goods Received Notes (grn.ts) ----
    saveGoodsReceiptDraft(grn) {
      if (!currentStoreId || !currentUser || !can("grn.receive")) return { ok: false, reason: "Only a supervisor, the owner or a GRN Manager can receive goods" };
      const existing = goodsReceipts.find((g) => g.id === grn.id);
      if (existing && existing.status !== "draft") return { ok: false, reason: "A posted GRN cannot be edited — use Return to supplier or Reverse" };
      if (existing && existing.store_id !== currentStoreId) return { ok: false, reason: "This GRN belongs to another store" };
      const now = Date.now();
      // Any edit after a variance approval needs a fresh approval.
      const changed = existing && (JSON.stringify(existing.lines) !== JSON.stringify(grn.lines) || existing.invoice_total !== grn.invoice_total || existing.vat_mode !== grn.vat_mode);
      const row: GoodsReceipt = {
        ...grn, store_id: currentStoreId, status: "draft", grn_no: existing?.grn_no ?? nextGrnNo(goodsReceipts, currentStoreId),
        created_by: existing?.created_by ?? currentUser.id, created_by_name: existing?.created_by_name ?? currentUser.full_name, created_at: existing?.created_at ?? now,
        ...(changed ? { override_by: undefined, override_reason: undefined } : { override_by: existing?.override_by, override_reason: existing?.override_reason }),
        updated_at: now,
      };
      setGoodsReceipts((prev) => existing ? prev.map((g) => (g.id === row.id ? row : g)) : [row, ...prev]);
      return { ok: true };
    },
    checkApproverPin(approver_id, pin) {
      return verifyStoreApprover(approver_id, pin);
    },
    postGoodsReceipt(input) {
      if (!currentStoreId || !currentUser || !can("grn.receive")) return { ok: false, reason: "Not allowed" };
      const existing = goodsReceipts.find((x) => x.id === input.id);
      if (existing && (existing.status !== "draft" || existing.store_id !== currentStoreId)) return { ok: false, reason: "This GRN is already posted" };
      const g: GoodsReceipt = {
        ...input, store_id: currentStoreId, status: "draft", grn_no: existing?.grn_no ?? nextGrnNo(goodsReceipts, currentStoreId),
        created_by: existing?.created_by ?? input.created_by ?? currentUser.id, created_by_name: existing?.created_by_name ?? input.created_by_name ?? currentUser.full_name,
        created_at: existing?.created_at ?? input.created_at ?? Date.now(), updated_at: Date.now(),
      };
      const mine = purchases.filter((p) => p.store_id === currentStoreId);
      const block = postBlock(g, { others: goodsReceipts.filter((x) => x.store_id === currentStoreId), legacy: mine, hasActiveShift: !!activeShift, alreadyPosted: mine.some((p) => p.goods_receipt_id === g.id) });
      if (block) return { ok: false, reason: block };
      const retailMode = isRetail(store?.business_type);
      const productOf = (id: string) => products.find((p) => p.id === id && p.store_id === currentStoreId && !p.archived_at);
      const rawOf = (id: string) => retailMode ? undefined : rawMaterials.find((r) => r.id === id && r.store_id === currentStoreId);
      const missing = g.lines.find((l) => !productOf(l.item_id) && !rawOf(l.item_id));
      if (missing) return { ok: false, reason: `${missing.name}: item not found — add it first` };
      const claimsVat = !!store?.vrn_number?.trim();
      const totals = grnTotals(g.lines, g.vat_mode);
      const when = Date.now();
      const onCredit: boolean = true;
      const payment_method: PaymentMethod = "cash";
      const terms = g.terms_days ?? vendors.find((v) => v.id === g.vendor_id)?.terms_days ?? 0;
      const rows: Purchase[] = postingRows(g, claimsVat, (id) => !!productOf(id)).map((d) => ({
        ...d, store_id: currentStoreId, date: when, supplier: g.supplier.trim(), payment_method, voucher_id: g.id, goods_receipt_id: g.id,
        invoice_no: g.invoice_no.trim(), paid_from: "credit", ...(g.vendor_id ? { vendor_id: g.vendor_id } : {}),
        ...(g.paid_from === "drawer" && activeShift ? { shift_id: activeShift.id } : {}),
        ...(onCredit ? { on_credit: true, due_date: dueDate(when, terms) } : {}),
      }));
      // Kitchen raw materials and hospitality resale goods follow the existing purchase effects.
      if (!retailMode) {
        const rawLines = rows.filter((r) => r.raw_id && !r.vat_line);
        if (rawLines.length) setRawMaterials((prev) => prev.map((r) => {
          let cur = r;
          for (const x of rawLines) if (x.raw_id === r.id) { const stock = cur.stock + x.qty; cur = { ...cur, stock, avg_cost: stock > 0 ? Math.round((cur.avg_cost * cur.stock + x.total_cost) / stock) : cur.avg_cost }; }
          return cur;
        }));
        const resale: CookingBatch[] = rows.filter((r) => r.product_id && Number.isInteger(r.qty) && r.qty > 0).map((r, i) => ({
          id: `B-${when}-${i}`, store_id: currentStoreId, product_id: r.product_id!, ingredients: [], labor_cost: 0, plates: r.qty,
          raw_cost: r.total_cost, unit_cost: Math.round(r.total_cost / r.qty), plates_remaining: r.qty, created_at: when,
        }));
        if (resale.length) setBatches((prev) => [...resale, ...prev]);
      }
      // Selling prices: managers change them now; anyone else asks for approval (old price stays until then).
      const approve = can("grn.approve");
      const requests: PriceRequest[] = [];
      const priceNow = new Map<string, number>();
      for (const l of g.lines) {
        const prod = productOf(l.item_id);
        if (!prod || l.new_price == null || l.new_price === prod.price) continue;
        if (approve) priceNow.set(prod.id, l.new_price);
        else requests.push({ id: `${g.id}:${l.id}`, item_id: prod.id, name: prod.name, price: l.new_price, old_price: prod.price, requested_by: currentUser.id, requested_by_name: currentUser.full_name, at: when, status: "pending" });
      }
      if (priceNow.size) setProducts((prev) => prev.map((p) => priceNow.has(p.id) ? { ...repriced(p, priceNow.get(p.id)!, currentUser.full_name), updated_at: when } : p));
      setPurchases((prev) => [...rows.filter((r) => !prev.some((p) => p.id === r.id)), ...prev]);
      const posted: GoodsReceipt = {
        ...g, paid_from: "credit", status: "posted", net_total: totals.net, vat_amount: totals.vat, gross_total: totals.gross, variance: grnVariance(g, totals),
        posted_at: when, posted_by: currentUser.id, posted_by_name: currentUser.full_name, price_requests: [...(g.price_requests ?? []), ...requests], updated_at: when,
      };
      setGoodsReceipts((prev) => prev.some((x) => x.id === g.id) ? prev.map((x) => (x.id === g.id ? posted : x)) : [posted, ...prev]);
      return { ok: true, pendingPrices: requests.length };
    },
    riderHandovers: currentStoreId ? riderHandovers.filter((h) => h.store_id === currentStoreId).sort((a, b) => b.created_at - a.created_at) : [],
    async placeOnlineOrder(input) {
      if (!currentUser || currentUser.role !== "customer") return { ok: false, reason: "Sign in with a customer account to order" };
      const sid = activeStoreId;
      if (!sid || !cart.length) return { ok: false, reason: "Your basket is empty" };
      if (!isOnline) return { ok: false, reason: "Connect to the internet to place an order" };
      try {
        const r = await placeOnlineOrderFn({ data: { store_id: sid, items: cart.map((c) => ({ product_id: c.product.id, qty: c.qty })), delivery_type: input.delivery_type, point: input.point ?? null, address: input.address, note: input.note, payment: input.payment, phone: input.phone } });
        if (!r.ok) return r;
        setCart([]);
        void sync.pullNow().catch(() => {});
        return { ok: true, order: r.order as unknown as Order };
      } catch (e) {
        return { ok: false, reason: e instanceof Error ? e.message : "Could not place the order. Check your internet and try again." };
      }
    },
    acceptOnlineOrder(id) {
      if (!can("delivery.manage")) return { ok: false, reason: "Only counter staff can accept online orders" };
      const o = scopedOrders.find((x) => x.id === id);
      if (!o || o.channel !== "online" || o.reversed) return { ok: false, reason: "Order not found" };
      if (o.status !== "new") return { ok: false, reason: "Already accepted" };
      if (o.payment_method === "lipa" && o.payment_status !== "paid") return { ok: false, reason: "Wait until the Lipa Namba payment is confirmed" };
      const now = Date.now();
      setOrders((prev) => prev.map((x) => x.id === id ? { ...x, status: "in-progress", accepted_at: now, accepted_by: currentUser?.full_name, updated_at: now } : x));
      if (o.customer_id !== "guest") pushNotification({ store_id: o.store_id, user_id: o.customer_id, kind: "order", title: "Order accepted 🛒", body: `${o.receipt_no ?? o.id} is being packed.` });
      return { ok: true };
    },
    markOrderPacked(id) {
      if (!can("delivery.manage")) return { ok: false, reason: "Only counter staff can pack orders" };
      const o = scopedOrders.find((x) => x.id === id);
      if (!o || o.channel !== "online" || o.reversed) return { ok: false, reason: "Order not found" };
      if (o.status !== "in-progress") return { ok: false, reason: "Accept the order first" };
      const now = Date.now();
      setOrders((prev) => prev.map((x) => x.id === id ? { ...x, status: "ready", packed_at: now, updated_at: now } : x));
      if (o.customer_id !== "guest") pushNotification({ store_id: o.store_id, user_id: o.customer_id, kind: "order", title: o.delivery_type === "delivery" ? "Order packed 📦" : "Ready for pickup 📦", body: o.delivery_type === "delivery" ? `${o.receipt_no ?? o.id} is packed and waiting for the rider.` : `${o.receipt_no ?? o.id} is ready at the counter.` });
      return { ok: true };
    },
    assignRider(id, riderId) {
      if (!can("delivery.manage")) return { ok: false, reason: "Only counter staff can assign riders" };
      const o = scopedOrders.find((x) => x.id === id);
      if (!o || o.channel !== "online" || o.delivery_type !== "delivery" || o.reversed || o.status === "completed") return { ok: false, reason: "Order not found" };
      if (o.out_at) return { ok: false, reason: "The rider already left with this order" };
      if (riderId && !canAssignRider(o)) return { ok: false, reason: o.status === "new" ? "Accept the order first" : "This order is not ready for a rider yet" };
      const rider = riderId ? profiles.find((p) => p.id === riderId && p.role === "staff" && !p.disabled) : null;
      if (riderId && !rider) return { ok: false, reason: "Choose a rider" };
      if ((rider?.id ?? null) === (o.rider_id ?? null)) return { ok: true };
      const now = Date.now();
      setOrders((prev) => prev.map((x) => x.id === id ? { ...x, rider_id: rider?.id, rider_name: rider?.full_name, assigned_at: rider ? now : undefined, updated_at: now } : x));
      // The old rider is told the delivery moved, the new one that it is theirs.
      if (o.rider_id && o.rider_id !== rider?.id) pushNotification({ store_id: o.store_id, user_id: o.rider_id, kind: "order", title: "Delivery moved", body: `${o.receipt_no ?? o.id} is now with ${rider?.full_name ?? "the counter"}. You do not need to deliver it.` });
      if (rider) pushNotification({ store_id: o.store_id, user_id: rider.id, kind: "order", title: "New delivery 🛵", body: `${o.receipt_no ?? o.id} · ${o.customer_name} · ${o.delivery_address ?? ""}` });
      return { ok: true };
    },
    riderPickUp(id) {
      const o = scopedOrders.find((x) => x.id === id);
      if (!o || o.channel !== "online" || o.reversed) return { ok: false, reason: "Order not found" };
      if (!(can("delivery.manage") || (can("delivery.ride") && o.rider_id === currentUser?.id))) return { ok: false, reason: "This delivery is assigned to another rider" };
      if (!o.rider_id) return { ok: false, reason: "Assign a rider first" };
      if (o.status !== "ready") return { ok: false, reason: "Wait until the order is packed" };
      const now = Date.now();
      setOrders((prev) => prev.map((x) => x.id === id ? { ...x, out_at: now, updated_at: now } : x));
      if (o.customer_id !== "guest") pushNotification({ store_id: o.store_id, user_id: o.customer_id, kind: "order", title: "On the way 🛵", body: `${o.rider_name ?? "Our rider"} is bringing ${o.receipt_no ?? o.id}.` });
      return { ok: true };
    },
    completeDelivery(id, pay) {
      if (!currentUser) return { ok: false, reason: "Sign in again" };
      const o = scopedOrders.find((x) => x.id === id);
      if (!o || o.channel !== "online" || o.reversed) return { ok: false, reason: "Order not found" };
      const isRider = can("delivery.ride") && o.rider_id === currentUser.id;
      if (!(isRider || can("delivery.manage"))) return { ok: false, reason: "This delivery is assigned to another rider" };
      if (o.status !== "ready") return { ok: false, reason: o.status === "completed" ? "Already delivered" : "The order is not packed yet" };
      if (o.delivery_type === "delivery" && !o.out_at && isRider) return { ok: false, reason: "Tap Picked up first" };
      const due = orderOutstanding(o);
      const now = Date.now();
      let payment: OrderPayment | undefined;
      if (due > 0) {
        if (!pay) return { ok: false, reason: `Collect ${formatTZS(due)} first` };
        if (pay.tender === "mobile" && !pay.reference?.trim()) return { ok: false, reason: "Enter the Lipa Namba receipt number" };
        // A rider keeps cash until handover; counter staff put it straight into their drawer.
        const held = isRider && pay.tender === "cash";
        payment = { id: uid("pay"), amount: due, tender: pay.tender, reference: pay.reference?.trim() || undefined, receipt_no: o.receipt_no ?? o.id, created_at: now, by_name: currentUser.full_name, by_id: currentUser.id, ...(held ? { held_by: currentUser.id } : {}) };
        if (pay.tender === "mobile") adjustAccount("mobile_other", due);
        else if (!held) adjustCash((c) => c + due);
      }
      setOrders((prev) => prev.map((x) => {
        if (x.id !== id) return x;
        const next: Order = { ...x, status: "completed", delivered_at: now, out_at: x.out_at ?? (x.delivery_type === "delivery" ? now : undefined), updated_at: now };
        if (!payment) return next;
        const counter = !payment.held_by;
        return {
          ...next, payments: [...(x.payments ?? []), payment], amount_paid: (x.amount_paid ?? 0) + payment.amount, cash_paid: (x.amount_paid ?? 0) + payment.amount,
          payment_status: "paid", tender: payment.tender, reference: payment.reference ?? x.reference,
          ...(counter && activeShift && !x.shift_id ? { shift_id: activeShift.id, cashier_id: currentUser.id, cashier_name: currentUser.full_name, cash_delta: payment.tender === "cash" ? payment.amount : 0, bank_delta: payment.tender === "mobile" ? payment.amount : 0 } : {}),
        };
      }));
      if (o.customer_id !== "guest") pushNotification({ store_id: o.store_id, user_id: o.customer_id, kind: "order", title: o.delivery_type === "delivery" ? "Delivered ✅" : "Collected ✅", body: `${o.receipt_no ?? o.id} — thank you for shopping with us!` });
      return { ok: true };
    },
    failDelivery(id, reason, note) {
      if (!currentUser) return { ok: false, reason: "Sign in again" };
      const o = scopedOrders.find((x) => x.id === id);
      if (!o || o.channel !== "online" || o.reversed) return { ok: false, reason: "Order not found" };
      const isRider = can("delivery.ride") && o.rider_id === currentUser.id;
      if (!(isRider || can("delivery.manage"))) return { ok: false, reason: "This delivery is assigned to another rider" };
      if (o.status === "completed") return { ok: false, reason: "Already delivered" };
      if (o.delivery_type !== "delivery" || !o.out_at) return { ok: false, reason: "This order is not on the road" };
      if (!reason.trim()) return { ok: false, reason: "Choose why it could not be delivered" };
      const now = Date.now();
      setOrders((prev) => prev.map((x) => x.id === id ? { ...failAttempt(x, { now, by_name: currentUser.full_name, reason: reason.trim(), note }), updated_at: now } : x));
      // Counter staff are told so the order is not forgotten on the road.
      for (const m of profiles) {
        if (m.role !== "staff" || m.disabled || m.id === currentUser.id) continue;
        const r = roleAt(m, o.store_id);
        if (r !== "cashier" && r !== "supervisor" && r !== "owner") continue;
        pushNotification({ store_id: o.store_id, user_id: m.id, kind: "order", title: "Delivery not completed", body: `${o.receipt_no ?? o.id} · ${o.customer_name}: ${reason.trim()}. It is back on the Packed list.` });
      }
      return { ok: true };
    },
    cancelOnlineOrder(id, reason) {
      if (!currentUser || !can("delivery.manage")) return { ok: false, reason: "Only counter staff can cancel online orders" };
      const o = scopedOrders.find((x) => x.id === id);
      if (!o || o.channel !== "online") return { ok: false, reason: "Order not found" };
      if (o.reversed) return { ok: false, reason: "Already cancelled" };
      if (o.status === "completed") return { ok: false, reason: "Delivered orders are refunded from Sales" };
      if (!reason.trim()) return { ok: false, reason: "Give a reason" };
      if ((o.amount_paid ?? 0) > 0) {
        // Money was taken: a manager reverses it (wallet refunded automatically; Lipa refunded by the store).
        const r = value.reverseSale(id, `Online order cancelled · ${reason.trim()}`);
        if (!r.ok) return { ok: false, reason: r.reason === "Manager approval required" ? "A paid order can only be cancelled by a supervisor or the owner" : r.reason };
      } else {
        const now = Date.now();
        const credit: Order = {
          ...o, id: nextOrderId(), receipt_no: `CN-${o.receipt_no ?? o.id}`, items: o.items.map((i) => ({ ...i, qty: -i.qty })),
          total_amount: -o.total_amount, cost_amount: o.cost_amount == null ? undefined : -o.cost_amount, delivery_fee: o.delivery_fee == null ? undefined : -o.delivery_fee,
          vat_amount: o.vat_amount == null ? undefined : -o.vat_amount,
          status: "completed", is_reversal: true, reversal_of: o.id, created_at: now, updated_at: now, cancel_reason: reason.trim(), payments: [],
        };
        setOrders((prev) => [credit, ...prev.map((x) => x.id === id ? { ...x, reversed: true, cancel_reason: reason.trim(), updated_at: now } : x)]);
      }
      if (o.customer_id !== "guest") pushNotification({ store_id: o.store_id, user_id: o.customer_id, kind: "order", title: "Order cancelled", body: `${o.receipt_no ?? o.id}: ${reason.trim()}` });
      return { ok: true };
    },
    receiveRiderCash(riderId, riderPin, opts) {
      if (!currentUser || !currentStoreId || !can("delivery.manage")) return { ok: false, reason: "Only a cashier, supervisor or owner can receive rider cash" };
      const rider = profiles.find((p) => p.id === riderId && p.role === "staff" && !p.disabled);
      if (!rider) return { ok: false, reason: "Rider not found" };
      if (rider.id === currentUser.id) return { ok: false, reason: "Another staff member must receive your cash" };
      const role = currentUser.memberships?.find((m) => m.store_id === currentStoreId)?.staff_role ?? currentUser.staff_role;
      // A cashier's count goes into a drawer, and the drawer is counted at shift close, so the shift must be open.
      if (role === "cashier" && !activeShift) return { ok: false, reason: "Open your shift first, so this cash is counted in your drawer" };
      if (!secretMatches(rider.staff_pin, riderPin, rider.id, "staff_pin")) return { ok: false, reason: "Wrong rider PIN" };
      const mine = riderHandovers.filter((h) => h.store_id === currentStoreId);
      const open = riderCash(scopedOrders, mine, riderId);
      const debt = riderDebt(mine, riderId);
      const plan = planHandover({ expected: open.total, debt, counted: opts?.counted ?? open.total });
      if (!plan.ok) return { ok: false, reason: plan.reason };
      const why = (opts?.reason ?? "").trim();
      if (plan.short > 0 && !why) return { ok: false, reason: "Write why the cash is short" };
      const id = uid("rh");
      const now = Date.now();
      setRiderHandovers((prev) => [{
        id, store_id: currentStoreId, rider_id: rider.id, rider_name: rider.full_name, amount: plan.counted, payment_ids: open.open.map((p) => p.payment_id),
        received_by_id: currentUser.id, received_by_name: currentUser.full_name, received_by_role: role,
        shift_id: activeShift?.cashier_id === currentUser.id ? activeShift.id : undefined, created_at: now,
        expected: plan.expected, ...(plan.short > 0 ? { short: plan.short } : {}), ...(plan.paid_debt > 0 ? { paid_debt: plan.paid_debt } : {}), ...(why ? { reason: why } : {}),
      }, ...prev]);
      if (plan.counted > 0) adjustCash((c) => c + plan.counted);
      pushNotification({ store_id: currentStoreId, user_id: rider.id, kind: "order", title: plan.short > 0 ? "Cash handover: short" : "Cash handover received", body: plan.short > 0 ? `${currentUser.full_name} counted ${formatTZS(plan.counted)}. ${formatTZS(plan.short)} is short and stays on your account.` : `${currentUser.full_name} received ${formatTZS(plan.counted)} from you.` });
      if (plan.short > 0) {
        for (const m of profiles) {
          if (m.role !== "staff" || m.disabled || m.id === currentUser.id) continue;
          const r = roleAt(m, currentStoreId);
          if (r !== "supervisor" && r !== "owner") continue;
          pushNotification({ store_id: currentStoreId, user_id: m.id, kind: "order", title: "Rider cash is short", body: `${rider.full_name} handed in ${formatTZS(plan.counted)} of ${formatTZS(plan.expected)}. ${formatTZS(plan.short)} is now his debt: ${why}.` });
        }
      }
      return { ok: true, amount: plan.counted, short: plan.short, paid_debt: plan.paid_debt, handover_id: id };
    },
    writeOffRiderDebt(riderId, amount, reason) {
      if (!currentUser || !currentStoreId || !can("finance.edit")) return { ok: false, reason: "Only a supervisor or the owner can clear a rider's debt" };
      const mine = riderHandovers.filter((h) => h.store_id === currentStoreId);
      const rider = profiles.find((p) => p.id === riderId && p.role === "staff");
      const name = rider?.full_name ?? mine.find((h) => h.rider_id === riderId)?.rider_name ?? "Rider";
      if (riderId === currentUser.id) return { ok: false, reason: "Another person must clear your debt" };
      const owed = riderDebt(mine, riderId);
      const sum = Math.round(amount);
      if (owed <= 0) return { ok: false, reason: "This rider owes nothing" };
      if (!Number.isFinite(sum) || sum <= 0) return { ok: false, reason: "Type the amount to clear" };
      if (sum > owed) return { ok: false, reason: `He owes ${formatTZS(owed)}, not more` };
      if (!reason.trim()) return { ok: false, reason: "Write the reason" };
      const role = currentUser.memberships?.find((m) => m.store_id === currentStoreId)?.staff_role ?? currentUser.staff_role;
      const now = Date.now();
      setRiderHandovers((prev) => [{
        id: uid("rh"), store_id: currentStoreId, rider_id: riderId, rider_name: name, amount: 0, payment_ids: [], written_off: sum, reason: reason.trim(),
        received_by_id: currentUser.id, received_by_name: currentUser.full_name, received_by_role: role, created_at: now,
      }, ...prev]);
      // Same as an unpaid bill written off: a loss in Other expenses; no cash moves.
      setExpenses((prev) => [{
        id: `EX-${now}`, store_id: currentStoreId, date: now, category: "Other", amount: sum,
        description: `Rider shortage written off · ${name} · ${reason.trim()}`, payment_method: "cash",
      }, ...prev]);
      if (rider) pushNotification({ store_id: currentStoreId, user_id: rider.id, kind: "order", title: "Debt cleared", body: `${currentUser.full_name} cleared ${formatTZS(sum)} of your cash shortage.` });
      return { ok: true };
    },
    returnGoodsToSupplier(grnId, wanted, reason, approver_id, pin) {
      const g = goodsReceipts.find((x) => x.id === grnId && x.store_id === currentStoreId);
      if (!g || !currentStoreId || !currentUser || !can("grn.receive")) return { ok: false, reason: "Not allowed" };
      if (g.status !== "posted") return { ok: false, reason: g.status === "reversed" ? "This GRN is already reversed" : "Post the GRN first" };
      if (!isRetail(store?.business_type)) return { ok: false, reason: "Returns are available for shop stock. For kitchen raw materials, record wastage instead." };
      if (!reason.trim()) return { ok: false, reason: "Write the reason" };
      const ok = verifyStoreApprover(approver_id, pin);
      if (!ok.ok) return ok;
      const rows = purchases.filter((p) => p.goods_receipt_id === g.id);
      const full = wanted === "all";
      const want = full ? reversalWanted(rows) : wanted.filter((w) => w.pieces > 0);
      const vatLeft = rows.filter((r) => r.vat_line).reduce((n, r) => n + r.total_cost, 0);
      const netLeft = rows.filter((r) => !r.vat_line).reduce((n, r) => n + r.total_cost, 0);
      const returnId = full ? "rev" : crypto.randomUUID().slice(0, 8);
      const ret = returnRows(g.id, returnId, rows, want, vatLeft, netLeft);
      const onCredit = g.paid_from === "credit";
      const ids = new Set(rows.map((r) => r.id));
      const owed = Math.max(0, rows.reduce((n, r) => n + r.total_cost, 0) - vendorPayments.filter((v) => ids.has(v.purchase_id)).reduce((n, v) => n + v.amount, 0));
      const block = correctionBlock(want, rows, { stockOf: (id) => retailStockById?.get(id) ?? 0, owedOnGrn: owed, onCredit }, ret.value + ret.vat);
      if (block) return { ok: false, reason: block };
      const when = Date.now();
      // Paid GRNs: the supplier refunds the same account (drawer cash goes to the safe, so open shifts are not disturbed).
      const refundTo = g.paid_from === "drawer" ? "safe" : g.paid_from;
      const payment_method: PaymentMethod = refundTo === "bank" ? "bank" : "cash";
      const negative: Purchase[] = ret.rows.map((d) => ({
        ...d, store_id: currentStoreId, date: when, supplier: g.supplier, payment_method, voucher_id: g.id, goods_receipt_id: g.id,
        invoice_no: g.invoice_no, paid_from: refundTo, ...(g.vendor_id ? { vendor_id: g.vendor_id } : {}), ...(onCredit ? { on_credit: true } : {}),
      }));
      const total = ret.value + ret.vat;
      if (!onCredit && total) { if (payment_method === "bank") adjustBank((b) => b + total); else adjustCash((c) => c + total); }
      setPurchases((prev) => [...negative.filter((r) => !prev.some((p) => p.id === r.id)), ...prev]);
      const entry = { id: returnId, at: when, by: currentUser.id, by_name: currentUser.full_name, approved_by: approver_id, reason: reason.trim(), lines: ret.rows.filter((r) => !r.vat_line).map((r) => ({ item_id: r.product_id ?? r.raw_id, name: r.raw_name, pieces: -r.qty, cost: -r.total_cost })), vat: ret.vat };
      setGoodsReceipts((prev) => prev.map((x) => x.id === g.id ? {
        ...x, returns: [...(x.returns ?? []), entry],
        ...(full ? { status: "reversed" as const, reversed_at: when, reversed_by: approver_id, reversal_reason: reason.trim() } : {}),
        updated_at: when,
      } : x));
      return { ok: true, value: total };
    },
    decideGrnPrice(grnId, requestId, approve) {
      if (!currentUser || !can("grn.approve")) return { ok: false, reason: "Only a supervisor or the owner can approve prices" };
      const g = goodsReceipts.find((x) => x.id === grnId && x.store_id === currentStoreId);
      const req = g?.price_requests?.find((r) => r.id === requestId && r.status === "pending");
      if (!g || !req) return { ok: false, reason: "Request not found" };
      const when = Date.now();
      if (approve) setProducts((prev) => prev.map((p) => p.id === req.item_id && p.store_id === g.store_id ? { ...repriced(p, req.price, currentUser?.full_name ?? ""), updated_at: when } : p));
      setGoodsReceipts((prev) => prev.map((x) => x.id === g.id ? { ...x, price_requests: (x.price_requests ?? []).map((r) => r.id === requestId ? { ...r, status: approve ? "approved" as const : "rejected" as const, decided_by: currentUser.id, decided_at: when } : r), updated_at: when } : x));
      return { ok: true };
    },
    quickAddProduct(input) {
      if (!currentStoreId || !can("grn.receive") || !input.name.trim() || !Number.isSafeInteger(input.price) || input.price <= 0) return null;
      const code = input.barcode?.trim();
      if (code && products.some((p) => p.store_id === currentStoreId && !p.archived_at && (p.barcode === code || p.sku === code))) return null;
      const pack = normalizePack(input.pack_unit, input.pack_size);
      // New items start at zero stock: the GRN being posted brings them in.
      const prod: Product = {
        id: `p${crypto.randomUUID()}`, store_id: currentStoreId, name: input.name.trim(), description: "", price: input.price,
        category: input.category?.trim() || "General", emoji: "📦", gradient: "from-orange-400 to-rose-500", updated_at: Date.now(),
        direct_sale: true, opening_stock: 0, cost_price: 0, unit: input.unit ?? "pcs",
        ...(code ? { barcode: code } : {}), ...(input.department ? { department: input.department } : {}),
        ...(input.image?.startsWith("/api/public/images/") ? { image: input.image } : {}),
        ...(pack.pack_unit ? { pack_unit: pack.pack_unit, pack_size: pack.pack_size } : {}),
      };
      setProducts((prev) => [...prev, prod]);
      return prod;
    },
    recordPurchaseVoucher({ supplier, vendor_id, on_credit, terms_days, payment_method, account, invoice_no, lines }) {
      if (!currentStoreId || !can("finance.edit") || !supplier.trim()) return null;
      const total = voucherTotal(lines);
      if (total == null) return null;
      const paidFrom: AccountId = account && isAccountId(account) ? account : payment_method;
      if (!on_credit && shortfall(treasuries[currentStoreId], paidFrom, total)) return null;
      const retailMode = isRetail(store?.business_type);
      const resolved = lines.map((l) => ({
        line: l,
        product: products.find((p) => p.id === l.item_id && p.store_id === currentStoreId && !p.archived_at),
        raw: retailMode ? undefined : rawMaterials.find((r) => r.id === l.item_id && r.store_id === currentStoreId),
      }));
      if (resolved.some((r) => !r.product && !r.raw)) return null;
      const voucher_id = crypto.randomUUID();
      const when = Date.now();
      // Raw materials: apply every line in one update so repeated items accumulate correctly.
      setRawMaterials((prev) => prev.map((r) => {
        let cur = r;
        for (const x of resolved) if (x.raw?.id === r.id) {
          const stock = cur.stock + x.line.qty;
          cur = { ...cur, stock, avg_cost: stock > 0 ? Math.round((cur.avg_cost * cur.stock + x.line.total_cost) / stock) : cur.avg_cost };
        }
        return cur;
      }));
      // Hospitality resale goods (drinks, cigarettes) become ready-to-sell stock batches with no kitchen ingredients.
      if (!retailMode) {
        const resale: CookingBatch[] = resolved.filter((x) => x.product && Number.isInteger(x.line.qty) && x.line.qty > 0).map((x, i) => ({
          id: `B-${when}-${i}`, store_id: currentStoreId, product_id: x.product!.id, ingredients: [], labor_cost: 0, plates: x.line.qty,
          raw_cost: x.line.total_cost, unit_cost: Math.round(x.line.total_cost / x.line.qty), plates_remaining: x.line.qty, created_at: when,
        }));
        if (resale.length) setBatches((prev) => [...resale, ...prev]);
      }
      const priceUpdates = new Map<string, number>();
      for (const x of resolved) if (x.product && x.line.new_price != null && Number.isSafeInteger(x.line.new_price) && x.line.new_price > 0) priceUpdates.set(x.product.id, x.line.new_price);
      if (priceUpdates.size) setProducts((prev) => prev.map((p) => priceUpdates.has(p.id) ? { ...repriced(p, priceUpdates.get(p.id)!, currentUser?.full_name ?? ""), updated_at: when } : p));
      if (!on_credit) adjustAccount(paidFrom, -total);
      const rows: Purchase[] = resolved.map((x) => ({
        id: uid("PO"), store_id: currentStoreId, date: when, supplier: supplier.trim(),
        raw_id: x.product ? "" : x.raw!.id, raw_name: x.product?.name ?? x.raw?.name ?? "", ...(x.product ? { product_id: x.product.id } : {}),
        qty: x.line.qty, total_cost: x.line.total_cost, payment_method: methodOf(paidFrom), ...(on_credit ? {} : { account: paidFrom }), shift_id: activeShift?.id, voucher_id,
        ...(invoice_no?.trim() ? { invoice_no: invoice_no.trim() } : {}),
        ...(vendor_id ? { vendor_id } : {}),
        ...(on_credit ? { on_credit: true, due_date: dueDate(when, terms_days ?? 0) } : {}),
      }));
      setPurchases((prev) => [...rows, ...prev]);
      return { voucher_id, total, count: rows.length };
    },
    recordExpense({ category, amount, description, payment_method, account, date }) {
      if (!currentStoreId || !can("finance.edit") || !Number.isSafeInteger(amount) || amount <= 0) return null;
      const paidFrom: AccountId = account && isAccountId(account) ? account : payment_method;
      if (shortfall(treasuries[currentStoreId], paidFrom, amount)) return null;
      const exp: Expense = { id: `EX-${Date.now()}`, store_id: currentStoreId, date: date ?? Date.now(), category, amount, description, payment_method: methodOf(paidFrom), account: paidFrom, shift_id: activeShift?.id };
      setExpenses((prev) => [exp, ...prev]);
      adjustAccount(paidFrom, -amount);
      return exp;
    },
    recordShiftPayment({ category, amount, description, payment_method, account, approver_id, approver_pin }) {
      if (!currentUser || currentUser.role !== "staff" || !currentStoreId || !can("shift.manage")) return { ok: false, reason: "Not allowed" };
      if (!activeShift || activeShift.cashier_id !== currentUser.id) return { ok: false, reason: "Only the shift cashier records payments on the shift" };
      if (!Number.isSafeInteger(amount) || amount <= 0) return { ok: false, reason: "Enter an amount above 0" };
      if (description.trim().length < 3) return { ok: false, reason: "Say what the payment was for" };
      let approved_by: string | undefined;
      if (!can("finance.edit")) {
        // A cashier cannot spend alone: a supervisor or the owner approves each payment with their PIN.
        const approver = profiles.find((p) => p.id === approver_id && p.role === "staff" && !p.disabled);
        const role = approver?.memberships?.find((m) => m.store_id === activeShift.store_id)?.staff_role ?? (approver?.store_id === activeShift.store_id ? approver.staff_role : undefined);
        if (!approver || (role !== "owner" && role !== "supervisor")) return { ok: false, reason: "A supervisor or the owner must approve the payment" };
        if (!secretMatches(approver.staff_pin, approver_pin ?? "", approver.id, "staff_pin")) return { ok: false, reason: "Wrong approver PIN" };
        approved_by = approver.full_name;
      }
      const paidFrom: AccountId = account && isAccountId(account) ? account : payment_method;
      const lack = shortfall(treasuries[currentStoreId], paidFrom, amount);
      if (lack) return { ok: false, reason: lack };
      const exp: Expense = {
        id: `EX-${Date.now()}`, store_id: currentStoreId, date: Date.now(), category, amount, description: description.trim(), payment_method: methodOf(paidFrom), account: paidFrom,
        shift_id: activeShift.id, recorded_by: currentUser.full_name, ...(approved_by ? { approved_by } : {}),
      };
      setExpenses((prev) => [exp, ...prev]);
      adjustAccount(paidFrom, -amount);
      return { ok: true, value: exp };
    },
    fundTransfers: fundTransfers.filter((t) => t.store_id === currentStoreId),
    accounts: accountRows(treasury),
    balanceAdjustments: currentStoreId ? balanceAdjustments.filter((a) => a.store_id === currentStoreId).sort((a, b) => b.created_at - a.created_at) : [],
    lossClears: currentStoreId && hasStaffRole("owner") ? lossClears.filter((c) => c.store_id === currentStoreId).sort((a, b) => b.created_at - a.created_at) : [],
    itemImports: currentStoreId && hasStaffRole("owner") ? itemImports.filter((i) => i.store_id === currentStoreId).sort((a, b) => b.created_at - a.created_at) : [],
    setAccountBalance(account, amount, reason) {
      if (!currentStoreId || !currentUser || !hasStaffRole("supervisor")) return { ok: false, reason: "Only a supervisor or the owner can set a balance" };
      const now = Date.now();
      const plan = planBalanceSet(treasuries[currentStoreId], { store_id: currentStoreId, account, amount, reason, by_id: currentUser.id, by_name: currentUser.full_name, now, newId: () => crypto.randomUUID() });
      if (!plan.ok) return plan;
      setTreasuries((prev) => ({ ...prev, [currentStoreId]: withBalance(prev[currentStoreId], account, amount) }));
      setBalanceAdjustments((prev) => [plan.row, ...prev]);
      if (!hasStaffRole("owner")) {
        for (const boss of scopedProfiles.filter((p) => p.role === "staff" && p.staff_role === "owner")) {
          pushNotification({ store_id: currentStoreId, user_id: boss.id, kind: "info", title: "Account balance set", body: `${currentUser.full_name} set ${ACCOUNT_LABEL[account]} to ${formatTZS(amount)} (was ${formatTZS(plan.row.before)}): ${plan.row.reason}` });
        }
      }
      return { ok: true };
    },
    transferBetween(from, to, amount) {
      if (!currentStoreId || !currentUser || !hasStaffRole("supervisor")) return { ok: false, reason: "Only a supervisor or the owner can move money between accounts" };
      if (!isAccountId(from) || !isAccountId(to) || from === to) return { ok: false, reason: "Choose two different accounts" };
      if (!Number.isSafeInteger(amount) || amount <= 0) return { ok: false, reason: "Enter a whole amount above 0" };
      const lack = shortfall(treasuries[currentStoreId], from, amount);
      if (lack) return { ok: false, reason: lack };
      setTreasuries((prev) => ({ ...prev, [currentStoreId]: applyDelta(applyDelta(prev[currentStoreId], from, -amount), to, amount) }));
      setFundTransfers((prev) => [{ id: crypto.randomUUID(), store_id: currentStoreId, shift_id: activeShift?.id, amount, from: methodOf(from), to: methodOf(to), from_account: from, to_account: to, created_at: Date.now(), by_name: currentUser.full_name }, ...prev]);
      return { ok: true };
    },
    transferFunds(from, amount) {
      if (!currentStoreId || !Number.isSafeInteger(amount) || amount <= 0) return false;
      const t = treasuries[currentStoreId] ?? { cash: 0, bank: 0 };
      if (from === "cash") {
        if (t.cash < amount) return false;
        setTreasuries((prev) => ({ ...prev, [currentStoreId]: { cash: prev[currentStoreId].cash - amount, bank: prev[currentStoreId].bank + amount } }));
      } else {
        if (t.bank < amount) return false;
        setTreasuries((prev) => ({ ...prev, [currentStoreId]: { cash: prev[currentStoreId].cash + amount, bank: prev[currentStoreId].bank - amount } }));
      }
      setFundTransfers((prev) => [{ id: crypto.randomUUID(), store_id: currentStoreId, shift_id: activeShift?.id, amount, from, created_at: Date.now(), by_name: currentUser?.full_name }, ...prev]);
      return true;
    },
    availablePlates(product_id) {
      if (retailStockById) return retailStockById.get(product_id) ?? 0;
      const fromPlates = batchPlatesById.get(product_id) ?? null;
      if (!currentStoreId || !potTotalsNow) return fromPlates;
      const fromPots = platesFromPots(product_id, menuPortionMappings, potTotalsNow, currentStoreId);
      if (fromPots === null) return fromPlates;
      return fromPots;
    },
    myOpenShifts,
    selectShift(id) {
      if (!myOpenShifts.some((x) => x.id === id)) return false;
      setActiveShiftId(id);
      return true;
    },
    openShift(opening_float) {
      if (!currentUser || currentUser.role !== "staff" || !currentStoreId) return null;
      if (activeShift || !can("shift.manage") || !Number.isSafeInteger(opening_float) || opening_float < 0) return null;
      const s: Shift = {
        id: `SH-${Date.now()}`, store_id: currentStoreId, cashier_id: currentUser.id, cashier_name: currentUser.full_name,
        opened_at: trueNow(), opening_float, opened_on: currentDeviceLabel(),
      };
      setShifts((prev) => [s, ...prev]);
      setActiveShiftId(s.id);
      // Opening float is counted existing cash, not new income.
      return s;
    },
    resolveStockLosses(lines, approver_id, pin) {
      if (!activeShift || !currentUser || activeShift.cashier_id !== currentUser.id) return { ok: false, reason: "Only the shift cashier can submit the count" };
      const approver = profiles.find((p) => p.id === approver_id && p.role === "staff" && !p.disabled);
      const role = approver?.memberships?.find((m) => m.store_id === activeShift.store_id)?.staff_role ?? (approver?.store_id === activeShift.store_id ? approver.staff_role : undefined);
      if (!approver || (role !== "owner" && role !== "supervisor")) return { ok: false, reason: "A supervisor or the owner must approve stock losses" };
      if (!secretMatches(approver.staff_pin, pin, approver.id, "staff_pin")) return { ok: false, reason: "Wrong approver PIN" };
      if (lines.some((l) => l.counted < l.expected && (!l.disposition || (l.disposition !== "spoilage" && !(l.charges?.length))))) return { ok: false, reason: "Choose who is responsible for every missing item" };
      const now = Date.now();
      const clean = lines.map((l) => l.counted < l.expected ? { ...l, approved_by: approver.full_name } : l);
      setShifts((prev) => prev.map((x) => x.id === activeShift.id ? { ...x, stock_counts: clean, updated_at: now } : x));
      return { ok: true };
    },
    staffDebtPayments: currentStoreId ? staffDebtPayments.filter((p) => p.store_id === currentStoreId).sort((a, b) => b.created_at - a.created_at) : [],
    roster: rosterHere,
    rosterPolicy,
    planDay(staffId, date, pick) {
      const actor = rosterActor();
      const target = profiles.find((p) => p.id === staffId && p.role === "staff" && !p.disabled && (p.store_id === currentStoreId || (p.memberships ?? []).some((m) => m.store_id === currentStoreId)));
      if (!actor || !currentStoreId || !target) return { ok: false, reason: "Staff not found" };
      if (!validDate(date)) return { ok: false, reason: "Choose a valid day" };
      const block = rosterBlock(actor, { id: staffId, role: roleAt(target, currentStoreId) ?? target.staff_role ?? "cashier" }, "cell");
      if (block) return { ok: false, reason: block };
      const old = rosterHere.find((r): r is CellRow => r.kind === "cell" && r.id === cellId(staffId, date));
      const today = dateIn(trueNow(), rosterPolicy.tz);
      if (actor.role !== "owner" && (date < today || (old && old.date < today))) return { ok: false, reason: "Only the owner can change a day that has already begun" };
      let chosen: { type: ShiftTypeRow } | "off" | "clear";
      if (typeof pick === "string") chosen = pick;
      else {
        const type = rosterHere.find((r): r is ShiftTypeRow => r.kind === "type" && r.id === pick.typeId && !r.archived);
        if (!type) return { ok: false, reason: "That shift time no longer exists" };
        chosen = { type };
      }
      putRoster([cellFor({ staffId, storeId: currentStoreId, byId: actor.id, by: actor.name }, date, chosen, rosterPolicy, trueNow())]);
      return { ok: true };
    },
    copyRosterWeek(fromWeek, weeks, staffIds) {
      const actor = rosterActor();
      if (!actor || !currentStoreId) return { ok: false, reason: "Not allowed" };
      if (!validDate(fromWeek) || !Number.isInteger(weeks) || weeks < 1 || weeks > 8) return { ok: false, reason: "Choose 1 to 8 weeks" };
      const allowed = staffIds.filter((id) => {
        const t = profiles.find((p) => p.id === id && p.role === "staff" && !p.disabled);
        return !!t && !rosterBlock(actor, { id, role: roleAt(t, currentStoreId) ?? t.staff_role ?? "cashier" }, "cell");
      });
      const cells = rosterHere.filter((r): r is CellRow => r.kind === "cell");
      const rows = copyWeek(cells, allowed, fromWeek, weeks, { storeId: currentStoreId, byId: actor.id, by: actor.name }, dateIn(trueNow(), rosterPolicy.tz), trueNow());
      if (rows.length) putRoster(rows);
      return { ok: true, count: rows.length };
    },
    saveShiftType(input) {
      const actor = rosterActor();
      if (!actor || actor.role !== "owner" || !currentStoreId) return { ok: false, reason: "Only the owner can change shift times" };
      const name = input.name.trim();
      if (!name || name.length > 30) return { ok: false, reason: "Give the shift a short name" };
      if (!validClock(input.start) || !validClock(input.end)) return { ok: false, reason: "Choose a start and an end time" };
      const old = input.id ? rosterHere.find((r): r is ShiftTypeRow => r.kind === "type" && r.id === input.id) : undefined;
      if (rosterHere.some((r) => r.kind === "type" && r.id !== old?.id && !r.archived && !input.archived && r.name.toLowerCase() === name.toLowerCase())) return { ok: false, reason: "There is already a shift with this name" };
      putRoster([{ id: old?.id ?? crypto.randomUUID(), store_id: currentStoreId, kind: "type", name, start: input.start, end: input.end, archived: input.archived ?? old?.archived, updated_at: trueNow() }]);
      return { ok: true };
    },
    saveRosterPolicy(patch) {
      const actor = rosterActor();
      if (!actor || actor.role !== "owner" || !currentStoreId) return { ok: false, reason: "Only the owner can change this" };
      if (!Number.isInteger(patch.grace_min) || patch.grace_min < 0 || patch.grace_min > 120) return { ok: false, reason: "Grace time is 0 to 120 minutes" };
      if (!validZone(patch.tz)) return { ok: false, reason: "Choose a time zone" };
      putRoster([{ id: policyId(currentStoreId), store_id: currentStoreId, kind: "policy", grace_min: patch.grace_min, tz: patch.tz, by_id: actor.id, updated_at: trueNow() }]);
      return { ok: true };
    },
    excuseDay(staffId, date, reason) {
      const actor = rosterActor();
      const target = profiles.find((p) => p.id === staffId && p.role === "staff");
      if (!actor || !currentStoreId || !target) return { ok: false, reason: "Staff not found" };
      const block = rosterBlock(actor, { id: staffId, role: roleAt(target, currentStoreId) ?? target.staff_role ?? "cashier" }, "excuse");
      if (block) return { ok: false, reason: block };
      const why = reason.trim();
      if (!why || why.length > 200 || !validDate(date)) return { ok: false, reason: "Choose the day and give a reason" };
      const at = trueNow();
      putRoster([{ id: excuseId(staffId, date), store_id: currentStoreId, kind: "excuse", staff_id: staffId, date, reason: why, by_id: actor.id, by: actor.name, at, updated_at: at }]);
      return { ok: true };
    },
    withdrawExcuse(staffId, date) {
      const actor = rosterActor();
      const target = profiles.find((p) => p.id === staffId && p.role === "staff");
      const old = rosterHere.find((r): r is ExcuseRow => r.kind === "excuse" && r.id === excuseId(staffId, date));
      if (!actor || !target || !old) return { ok: false, reason: "Excuse not found" };
      const block = rosterBlock(actor, { id: staffId, role: roleAt(target, currentStoreId) ?? target.staff_role ?? "cashier" }, "excuse");
      if (block) return { ok: false, reason: block };
      putRoster([{ ...old, withdrawn: true, updated_at: trueNow() }]);
      return { ok: true };
    },
    clockPress(dir) {
      if (!currentUser || currentUser.role !== "staff" || !currentStoreId) return { ok: false, reason: "Sign in as staff first" };
      const at = trueNow();
      const mine = rosterHere.filter((r): r is ClockRow => r.kind === "clock" && r.staff_id === currentUser.id).sort((a, b) => b.at - a.at)[0];
      if (mine && mine.dir === dir && at - mine.at < 60_000) return { ok: false, reason: "Already done a moment ago" };
      putRoster([{ id: crypto.randomUUID(), store_id: currentStoreId, kind: "clock", staff_id: currentUser.id, dir, at, updated_at: at }]);
      return { ok: true };
    },
    returnRecords: currentStoreId ? returnRecords.filter((r) => r.store_id === currentStoreId).sort((a, b) => b.created_at - a.created_at) : [],
    returnCases: returnCasesHere,
    returnRequests: currentStoreId && currentUser?.role === "staff" ? requestsOf(returnRequests, currentStoreId) : [],
    safeMovements: currentStoreId ? safeMovements.filter((m) => m.store_id === currentStoreId).sort((a, b) => b.created_at - a.created_at) : [],
    hotelRooms: currentStoreId ? hotelRooms.filter((r) => r.store_id === currentStoreId).sort((a, b) => a.room_no.localeCompare(b.room_no, undefined, { numeric: true })) : [],
    hotelStays: currentStoreId ? hotelStays.filter((x) => x.store_id === currentStoreId).sort((a, b) => b.check_in_at - a.check_in_at) : [],
    buffetRates: currentStoreId ? buffetRates.filter((r) => r.store_id === currentStoreId) : [],
    membershipPackages: currentStoreId ? membershipPackages.filter((r) => r.store_id === currentStoreId) : [],
    members: currentStoreId ? members.filter((r) => r.store_id === currentStoreId).sort((a, b) => b.expires_at - a.expires_at) : [],
    saveRoom({ id, room_no, room_type, building, nightly_rate }) {
      if (!currentStoreId || !canManageHotel(currentUser?.staff_role)) return { ok: false, reason: "Only a supervisor or owner can set up rooms" };
      const no = room_no.trim();
      if (!no) return { ok: false, reason: "Enter a room number" };
      if (!Number.isFinite(nightly_rate) || nightly_rate < 0) return { ok: false, reason: "Enter a valid nightly rate" };
      if (hotelRooms.some((r) => r.store_id === currentStoreId && r.id !== id && r.room_no.toLowerCase() === no.toLowerCase())) return { ok: false, reason: "That room number already exists" };
      const now = Date.now();
      const place = building?.trim();
      const row = { room_no: no, room_type: room_type.trim() || "Standard", nightly_rate: Math.round(nightly_rate), updated_at: now };
      setHotelRooms((prev) => id && prev.some((r) => r.id === id)
        ? prev.map((r) => { if (r.id !== id) return r; const { building: _old, ...rest } = r; return { ...rest, ...row, ...(place ? { building: place } : {}) }; })
        : [...prev, { id: crypto.randomUUID(), store_id: currentStoreId, ...row, ...(place ? { building: place } : {}), status: "available", created_at: now, updated_at: now }]);
      return { ok: true };
    },
    setRoomStatus(id, status) {
      if (!currentStoreId || !canCheckOut(currentUser?.staff_role)) return { ok: false, reason: "Not allowed" };
      const room = hotelRooms.find((r) => r.id === id && r.store_id === currentStoreId);
      if (!room) return { ok: false, reason: "Room not found" };
      if (room.status === "occupied" || status === "occupied") return { ok: false, reason: "Occupied rooms change only through check-in and check-out" };
      setHotelRooms((prev) => prev.map((r) => r.id === id ? { ...r, status, updated_at: Date.now() } : r));
      return { ok: true };
    },
    registerGuest(input) {
      if (!currentStoreId || currentUser?.role !== "staff") return { ok: false, reason: "Open this screen on a signed-in staff device" };
      const err = validateRegistration(input);
      if (err) return { ok: false, reason: err };
      if (!input.consent) return { ok: false, reason: "Ask the guest to agree to their ID details being kept" };
      const mine = hotelStays.filter((x) => x.store_id === currentStoreId);
      const dup = duplicateBlock(mine, input.id_number, !!input.allow_duplicate && !input.self_registered && canCheckOut(currentUser?.staff_role));
      if (dup) return { ok: false, reason: dup };
      const room = hotelRooms.find((r) => r.id === input.room_id && r.store_id === currentStoreId);
      if (!room || room.status !== "available") return { ok: false, reason: "That room is not available" };
      const now = Date.now();
      const arrived = input.self_registered ? now : checkInTime(input.check_in_at, now);
      const checkout = plannedCheckOut(arrived, input.nights);
      const payments: HotelStay["payments"] = [];
      const adv = input.advance;
      if (adv && adv.amount > 0) {
        if (input.self_registered || !canCheckOut(currentUser?.staff_role)) return { ok: false, reason: "Only the cashier or a supervisor can take room payments" };
        const amt = Math.round(adv.amount);
        if (!Number.isFinite(amt) || amt > room.nightly_rate * Math.max(1, Math.floor(input.nights))) return { ok: false, reason: "Payment is more than the room cost" };
        if (adv.tender === "mobile" && !adv.reference?.trim()) return { ok: false, reason: "Mobile payment reference required" };
        const res = _executeCashSale([{ product_id: `hotel-room:${room.room_no}`, name: `Room ${room.room_no} · ${input.guest_name.trim()}`, price: amt, qty: 1 }], amt, input.guest_name.trim(), adv.tender, adv.reference);
        if (!res.ok) return res;
        payments.push({ id: res.order.id, amount: amt, tender: adv.tender, ...(adv.reference?.trim() ? { reference: adv.reference.trim() } : {}), at: now, ...(currentUser?.full_name ? { by_name: currentUser.full_name } : {}) });
      }
      const stayId = crypto.randomUUID();
      const reg_no = guestRef(stayId, now);
      const day = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
      const dob = day(input.dob), idExpiry = day(input.id_expiry);
      const idIssue = day(input.id_issue);
      const idDetails = Object.fromEntries(Object.entries(input.id_details ?? {}).map(([k, v]) => [k, String(v).trim().slice(0, 80)] as const).filter(([, v]) => v !== "").slice(0, 12));
      const stay: HotelStay = {
        id: stayId, store_id: currentStoreId, room_id: room.id, room_no: room.room_no, ...(room.building ? { building: room.building } : {}),
        guest_name: input.guest_name.trim(), phone: input.phone.trim(), id_type: input.id_type, id_number: input.id_type === "nida" ? formatNida(input.id_number) : input.id_number.trim(),
        ...(input.given_names?.trim() ? { given_names: input.given_names.trim() } : {}), ...(input.last_name?.trim() ? { last_name: input.last_name.trim() } : {}),
        ...(dob ? { dob } : {}), ...(input.sex === "M" || input.sex === "F" ? { sex: input.sex } : {}), ...(idExpiry ? { id_expiry: idExpiry } : {}),
        ...(idIssue ? { id_issue: idIssue } : {}), ...(input.id_country?.trim() ? { id_country: input.id_country.trim().toUpperCase().slice(0, 40) } : {}), ...(input.residence?.trim() ? { residence: input.residence.trim().slice(0, 120) } : {}), ...(Object.keys(idDetails).length ? { id_details: idDetails } : {}),
        reg_no, consent_at: now, ...(currentUser?.full_name ? { registered_by: currentUser.full_name } : {}),
        ...(input.email?.trim() ? { email: input.email.trim() } : {}), ...(input.occupation?.trim() ? { occupation: input.occupation.trim() } : {}), ...(input.nationality?.trim() ? { nationality: input.nationality.trim() } : {}),
        guests: Math.max(1, Math.floor(input.guests || 1)), nightly_rate: room.nightly_rate, check_in_at: arrived, expected_check_out_at: checkout,
        status: "checked_in", ...(input.self_registered ? { self_registered: true } : {}), charges: [], payments, created_at: now, updated_at: now,
      };
      setHotelStays((prev) => [stay, ...prev]);
      setHotelRooms((prev) => prev.map((r) => r.id === room.id ? { ...r, status: "occupied", updated_at: now } : r));
      return { ok: true, value: { reg_no } };
    },
    addFolioCharge(stayId, label, amount) {
      if (!currentStoreId || !can("pos.sell")) return { ok: false, reason: "Not allowed" };
      if (!label.trim() || !Number.isFinite(amount) || amount <= 0) return { ok: false, reason: "Enter a description and amount" };
      const stay = hotelStays.find((x) => x.id === stayId && x.store_id === currentStoreId && x.status === "checked_in");
      if (!stay) return { ok: false, reason: "Guest is not checked in" };
      const now = Date.now();
      setHotelStays((prev) => prev.map((x) => x.id === stayId ? { ...x, charges: [...x.charges, { id: crypto.randomUUID(), label: label.trim(), amount: Math.round(amount), at: now, ...(currentUser?.full_name ? { by_name: currentUser.full_name } : {}) }], updated_at: now } : x));
      return { ok: true };
    },
    payFolio(stayId, amount, tender, reference) {
      if (!canCheckOut(currentUser?.staff_role)) return { ok: false, reason: "Only the cashier or a supervisor can take room payments" };
      const stay = hotelStays.find((x) => x.id === stayId && x.store_id === currentStoreId);
      if (!stay) return { ok: false, reason: "Guest not found" };
      const amt = Math.round(amount);
      if (!Number.isFinite(amt) || amt <= 0) return { ok: false, reason: "Enter an amount" };
      if (amt > folio(stay).balance) return { ok: false, reason: "Amount is more than the balance" };
      if (tender === "mobile" && !reference?.trim()) return { ok: false, reason: "Mobile payment reference required" };
      // Room-service bills are already recorded as sales owed by the guest, so money clears those first; only the rest is new room revenue.
      const open = orders.filter((o) => o.room_stay_id === stay.id && o.store_id === currentStoreId && o.payment_status === "unpaid" && !o.closed_out && !o.is_reversal)
        .sort((x, y) => x.created_at - y.created_at).map((o) => ({ id: o.id, outstanding: o.total_amount - (o.amount_paid ?? 0) }));
      const split = allocateFolioPayment(amt, open);
      const now = Date.now();
      let payId: string = crypto.randomUUID();
      if (split.room > 0) {
        const res = _executeCashSale([{ product_id: `hotel-room:${stay.room_no}`, name: `Room ${stay.room_no} · ${stay.guest_name}`, price: split.room, qty: 1 }], split.room, stay.guest_name, tender, reference);
        if (!res.ok) return res;
        payId = res.order.id;
      }
      if (split.orders.length) {
        const receipt_no = nextReceiptNo();
        const paidFor = new Map(split.orders.map((x) => [x.id, x.amount]));
        setOrders((prev) => prev.map((o) => {
          const pay = paidFor.get(o.id);
          if (!pay) return o;
          const paidTotal = (o.amount_paid ?? 0) + pay;
          const payment: OrderPayment = { id: uid("pay"), amount: pay, tender, reference: reference?.trim() || undefined, receipt_no, created_at: now, by_name: currentUser?.full_name ?? "" };
          return { ...o, amount_paid: paidTotal, payments: [...(o.payments ?? []), payment], payment_status: paidTotal >= o.total_amount ? "paid" : "unpaid", cash_paid: paidTotal, tender, reference: payment.reference ?? o.reference };
        }));
        const got = split.orders.reduce((n, x) => n + x.amount, 0);
        adjustAccount(accountForReceipt(tender), got);
      }
      setHotelStays((prev) => prev.map((x) => x.id === stayId ? { ...x, payments: [...x.payments, { id: payId, amount: amt, tender, ...(reference?.trim() ? { reference: reference.trim() } : {}), at: now, ...(currentUser?.full_name ? { by_name: currentUser.full_name } : {}) }], updated_at: now } : x));
      return { ok: true };
    },
    chargeToRoom({ stayId, items, kitchen_note, waiter_id }) {
      if (!currentStoreId || !can("pos.sell")) return { ok: false, reason: "Not allowed to sell" };
      const stay = hotelStays.find((x) => x.id === stayId && x.store_id === currentStoreId && x.status === "checked_in");
      if (!stay) return { ok: false, reason: "Guest is not checked in" };
      if (!items.length || items.some((i) => !Number.isFinite(i.price) || i.price < 0 || !Number.isFinite(i.qty) || i.qty <= 0)) return { ok: false, reason: "Invalid basket" };
      const tax = saleTax(items, store, taxCodeOf);
      items = tax.lines;
      const total = tax.total;
      if (total <= 0) return { ok: false, reason: "Invalid basket" };
      const now = Date.now();
      const id = nextOrderId();
      const receipt_no = nextReceiptNo();
      const order: Order = {
        id, store_id: currentStoreId, customer_id: "walkin", customer_name: stay.guest_name, items, total_amount: total, ...orderTaxFields(tax),
        status: "new", ...(kitchen_note?.trim() ? { kitchen_note: kitchen_note.trim() } : {}), delivery_type: "pickup", payment_status: "unpaid",
        created_at: now, receipt_no, cash_paid: 0, wallet_paid: 0, amount_paid: 0,
        cashier_id: currentUser?.id, cashier_name: currentUser?.full_name, shift_id: activeShift?.id,
        table_no: `Room ${stay.room_no}`, room_stay_id: stay.id, ...waiterFor(undefined, waiter_id),
      };
      setOrders((prev) => [order, ...prev]);
      consumePlates(items, currentStoreId, id);
      setHotelStays((prev) => prev.map((x) => x.id === stayId ? { ...x, charges: [...x.charges, { id: crypto.randomUUID(), label: `Room service · ${receipt_no}`, amount: Math.round(total), at: now, order_id: id, ...(currentUser?.full_name ? { by_name: currentUser.full_name } : {}) }], updated_at: now } : x));
      return { ok: true, order };
    },
    grantLateCheckout(stayId, hours) {
      if (!canManageHotel(currentUser?.staff_role)) return { ok: false, reason: "Only a supervisor or owner can allow late check-out" };
      const now = Date.now();
      setHotelStays((prev) => prev.map((x) => x.id === stayId && x.store_id === currentStoreId ? { ...x, late_checkout_until: now + Math.max(1, hours) * 3_600_000, updated_at: now } : x));
      return { ok: true };
    },
    checkOutGuest(stayId, override = false) {
      const stay = hotelStays.find((x) => x.id === stayId && x.store_id === currentStoreId);
      if (!stay) return { ok: false, reason: "Guest not found" };
      const block = checkOutBlock(stay, currentUser?.staff_role, override);
      if (block) return { ok: false, reason: block };
      const now = Date.now();
      setHotelStays((prev) => prev.map((x) => x.id === stayId ? { ...x, status: "checked_out", checked_out_at: now, ...(currentUser?.full_name ? { checked_out_by: currentUser.full_name } : {}), updated_at: now } : x));
      setHotelRooms((prev) => prev.map((r) => r.id === stay.room_id ? { ...r, status: "cleaning", updated_at: now } : r));
      return { ok: true };
    },
    saveBuffetRate({ id, name, price, season, active }) {
      if (!currentStoreId || !can("settings.manage")) return { ok: false, reason: "Only the owner can set buffet rates" };
      if (!name.trim() || !Number.isFinite(price) || price <= 0) return { ok: false, reason: "Enter a name and price per person" };
      const now = Date.now();
      const row = { name: name.trim(), price: Math.round(price), ...(season?.trim() ? { season: season.trim() } : {}), active, updated_at: now };
      setBuffetRates((prev) => id && prev.some((r) => r.id === id) ? prev.map((r) => r.id === id ? { ...r, ...row } : r) : [...prev, { id: crypto.randomUUID(), store_id: currentStoreId, created_at: now, ...row }]);
      return { ok: true };
    },
    saveMembershipPackage({ id, name, price, validity_days, discount_percent, perks, active }) {
      if (!currentStoreId || !canManageHotel(currentUser?.staff_role)) return { ok: false, reason: "Only a supervisor or owner can set packages" };
      if (!name.trim() || !Number.isFinite(price) || price < 0 || !Number.isFinite(validity_days) || validity_days < 1) return { ok: false, reason: "Enter a name, price and days valid" };
      const now = Date.now();
      const row = { name: name.trim(), price: Math.round(price), validity_days: Math.floor(validity_days), discount_percent: Math.max(0, Math.min(100, discount_percent || 0)), ...(perks?.trim() ? { perks: perks.trim() } : {}), active, updated_at: now };
      setMembershipPackages((prev) => id && prev.some((r) => r.id === id) ? prev.map((r) => r.id === id ? { ...r, ...row } : r) : [...prev, { id: crypto.randomUUID(), store_id: currentStoreId, created_at: now, ...row }]);
      return { ok: true };
    },
    sellMembership({ full_name, phone, id_number, package_id, tender, reference }) {
      if (!canCheckOut(currentUser?.staff_role)) return { ok: false, reason: "Only the cashier or a supervisor can sell memberships" };
      const pkg = membershipPackages.find((x) => x.id === package_id && x.store_id === currentStoreId && x.active);
      if (!pkg) return { ok: false, reason: "Choose a package" };
      if (full_name.trim().length < 3 || !/^\+?\d[\d\s-]{7,16}\d$/.test(phone.trim())) return { ok: false, reason: "Enter the member's name and phone" };
      const res = pkg.price > 0 ? _executeCashSale([{ product_id: `membership:${pkg.id}`, name: `Membership · ${pkg.name}`, price: pkg.price, qty: 1 }], pkg.price, full_name.trim(), tender, reference) : null;
      if (res && !res.ok) return res;
      const now = Date.now();
      const key = phone.replace(/\D/g, "").replace(/^0/, "255");
      const current = members.filter((m) => m.store_id === currentStoreId && m.phone.replace(/\D/g, "").replace(/^0/, "255") === key && m.expires_at > now).sort((a, b) => b.expires_at - a.expires_at)[0];
      const starts = current ? current.expires_at : now;
      setMembers((prev) => [{ id: crypto.randomUUID(), store_id: currentStoreId!, full_name: full_name.trim(), phone: phone.trim(), ...(id_number?.trim() ? { id_number: id_number.trim() } : {}), package_id: pkg.id, starts_at: starts, expires_at: starts + pkg.validity_days * DAY, paid_amount: pkg.price, created_at: now, updated_at: now }, ...prev]);
      return { ok: true };
    },
    recordSafeMovement({ kind, amount, reference, note, owner_id, owner_pin }) {
      if (!currentStoreId || !currentUser) return { ok: false, reason: "No store selected" };
      if (!hasStaffRole("supervisor")) return { ok: false, reason: "Only a supervisor or the owner can move safe cash" };
      const amt = Math.round(amount);
      const mine = safeMovements.filter((m) => m.store_id === currentStoreId);
      const bal = safeBalance(shifts.filter((x) => x.store_id === currentStoreId), expenses.filter((e) => e.store_id === currentStoreId), mine, purchases.filter((p) => p.store_id === currentStoreId));
      const err = validMovement(amt, kind, reference, bal.expected);
      if (err) return { ok: false, reason: err };
      let confirmed_by: string | undefined;
      if (kind === "owner") {
        const owner = profiles.find((p) => p.id === owner_id && p.role === "staff" && !p.disabled);
        const role = owner?.memberships?.find((m) => m.store_id === currentStoreId)?.staff_role ?? (owner?.store_id === currentStoreId ? owner.staff_role : undefined);
        if (!owner || role !== "owner") return { ok: false, reason: "Choose the owner receiving the cash" };
        if (owner.id === currentUser.id) return { ok: false, reason: "The owner cannot hand cash to themselves" };
        if (!secretMatches(owner.staff_pin, owner_pin, owner.id, "staff_pin")) return { ok: false, reason: "Wrong owner PIN" };
        confirmed_by = owner.full_name;
      } else {
        const t = treasuries[currentStoreId] ?? { cash: 0, bank: 0 };
        if (t.cash < amt) return { ok: false, reason: "Treasury cash is lower than this deposit" };
        setTreasuries((prev) => ({ ...prev, [currentStoreId]: { cash: prev[currentStoreId].cash - amt, bank: prev[currentStoreId].bank + amt } }));
        setFundTransfers((prev) => [{ id: crypto.randomUUID(), store_id: currentStoreId, amount: amt, from: "cash", created_at: Date.now(), by_name: currentUser.full_name }, ...prev]);
      }
      setSafeMovements((prev) => [{ id: crypto.randomUUID(), store_id: currentStoreId, kind, amount: amt, reference: reference?.trim() || undefined, note: note?.trim() || undefined, recorded_by: currentUser.full_name, confirmed_by, created_at: Date.now() }, ...prev]);
      return { ok: true };
    },
    chargeStaff(staffId, items) {
      if (!currentUser || !currentStoreId || !isRetail(store?.business_type) || !canApproveRefund(currentUser.staff_role)) return { ok: false, reason: "A supervisor or the owner must approve staff credit" };
      const person = profiles.find((p) => p.id === staffId && p.role === "staff" && !p.disabled);
      if (!person || staffId === currentUser.id) return { ok: false, reason: "Someone else must approve your own credit" };
      if (!items.length || items.some((i) => !(i.qty > 0) || !(i.price >= 0))) return { ok: false, reason: "Invalid basket" };
      const stock = retailStockMap(products.filter((p) => p.store_id === currentStoreId), purchases.filter((p) => p.store_id === currentStoreId), orders.filter((o) => o.store_id === currentStoreId), restockedHere);
      if (items.some((i) => i.qty > (stock.get(i.product_id) ?? 0))) return { ok: false, reason: "Not enough stock" };
      const total = Math.round(items.reduce((n, i) => n + i.price * i.qty, 0));
      const month = new Date().toISOString().slice(0, 7);
      const taken = orders.reduce((n, o) => o.staff_debtor_id === staffId && new Date(o.created_at).toISOString().slice(0, 7) === month ? n + o.total_amount : n, 0);
      if (taken + total > STAFF_CREDIT_LIMIT) return { ok: false, reason: `Monthly staff credit limit is TZS ${STAFF_CREDIT_LIMIT.toLocaleString()}; ${taken.toLocaleString()} already used` };
      const order: Order = {
        id: nextOrderId(), receipt_no: nextReceiptNo(), store_id: currentStoreId, customer_id: "walkin", customer_name: person.full_name, staff_debtor_id: staffId,
        items, total_amount: total, ...orderTaxFields(saleTax(items, store, taxCodeOf)),
        cost_amount: Math.round(items.reduce((n, i) => { const p = products.find((p) => p.id === i.product_id); return n + (p ? retailUnitCost(p, purchases.filter((r) => r.store_id === currentStoreId)) * i.qty : 0); }, 0)),
        status: "completed", payment_status: "paid", delivery_type: "pickup", created_at: Date.now(), cash_paid: 0, wallet_paid: 0, cash_delta: 0, bank_delta: 0, tender: "cash",
        shift_id: activeShift?.id, cashier_id: currentUser.id, cashier_name: currentUser.full_name,
      };
      setOrders((prev) => [order, ...prev]);
      return { ok: true, order };
    },
    decideReturn(caseId, input) {
      if (!currentStoreId || !currentUser || !can("grn.receive")) return { ok: false, reason: "Only the GRN manager, a supervisor or the owner can inspect returned goods" };
      const mine = returnRecords.filter((r) => r.store_id === currentStoreId);
      const c = returnCasesHere.find((x) => x.id === caseId);
      if (!c) return { ok: false, reason: "Return not found" };
      if (decisionByCase(mine).has(caseId)) return { ok: false, reason: "This return was already decided" };
      const res = buildDecision(c, input, { id: currentUser.id, name: currentUser.full_name }, Date.now());
      if (!res.ok) return res;
      setReturnRecords((prev) => [res.record, ...prev]);
      const lossValue = Math.round((res.record.writeoff_qty + res.record.supplier_qty) * res.record.unit_cost);
      if (lossValue > 0) for (const person of scopedProfiles.filter((p) => p.role === "staff" && !p.disabled && p.id !== currentUser.id && canApproveRefund(p.staff_role))) pushNotification({ store_id: currentStoreId, user_id: person.id, kind: "info", title: "Returned goods lost", body: `${currentUser.full_name}: ${res.record.writeoff_qty > 0 ? `${res.record.writeoff_qty} × ${c.name} written off (${res.record.loss_reason})` : ""}${res.record.writeoff_qty > 0 && res.record.supplier_qty > 0 ? ", " : ""}${res.record.supplier_qty > 0 ? `${res.record.supplier_qty} × ${c.name} sent to ${res.record.supplier}` : ""} · TZS ${lossValue.toLocaleString()} at cost` });
      return { ok: true };
    },
    settleReturn(caseId, input) {
      if (!currentStoreId || !currentUser || !can("grn.approve")) return { ok: false, reason: "Only a supervisor or the owner can record money from a supplier" };
      const mine = returnRecords.filter((r) => r.store_id === currentStoreId);
      const d = decisionByCase(mine).get(caseId);
      if (!d) return { ok: false, reason: "Return not found" };
      if (settlementByCase(mine).has(caseId)) return { ok: false, reason: "The supplier's answer is already recorded" };
      if (input.outcome === "credited" && (input.account ?? input.method) === "cash" && !activeShift) return { ok: false, reason: "Open a shift to take cash into the drawer, or choose bank" };
      const res = buildSettlement(d, { ...input, shift_id: activeShift?.id }, { id: currentUser.id, name: currentUser.full_name }, Date.now());
      if (!res.ok) return res;
      setReturnRecords((prev) => [res.record, ...prev]);
      if (res.record.amount > 0) adjustAccount(res.record.account ?? res.record.method, res.record.amount);
      return { ok: true };
    },
    wasteStock(productId, qty, reason) {
      const res = recordWaste([{ productId, qty, reason }]);
      return res.ok ? { ok: true } : res;
    },
    wasteStockBatch(lines) {
      return recordWaste(lines);
    },
    deleteGrnDraft(grnId) {
      if (!can("grn.receive")) return;
      setGoodsReceipts((prev) => prev.map((g) => (g.id === grnId && g.status === "draft" ? { ...g, deleted: true, updated_at: Date.now() } : g)));
    },
    receiveExchange(grnId, returnId) {
      const g = goodsReceipts.find((x) => x.id === grnId && x.store_id === currentStoreId);
      const entry = g?.returns?.find((r) => r.id === returnId);
      if (!g || !entry || entry.id === "rev" || entry.exchanged_at || !can("grn.receive")) return { ok: false, reason: "Nothing to receive" };
      const now = Date.now();
      const back = purchases.filter((p) => p.goods_receipt_id === grnId && p.return_id === returnId).map((p): Purchase => ({ ...p, id: `${p.id}:exchange`, qty: -p.qty, total_cost: -p.total_cost, date: now, return_id: undefined }));
      if (!back.length) return { ok: false, reason: "Return records not found" };
      // The return refunded a paid GRN; taking the goods back hands that money to the supplier again.
      const total = back.reduce((n, p) => n + p.total_cost, 0);
      if (g.paid_from !== "credit" && total) { if (g.paid_from === "bank") adjustBank((b) => b - total); else adjustCash((c) => c - total); }
      setPurchases((prev) => [...back.filter((r) => !prev.some((p) => p.id === r.id)), ...prev]);
      setGoodsReceipts((prev) => prev.map((x) => x.id === grnId ? { ...x, status: "posted", updated_at: now, returns: x.returns?.map((r) => (r.id === returnId ? { ...r, exchanged_at: now } : r)) } : x));
      return { ok: true };
    },
    assignBarcodes(productIds) {
      if (!currentStoreId || !can("grn.receive")) return;
      const need = products.filter((p) => p.store_id === currentStoreId && !p.archived_at && !p.barcode && (!productIds || productIds.includes(p.id)));
      const codes = nextBarcodes(products.filter((p) => p.store_id === currentStoreId).flatMap((p) => [p.barcode ?? "", p.sku ?? ""]), need.length);
      const byId = new Map(need.map((p, i) => [p.id, codes[i]]));
      setProducts((prev) => prev.map((p) => (byId.has(p.id) && !p.barcode ? { ...p, barcode: byId.get(p.id), updated_at: Date.now() } : p)));
    },
    markLabelled(productIds) {
      if (!can("grn.receive")) return;
      const ids = new Set(productIds);
      { const now = Date.now(); setProducts((prev) => prev.map((p) => (ids.has(p.id) ? { ...p, label_price: p.price, label_printed_at: now, updated_at: now } : p))); }
    },
    adjustStock(lines, reason) {
      if (!currentStoreId || !currentUser || !hasStaffRole("supervisor")) return { ok: false, reason: "Only a supervisor or the owner can adjust stock" };
      const mine = products.filter((p) => p.store_id === currentStoreId);
      const bought = purchases.filter((p) => p.store_id === currentStoreId);
      const stock = retailStockMap(mine, bought, orders.filter((o) => o.store_id === currentStoreId), restockedHere);
      // One count is one numbered sheet (same number series as wastage), so it can be printed.
      const { rows, sheet, no: sheetNo } = buildStockSheet({ storeId: currentStoreId, by: currentUser.full_name, reason, allowDecimals: false, now: Date.now(), products: mine, bought, stock, lines });
      if (!rows.length) return { ok: false, reason: "Nothing to change" };
      setPurchases((prev) => [...rows, ...prev]);
      const lost = rows.filter((r) => r.qty < 0);
      if (lost.length && !hasStaffRole("owner")) for (const boss of scopedProfiles.filter((p) => p.role === "staff" && p.staff_role === "owner")) pushNotification({ store_id: currentStoreId, user_id: boss.id, kind: "info", title: "Stock reduced", body: `${currentUser.full_name} reduced ${lost.length} items, TZS ${lost.reduce((n, r) => n + (r.loss_value ?? 0), 0).toLocaleString()} at cost: ${reason}` });
      return { ok: true, value: { id: sheet, no: sheetNo } };
    },
    applyItemImport(input) {
      if (!currentStoreId || !currentUser || !hasStaffRole("owner")) return { ok: false, reason: "Only the owner can update items from a file" };
      const kind: ImportKind = input.kind, now = Date.now(), storeId = currentStoreId;
      const check = { units: kind === "product" ? (TRADE_UNITS as readonly string[]) : RAW_UNIT_LIST, validTax: (c: string) => validTaxCode(c) };
      const file = input.file_name.trim().slice(0, 120) || "file";
      const changes: ItemImport["changes"] = [], added_ids: string[] = [], touched = new Set<string>();
      let up = 0, down = 0, zeroed = 0, skipped = 0, sheet_id: string | undefined, sheet_no: number | undefined;
      const zero = new Set(input.zero);

      if (input.kind === "product") {
        const mine = products.filter((p) => p.store_id === storeId);
        const live = new Map(mine.filter((p) => !p.archived_at).map((p) => [p.id, p]));
        const bought = purchases.filter((p) => p.store_id === storeId);
        const stock = retailMode ? retailStockMap(mine, bought, orders.filter((o) => o.store_id === storeId), restockedHere) : null;
        const patches = new Map<string, Record<string, unknown>>();
        const counts = new Map<string, number>();
        for (const u of input.updates) {
          const p = live.get(u.id);
          if (!p) { skipped++; continue; }
          for (const c of u.changes) {
            const v = normalizeValue("product", c.field, c.after, check);
            if (v === null || (!retailMode && (c.field === "unit" || c.field === "cost" || c.field === "low_stock"))) { skipped++; continue; }
            if (c.field === "stock") { if (stock) counts.set(p.id, v as number); continue; }
            const key = keyOf("product", c.field)!;
            const before = c.field === "tax_code" ? (p.tax_code ?? (validTaxCode(store?.tax?.default_code) ? store!.tax!.default_code : "A")) : c.field === "unit" ? (p.unit ?? "pcs") : c.field === "low_stock" ? (p.low_stock_threshold ?? 0) : ((p as Record<string, unknown>)[key] ?? (c.field === "cost" ? 0 : ""));
            if (String(before) === String(v)) continue;
            patches.set(p.id, { ...patches.get(p.id), [key]: v });
            changes.push([p.id, c.field, before as string | number, v]);
            touched.add(p.id);
          }
        }
        if (stock) for (const id of zero) if (live.has(id)) counts.set(id, 0); else skipped++;
        let sheetRows: Purchase[] = [];
        if (counts.size) {
          const sheet = buildStockSheet({ storeId, by: currentUser.full_name, reason: `Import update: ${file}`, allowDecimals: true, now, products: mine, bought, stock: stock!, lines: [...counts].map(([productId, counted]) => ({ productId, counted })) });
          sheetRows = sheet.rows;
          if (sheetRows.length) { sheet_id = sheet.sheet; sheet_no = sheet.no; }
          for (const r of sheetRows) {
            if (zero.has(r.product_id ?? "")) zeroed++; else if (r.qty > 0) up++; else down++;
            touched.add(r.product_id ?? "");
          }
        }
        const nameTaken = new Set(mine.filter((p) => !p.archived_at).map((p) => p.name.trim().toLowerCase()));
        const codesTaken = new Set(mine.flatMap((p) => [p.barcode, p.sku]).filter(Boolean).map((c) => String(c).trim().toLowerCase()));
        const fresh: Product[] = [];
        for (const n of input.news) {
          const name = (n.name ?? "").trim(), cost = n.cost_price ?? 0, open = n.opening_stock ?? 0;
          const codes = [n.barcode, n.sku].filter(Boolean).map((c) => String(c).trim().toLowerCase());
          if (!name || nameTaken.has(name.toLowerCase()) || codes.some((c) => codesTaken.has(c)) || !Number.isSafeInteger(n.price) || n.price <= 0 || !Number.isSafeInteger(cost) || cost < 0 || !Number.isFinite(open) || open < 0 || (n.unit && !TRADE_UNITS.includes(n.unit))) { skipped++; continue; }
          nameTaken.add(name.toLowerCase()); codes.forEach((c) => codesTaken.add(c));
          const code = n.tax_code && validTaxCode(n.tax_code) ? n.tax_code : validTaxCode(store?.tax?.default_code) ? store?.tax?.default_code : undefined;
          fresh.push({ ...n, name, ...(code ? { tax_code: code } : {}), id: `p${crypto.randomUUID()}`, store_id: storeId, updated_at: now });
        }
        if (!fresh.length && !touched.size) return { ok: false, reason: "Nothing to change" };
        if (patches.size) {
          setProducts((prev) => prev.map((x) => {
            const patch = patches.get(x.id);
            if (!patch || x.store_id !== storeId) return x;
            const priced = typeof patch.price === "number" ? repriced(x, patch.price, currentUser.full_name) : x;
            return { ...priced, ...patch, updated_at: now };
          }));
        }
        if (fresh.length) { setProducts((prev) => [...prev, ...fresh]); added_ids.push(...fresh.map((f) => f.id)); }
        if (sheetRows.length) setPurchases((prev) => [...sheetRows, ...prev]);
        return finishImport(fresh.length);
      }

      // Kitchen items: stock goes through the raw-stock boundary, which records the movements.
      const mine = rawMaterials.filter((r) => r.store_id === storeId && !r.converted_product_id);
      const byId = new Map(mine.map((r) => [r.id, r]));
      const patches = new Map<string, Record<string, unknown>>();
      const setStock = new Map<string, number>();
      for (const u of input.updates) {
        const r = byId.get(u.id);
        if (!r) { skipped++; continue; }
        for (const c of u.changes) {
          const v = normalizeValue("raw", c.field, c.after, check);
          if (v === null) { skipped++; continue; }
          if (c.field === "stock") { setStock.set(r.id, v as number); continue; }
          const key = keyOf("raw", c.field);
          if (!key) { skipped++; continue; }
          const before = (r as Record<string, unknown>)[key] as string | number;
          if (String(before) === String(v)) continue;
          patches.set(r.id, { ...patches.get(r.id), [key]: v });
          changes.push([r.id, c.field, before, v]);
          touched.add(r.id);
        }
      }
      for (const id of zero) if (byId.has(id)) setStock.set(id, 0); else skipped++;
      for (const [id, v] of setStock) {
        const r = byId.get(id)!;
        if (stockDiff(r.stock, v) === 0) { setStock.delete(id); continue; }
        if (zero.has(id)) zeroed++; else if (v > r.stock) up++; else down++;
        changes.push([id, "stock", r.stock, v]);
        touched.add(id);
      }
      const nameTaken = new Set(mine.map((r) => r.name.trim().toLowerCase()));
      const fresh: RawMaterial[] = [];
      for (const n of input.news) {
        const name = (n.name ?? "").trim();
        const unit = String(n.unit ?? "").toLowerCase();
        if (!name || nameTaken.has(name.toLowerCase()) || !RAW_UNIT_LIST.includes(unit) || !Number.isFinite(n.stock) || n.stock < 0 || !Number.isFinite(n.avg_cost) || n.avg_cost < 0 || !Number.isFinite(n.low_threshold) || n.low_threshold < 0) { skipped++; continue; }
        nameTaken.add(name.toLowerCase());
        const pack = normalizePack(n.pack_unit, n.pack_size);
        const row: RawMaterial = { ...n, name, unit: unit as RawMaterial["unit"], avg_cost: Math.round(n.avg_cost), pack_unit: pack.pack_unit, pack_size: pack.pack_size, id: `r${crypto.randomUUID()}`, store_id: storeId };
        fresh.push(row);
        if (row.stock > 0) changes.push([row.id, "stock", 0, row.stock]);
      }
      if (!fresh.length && !touched.size) return { ok: false, reason: "Nothing to change" };
      added_ids.push(...fresh.map((f) => f.id));
      setRawMaterials((prev) => [...prev.map((r) => {
        if (r.store_id !== storeId) return r;
        const patch = patches.get(r.id), st = setStock.get(r.id);
        return patch || st !== undefined ? { ...r, ...patch, ...(st !== undefined ? { stock: st } : {}) } : r;
      }), ...fresh]);
      return finishImport(fresh.length);

      function finishImport(added: number): Ok<ItemImportDone> {
        const tooMany = changes.length > MAX_KEPT_CHANGES;
        const rec: ItemImport = {
          id: crypto.randomUUID(), store_id: storeId, kind, file_name: file, created_at: now, updated_at: now, by_id: currentUser!.id, by_name: currentUser!.full_name,
          added, updated: touched.size, stock_up: up, stock_down: down, zeroed, ...(sheet_id ? { sheet_id, sheet_no } : {}), added_ids,
          changes: tooMany ? [] : changes, ...(tooMany ? { no_undo: true } : {}),
        };
        setItemImports((prev) => [rec, ...prev]);
        return { ok: true, value: { id: rec.id, added, updated: touched.size, stock_up: up, stock_down: down, zeroed, skipped, sheet_no, can_undo: !tooMany } };
      }
    },
    undoItemImport(id) {
      if (!currentStoreId || !currentUser || !hasStaffRole("owner")) return { ok: false, reason: "Only the owner can take an import back" };
      const storeId = currentStoreId, now = Date.now();
      const rec = itemImports.find((i) => i.id === id && i.store_id === storeId);
      if (!rec) return { ok: false, reason: "Import not found" };
      if (rec.undone_at) return { ok: false, reason: "This import was already taken back" };
      if (rec.no_undo) return { ok: false, reason: "This import changed too many items to be taken back" };
      let restored = 0, skipped = 0, archived = 0, kept = 0;
      const byItem = new Map<string, ItemImport["changes"]>();
      for (const c of rec.changes) byItem.set(c[0], [...(byItem.get(c[0]) ?? []), c]);

      if (rec.kind === "product") {
        const mine = products.filter((p) => p.store_id === storeId);
        const bought = purchases.filter((p) => p.store_id === storeId);
        const patches = new Map<string, Record<string, unknown>>();
        const defaultTax = validTaxCode(store?.tax?.default_code) ? store!.tax!.default_code : "A";
        for (const p of mine) for (const [, field, before, after] of byItem.get(p.id) ?? []) {
          const key = keyOf("product", field)!;
          const now_ = field === "tax_code" ? (p.tax_code ?? defaultTax) : field === "unit" ? (p.unit ?? "pcs") : field === "low_stock" ? (p.low_stock_threshold ?? 0) : (p as Record<string, unknown>)[key];
          if (!canRevert(now_, after)) { skipped++; continue; }
          patches.set(p.id, { ...patches.get(p.id), [key]: before });
          restored++;
        }
        let rows: Purchase[] = [];
        if (rec.sheet_id) {
          const stock = retailStockMap(mine, bought, orders.filter((o) => o.store_id === storeId), restockedHere);
          const lines = bought.filter((r) => r.waste_group === rec.sheet_id && r.product_id).map((r) => ({ productId: r.product_id!, counted: undoCounted(stock.get(r.product_id!) ?? 0, r.qty) }));
          rows = buildStockSheet({ storeId, by: currentUser.full_name, reason: `Undo import: ${rec.file_name}`, allowDecimals: true, now, products: mine, bought, stock, lines }).rows;
          restored += rows.length;
        }
        const gone = new Set(rec.added_ids.filter((pid) => mine.some((p) => p.id === pid && !p.archived_at)));
        archived = gone.size;
        if (patches.size || gone.size) setProducts((prev) => prev.map((x) => {
          if (x.store_id !== storeId) return x;
          const patch = patches.get(x.id);
          const priced = patch && typeof patch.price === "number" ? repriced(x, patch.price, currentUser.full_name) : x;
          return patch || gone.has(x.id) ? { ...priced, ...patch, ...(gone.has(x.id) ? { archived_at: now } : {}), updated_at: now } : x;
        }));
        if (rows.length) setPurchases((prev) => [...rows, ...prev]);
      } else {
        const mine = rawMaterials.filter((r) => r.store_id === storeId);
        const patches = new Map<string, Record<string, unknown>>();
        for (const r of mine) for (const [, field, before, after] of byItem.get(r.id) ?? []) {
          if (field === "stock") {
            // Give back what the import changed; use and purchases since then stay.
            const next = undoCounted(r.stock, Number(after) - Number(before));
            patches.set(r.id, { ...patches.get(r.id), stock: next });
            restored++;
            continue;
          }
          const key = keyOf("raw", field)!;
          if (!canRevert((r as Record<string, unknown>)[key], after)) { skipped++; continue; }
          patches.set(r.id, { ...patches.get(r.id), [key]: before });
          restored++;
        }
        kept = rec.added_ids.filter((rid) => mine.some((r) => r.id === rid)).length;
        if (patches.size) setRawMaterials((prev) => prev.map((r) => (r.store_id === storeId && patches.has(r.id) ? { ...r, ...patches.get(r.id) } : r)));
      }
      setItemImports((prev) => prev.map((i) => (i.id === id ? { ...i, undone_at: now, undone_by: currentUser.full_name, updated_at: now } : i)));
      return { ok: true, value: { restored, skipped, archived, kept } };
    },
    clearLosses({ scope, to, note }, pin) {
      if (!currentStoreId || !currentUser || !hasStaffRole("owner")) return { ok: false, reason: "Only the owner can clear losses" };
      if (!currentUser.staff_pin || !secretMatches(currentUser.staff_pin, pin, currentUser.id, "staff_pin")) return { ok: false, reason: "Wrong owner PIN" };
      if (scope !== "stocktake" && scope !== "all") return { ok: false, reason: "Choose what to clear" };
      if (!Number.isFinite(to)) return { ok: false, reason: "Choose the date" };
      const storeId = currentStoreId, now = Date.now();
      // Worked out again here from the shared records, so what is cleared never depends on a figure the screen sent.
      const p = previewClear(purchases.filter((x) => x.store_id === storeId), lossClears, { storeId, scope, to: Math.min(to, now) });
      if (!p.count) return { ok: false, reason: "Nothing to clear" };
      const rec: LossClear = {
        id: crypto.randomUUID(), store_id: storeId, created_at: now, updated_at: now, by_id: currentUser.id, by_name: currentUser.full_name,
        ...(note?.trim() ? { note: note.trim() } : {}), scope, to: Math.min(to, now), ids: p.ids, count: p.count, found: p.found, lost: p.lost, net: p.net,
      };
      setLossClears((prev) => [rec, ...prev]);
      return { ok: true, value: { id: rec.id, count: p.count, net: p.net } };
    },
    undoLossClear(id) {
      if (!currentStoreId || !currentUser || !hasStaffRole("owner")) return { ok: false, reason: "Only the owner can take a clear back" };
      const rec = lossClears.find((c) => c.id === id && c.store_id === currentStoreId);
      if (!rec) return { ok: false, reason: "Not found" };
      if (rec.undone_at) return { ok: false, reason: "This was already taken back" };
      const now = Date.now();
      setLossClears((prev) => prev.map((c) => (c.id === id ? { ...c, undone_at: now, undone_by: currentUser.full_name, updated_at: now } : c)));
      return { ok: true };
    },
    payGrn(grnId, amount, method, reference) {
      if (!currentStoreId || !hasStaffRole("supervisor")) return { ok: false, reason: "Only a supervisor or the owner can pay suppliers" };
      const mine = vendorPayments.filter((v) => v.store_id === currentStoreId);
      const own = purchases.filter((p) => p.store_id === currentStoreId);
      const lines = own.filter((p) => p.goods_receipt_id === grnId && isBill(p)).map((p) => ({ p, owed: billBalance(p, mine, own) })).filter((l) => l.owed > 0);
      let left = Math.round(amount);
      if (!(left > 0) || left > lines.reduce((n, l) => n + l.owed, 0)) return { ok: false, reason: "Enter an amount up to what is still owed" };
      if (!isAccountId(method)) return { ok: false, reason: "Choose where the money comes from" };
      const lack = shortfall(treasuries[currentStoreId], method, left);
      if (lack) return { ok: false, reason: lack };
      const paid = left, at = Date.now();
      const rows: VendorPayment[] = [];
      for (const { p, owed } of lines) {
        const amt = Math.min(owed, left);
        if (amt <= 0) break;
        left -= amt;
        rows.push({ id: crypto.randomUUID(), store_id: currentStoreId, vendor_id: p.vendor_id ?? "", purchase_id: p.id, amount: amt, method: methodOf(method), account: method, reference: reference?.trim() || undefined, paid_by_name: currentUser?.full_name, created_at: at, shift_id: activeShift?.id });
      }
      setVendorPayments((prev) => [...rows, ...prev]);
      adjustAccount(method, -paid);
      return { ok: true };
    },
    moveToBills(grnIds) {
      if (!currentStoreId || !hasStaffRole("owner")) return { ok: false, reason: "Only the owner can do this" };
      const chosen = goodsReceipts.filter((g) => grnIds.includes(g.id) && g.store_id === currentStoreId && g.status === "posted" && g.paid_from !== "credit" && !g.returns?.length);
      if (!chosen.length) return { ok: false, reason: "Nothing to move" };
      const from = new Map(chosen.map((g) => [g.id, g.paid_from]));
      let toBank = 0, toCash = 0;
      for (const p of purchases) {
        if (!p.goods_receipt_id || !from.has(p.goods_receipt_id) || p.on_credit) continue;
        if (from.get(p.goods_receipt_id) === "bank") toBank += p.total_cost; else toCash += p.total_cost;
      }
      setPurchases((prev) => prev.map((p) => (p.goods_receipt_id && from.has(p.goods_receipt_id) && !p.on_credit ? { ...p, on_credit: true, due_date: p.date, paid_from: "credit" } : p)));
      setGoodsReceipts((prev) => prev.map((g) => (from.has(g.id) ? { ...g, paid_from: "credit", updated_at: Date.now() } : g)));
      if (toBank) adjustBank((b) => b + toBank);
      if (toCash) adjustCash((c) => c + toCash);
      return { ok: true };
    },
    paySalary({ staff_id, name, month, gross, deduction, method }) {
      if (!currentStoreId || !currentUser || !hasStaffRole("supervisor")) return { ok: false, reason: "Only a supervisor or the owner can pay salaries" };
      if (staff_id === currentUser.id && !hasStaffRole("owner")) return { ok: false, reason: "The owner must pay your salary" };
      const debt = staffDebtBalances(shifts, staffDebtPayments, orders).get(staff_id)?.balance ?? 0;
      if (!Number.isSafeInteger(gross) || gross <= 0 || !Number.isSafeInteger(deduction) || deduction < 0 || deduction > Math.max(0, Math.min(gross, debt))) return { ok: false, reason: "Check the salary and deduction amounts" };
      if (deduction > 0 && !hasStaffRole("owner")) return { ok: false, reason: "Only the owner can deduct a debt" };
      if (expenses.some((e) => e.store_id === currentStoreId && e.salary_staff_id === staff_id && e.salary_month === month)) return { ok: false, reason: "Already paid for this month" };
      const net = gross - deduction;
      if (!isAccountId(method)) return { ok: false, reason: "Choose where the money comes from" };
      const lack = shortfall(treasuries[currentStoreId], method, net);
      if (lack) return { ok: false, reason: lack };
      const exp: Expense = { id: `EX-${Date.now()}`, store_id: currentStoreId, date: Date.now(), category: "Labor", amount: net, description: `Salary ${month} · ${name}`, payment_method: methodOf(method), account: method, salary_staff_id: staff_id, salary_month: month, salary_gross: gross, salary_deduction: deduction };
      setExpenses((prev) => [exp, ...prev]);
      adjustAccount(method, -net);
      if (deduction > 0) setStaffDebtPayments((prev) => [{ id: crypto.randomUUID(), store_id: currentStoreId, staff_id, amount: deduction, method: "salary", note: `Salary ${month}`, recorded_by: currentUser.full_name, created_at: Date.now() }, ...prev]);
      return { ok: true };
    },
    settleStaffDebt({ staff_id, amount, method, note }) {
      if (!currentStoreId || !currentUser) return { ok: false, reason: "No store selected" };
      if (!hasStaffRole("supervisor")) return { ok: false, reason: "Only a supervisor or the owner can settle staff debts" };
      if (method !== "cash" && !hasStaffRole("owner")) return { ok: false, reason: "Only the owner can clear a debt or deduct it from salary" };
      if (staff_id === currentUser.id && !hasStaffRole("owner")) return { ok: false, reason: "Someone else must settle your own debt" };
      if (method === "writeoff" && !note?.trim()) return { ok: false, reason: "Enter why the debt is cleared" };
      const amt = Math.round(amount);
      if (!Number.isSafeInteger(amt) || amt <= 0) return { ok: false, reason: "Enter a valid amount" };
      setStaffDebtPayments((prev) => [{ id: crypto.randomUUID(), store_id: currentStoreId, staff_id, amount: amt, method, note: note?.trim() || undefined, recorded_by: currentUser.full_name, created_at: Date.now() }, ...prev]);
      if (method === "cash") adjustCash((c) => c + amt);
      return { ok: true };
    },
    saveShiftStockCount(lines) {
      if (!activeShift || !currentUser || activeShift.cashier_id !== currentUser.id) return false;
      const clean = lines.filter((l) => Number.isSafeInteger(l.counted) && l.counted >= 0 && Number.isFinite(l.expected));
      // Autofilled lines must be this person's own, permitted copy; a copied number is never passed off as counted.
      const autofilled = clean.filter((l) => l.is_autofilled);
      if (autofilled.length && (!canAutofillCount(store, currentUser.staff_role) || autofilled.some((l) => l.autofilled_by !== currentUser.id || l.counted !== Math.max(0, l.expected) || !Number.isFinite(l.autofilled_at)))) return false;
      const now = Date.now();
      setShifts((prev) => prev.map((x) => x.id === activeShift.id ? { ...x, stock_counts: clean, stock_counted_at: now, updated_at: now } : x));
      return true;
    },
    async closeShift(input) {
      if (!activeShift || !currentUser || activeShift.cashier_id !== currentUser.id) throw new Error("Only the shift cashier can submit the count");
      if (!isOnline) throw new Error("Connect to the internet to close the shift");
      await sync.pushNow();
      const evidence = shiftEvidence(activeShift.id, [...orders, ...transactions, ...purchases, ...expenses, ...vendorPayments, ...fundTransfers, ...riderHandovers, ...settlementCash(returnRecords)]);
      const closed = await confirmHandover({ data: { ...input, shift_id: activeShift.id, evidence } });
      setShifts((prev) => prev.map((s) => s.id === closed.id ? closed : s));
      setActiveShiftId(null);
      return closed;
    },
    async recordShiftCount(shiftId, countedCash, note) {
      if (!currentUser || currentUser.role !== "staff") throw new Error("Sign in as staff to count the cash");
      if (!isOnline) throw new Error("Connect to the internet to save the count");
      const saved = await confirmShiftCount({ data: { shift_id: shiftId, counted_cash: countedCash, note: note?.trim() || undefined } });
      setShifts((prev) => prev.map((s) => s.id === saved.id ? saved : s));
      return saved;
    },
    enqueueSale(payload) {
      if (!can("pos.sell") || (payload.kind === "wallet" && !can("pos.wallet"))) return;
      if (!currentStoreId) return;
      const now = Date.now();
      const p: PendingSale = { id: `PQ-${now}-${Math.random().toString(36).slice(2, 6)}`, store_id: currentStoreId, queued_at: now, updated_at: now, v: QUEUE_VERSION, shift_id: activeShift?.id, cashier_id: currentUser?.id, cashier_name: currentUser?.full_name, ...payload };
      setPendingSales((prev) => [p, ...prev]);
    },
    customDishRequests: scopedCustomDishes,
    submitCustomDishRequest({ dish_name, description, ingredients, suggested_price }) {
      if (!currentUser || currentUser.role !== "customer") return null;
      const sid = activeStoreId;
      if (!sid) return null;
      if (!dish_name.trim() || !description.trim()) return null;
      const req: CustomDishRequest = {
        id: uid("cd"), store_id: sid, customer_id: currentUser.id,
        customer_name: currentUser.full_name, customer_phone: currentUser.phone,
        dish_name: dish_name.trim(), description: description.trim(),
        ingredients: ingredients.map((i) => i.trim()).filter(Boolean),
        suggested_price: suggested_price && suggested_price > 0 ? suggested_price : undefined,
        status: "pending", created_at: Date.now(),
      };
      setCustomDishRequests((prev) => [req, ...prev]);
      pushNotification({
        store_id: sid, user_id: currentUser.id, kind: "info",
        title: "Dish request submitted", body: `We sent "${req.dish_name}" to the kitchen for review.`,
      });
      return req;
    },
    respondCustomDishRequest(id, { action, price, note, reason }) {
      if (!currentUser || currentUser.role !== "staff") return { ok: false, reason: "Staff only" };
      if (!can("customers.topup")) return { ok: false, reason: "Not allowed" };
      const req = customDishRequests.find((r) => r.id === id && r.store_id === currentStoreId);
      if (!req) return { ok: false, reason: "Request not found" };
      if (req.status !== "pending") return { ok: false, reason: "Already resolved" };
      const now = Date.now();
      const patched: CustomDishRequest = action === "accept"
        ? { ...req, status: "accepted", staff_price: price && price > 0 ? price : req.suggested_price, staff_note: note, resolved_at: now, resolved_by: currentUser.full_name }
        : { ...req, status: "rejected", reject_reason: reason ?? "Unavailable", resolved_at: now, resolved_by: currentUser.full_name };
      setCustomDishRequests((prev) => prev.map((r) => r.id === id ? patched : r));
      pushNotification({
        store_id: req.store_id, user_id: req.customer_id, kind: "info",
        title: action === "accept" ? "Dish request accepted 🎉" : "Dish request declined",
        body: action === "accept"
          ? `"${req.dish_name}" is on the menu${patched.staff_price ? ` at TZS ${patched.staff_price.toLocaleString()}` : ""}. Come pick it up!`
          : `"${req.dish_name}" — ${patched.reject_reason}`,
      });
      return { ok: true };
    },
    async confirmCustomDishQuote(id) {
      if (!currentUser || currentUser.role !== "customer") return { ok: false, reason: "Customers only" };
      const req = customDishRequests.find((r) => r.id === id && r.customer_id === currentUser.id);
      if (!req) return { ok: false, reason: "Request not found" };
      if (req.status !== "accepted") return { ok: false, reason: "This quote is no longer open" };
      if (!isOnline) return { ok: false, reason: "Connect to the internet to confirm" };
      try {
        // Make sure the request itself has reached the server, then let the server charge the wallet.
        await sync.pushNow().catch(() => {});
        const r = await confirmCustomQuoteFn({ data: { request_id: id } });
        if (!r.ok) return r;
        await sync.pullNow().catch(() => {});
        return { ok: true };
      } catch (e) {
        return { ok: false, reason: e instanceof Error ? e.message : "Could not confirm. Try again." };
      }
    },
    declineCustomDishQuote(id) {
      if (!currentUser || currentUser.role !== "customer") return { ok: false, reason: "Customers only" };
      const req = customDishRequests.find((r) => r.id === id && r.customer_id === currentUser.id);
      if (!req) return { ok: false, reason: "Request not found" };
      if (req.status !== "accepted") return { ok: false, reason: "This quote is no longer open" };
      setCustomDishRequests((prev) => prev.map((r) => r.id === id
        ? { ...r, status: "cancelled", reject_reason: "Budget declined by customer", resolved_at: Date.now() } : r));
      return { ok: true };
    },
    assignCustomDishStock(id, { ingredients, labor_cost = 0 }) {
      if (!currentUser || currentUser.role !== "staff") return { ok: false, reason: "Staff only" };
      if (!can("inventory.edit")) return { ok: false, reason: "Not allowed" };
      const req = customDishRequests.find((r) => r.id === id && r.store_id === currentStoreId);
      if (!req || !currentStoreId) return { ok: false, reason: "Request not found" };
      if (req.status !== "confirmed") return { ok: false, reason: "Customer has not confirmed the budget yet" };
      if (ingredients.length === 0) return { ok: false, reason: "Assign at least one raw material" };
      let raw_cost = 0;
      for (const ing of ingredients) {
        const raw = rawMaterials.find((r) => r.id === ing.raw_id && r.store_id === currentStoreId);
        if (!raw) return { ok: false, reason: "Unknown raw material" };
        if (ing.qty <= 0) return { ok: false, reason: `Quantity for ${raw.name} must be greater than zero` };
        if (raw.stock < ing.qty) return { ok: false, reason: `Not enough ${raw.name} in stock (${raw.stock} ${raw.unit} left)` };
        raw_cost += raw.avg_cost * ing.qty;
      }
      const total_cost = Math.round(raw_cost + labor_cost);
      const now = Date.now();
      const price = req.paid_amount ?? req.staff_price ?? 0;
      const orderId = nextOrderId();
      const order: Order = {
        id: orderId, store_id: currentStoreId, customer_id: req.customer_id, customer_name: req.customer_name,
        items: [{ product_id: `custom-${req.id}`, name: `${req.dish_name} (custom)`, price, qty: 1 }],
        total_amount: price, status: "new", delivery_type: "pickup", payment_status: "paid",
        created_at: now, wallet_paid: price, cash_paid: 0,
        cashier_id: currentUser.id, cashier_name: currentUser.full_name, shift_id: activeShift?.id,
      };
      setRawMaterials((prev) => prev.map((r) => {
        const ing = ingredients.find((i) => i.raw_id === r.id);
        return ing ? { ...r, stock: Math.max(0, r.stock - ing.qty) } : r;
      }));
      setOrders((prev) => [order, ...prev]);
      setCustomDishRequests((prev) => prev.map((r) => r.id === id ? {
        ...r, status: "in_kitchen", cost_ingredients: ingredients, labor_cost,
        raw_cost, total_cost, assigned_at: now, assigned_by: currentUser.full_name, order_id: orderId,
      } : r));
      pushNotification({
        store_id: currentStoreId, user_id: req.customer_id, kind: "order",
        title: "Your dish is being prepared 👨‍🍳",
        body: `"${req.dish_name}" moved to the kitchen. Track it in your orders.`,
      });
      return { ok: true };
    },
    staffCreateMenuRequest({ payment_mode, customer_id, customer_name, customer_phone, dish_name, description = "", price, ingredients, labor_cost = 0, delivery_type = "pickup" }) {
      if (!currentUser || currentUser.role !== "staff") return { ok: false, reason: "Staff only" };
      if (!can("inventory.edit")) return { ok: false, reason: "Supervisors and owners only" };
      if (!currentStoreId) return { ok: false, reason: "No store context" };
      if (!dish_name.trim()) return { ok: false, reason: "Dish name is required" };
      if (!(price > 0)) return { ok: false, reason: "Enter the agreed price" };
      if (ingredients.length === 0) return { ok: false, reason: "Assign at least one raw material" };

      let cust: Profile | null = null;
      if (payment_mode === "wallet") {
        cust = profiles.find((p) => p.id === customer_id && p.role === "customer") ?? null;
        if (!cust) return { ok: false, reason: "Select a wallet client" };
        const bal = walletFor(cust, currentStoreId);
        if (bal < price) return { ok: false, reason: `Insufficient wallet balance — short by ${formatTZS(price - bal)}` };
      } else {
        if (!customer_name?.trim()) return { ok: false, reason: "Client name is required" };
        if (!customer_phone?.trim()) return { ok: false, reason: "Client phone is required" };
      }

      let raw_cost = 0;
      for (const ing of ingredients) {
        const raw = rawMaterials.find((r) => r.id === ing.raw_id && r.store_id === currentStoreId);
        if (!raw) return { ok: false, reason: "Unknown raw material" };
        if (ing.qty <= 0) return { ok: false, reason: `Quantity for ${raw.name} must be greater than zero` };
        if (raw.stock < ing.qty) return { ok: false, reason: `Not enough ${raw.name} in stock (${raw.stock} ${raw.unit} left)` };
        raw_cost += raw.avg_cost * ing.qty;
      }
      const total_cost = Math.round(raw_cost + labor_cost);
      const now = Date.now();
      const name = cust?.full_name ?? customer_name!.trim();
      const phone = cust?.phone ?? customer_phone!.trim();
      const orderId = nextOrderId();
      const reqId = uid("cd");

      const order: Order = {
        id: orderId, store_id: currentStoreId, customer_id: cust?.id ?? "walkin", customer_name: name,
        items: [{ product_id: `custom-${reqId}`, name: `${dish_name.trim()} (custom)`, price, qty: 1 }],
        total_amount: price, status: "new", delivery_type,
        payment_status: payment_mode === "wallet" ? "paid" : "unpaid",
        created_at: now, wallet_paid: payment_mode === "wallet" ? price : 0, cash_paid: 0,
        cashier_id: currentUser.id, cashier_name: currentUser.full_name, shift_id: activeShift?.id,
      };

      if (payment_mode === "wallet" && cust) {
        setWallet(cust.id, currentStoreId, -price);
        setTransactions((prev) => [{
          id: uid("t"), store_id: currentStoreId, customer_id: cust!.id, order_id: orderId, type: "deduction",
          amount: price, description: `Custom dish: ${dish_name.trim()}`, created_at: now,
        }, ...prev]);
      }
      setRawMaterials((prev) => prev.map((r) => {
        const ing = ingredients.find((i) => i.raw_id === r.id);
        return ing ? { ...r, stock: Math.max(0, r.stock - ing.qty) } : r;
      }));
      setOrders((prev) => [order, ...prev]);
      setCustomDishRequests((prev) => [{
        id: reqId, store_id: currentStoreId, customer_id: cust?.id ?? "walkin",
        customer_name: name, customer_phone: phone,
        dish_name: dish_name.trim(), description: description.trim(), ingredients: [],
        status: "in_kitchen", staff_price: price,
        paid_amount: payment_mode === "wallet" ? price : 0,
        confirmed_at: payment_mode === "wallet" ? now : undefined,
        created_at: now, created_by: "staff", payment_mode,
        cost_ingredients: ingredients, labor_cost, raw_cost, total_cost,
        assigned_at: now, assigned_by: currentUser.full_name, order_id: orderId,
      } as CustomDishRequest, ...prev]);

      if (cust) {
        pushNotification({
          store_id: currentStoreId, user_id: cust.id, kind: "order",
          title: "Custom dish ordered 👨‍🍳",
          body: `${formatTZS(price)} charged for "${dish_name.trim()}". The kitchen has started.`,
        });
        pushNudgeIfLow({ ...cust, wallet_balance: walletFor(cust, currentStoreId) - price, store_id: currentStoreId });
      }
      return { ok: true };
    },
    settleOnDeliveryOrder(orderId, { tender, reference }) {
      const order = orders.find((o) => o.id === orderId && o.store_id === currentStoreId);
      if (!order) return { ok: false, reason: "Order not found" };
      const outstanding = Math.max(0, order.total_amount - (order.amount_paid ?? 0));
      const res = value.recordOrderPayment(orderId, { amount: outstanding, tender, reference });
      return res.ok ? { ok: true } : res;
    },
    recordOrderPayment(orderId, { amount, tender, reference }) {
      if (!currentUser || currentUser.role !== "staff") return { ok: false, reason: "Staff only" };
      if (!currentStoreId) return { ok: false, reason: "No store context" };
      const order = orders.find((o) => o.id === orderId && o.store_id === currentStoreId);
      if (!order) return { ok: false, reason: "Order not found" };
      if (order.closed_out) return { ok: false, reason: "This order was closed out" };
      if (order.payment_status === "paid") return { ok: false, reason: "Already settled in full" };
      const held = onlineCollectionBlock(order);
      if (held) return { ok: false, reason: held };
      if (order.room_stay_id && hotelStays.some((x) => x.id === order.room_stay_id && x.status === "checked_in")) return { ok: false, reason: "Collect this through the guest's room bill" };
      if (tender === "mobile" && !reference?.trim()) return { ok: false, reason: "Mobile payment reference required" };
      const already = order.amount_paid ?? 0;
      const outstandingBefore = Math.max(0, order.total_amount - already);
      const pay = Math.round(Math.min(Math.max(0, amount), outstandingBefore));
      if (pay <= 0) return { ok: false, reason: "Enter an amount to collect" };
      const receipt_no = nextReceiptNo();
      const payment: OrderPayment = {
        id: uid("pay"), amount: pay, tender, reference: reference?.trim() || undefined,
        receipt_no, created_at: Date.now(), by_name: currentUser.full_name,
      };
      const paidTotal = already + pay;
      const outstanding = Math.max(0, order.total_amount - paidTotal);
      setOrders((prev) => prev.map((o) => o.id === orderId ? {
        ...o, amount_paid: paidTotal, payments: [...(o.payments ?? []), payment],
        payment_status: outstanding === 0 ? "paid" : "unpaid",
        cash_paid: paidTotal, tender, reference: payment.reference ?? o.reference,
      } : o));
      adjustAccount(accountForReceipt(tender), pay);
      const req = customDishRequests.find((r) => r.order_id === orderId);
      if (req) {
        setCustomDishRequests((prev) => prev.map((r) => r.order_id === orderId ? {
          ...r, paid_amount: paidTotal,
          settled_at: outstanding === 0 ? Date.now() : r.settled_at,
          settled_tender: tender, settled_reference: payment.reference,
        } : r));
        logAudit({
          store_id: currentStoreId, request_id: req.id, order_id: orderId,
          actor_id: currentUser.id, actor_name: currentUser.full_name, action: "payment",
          detail: `${formatTZS(pay)} collected by ${tender === "mobile" ? "mobile money" : "cash"}${payment.reference ? ` · ref ${payment.reference}` : ""} · receipt ${receipt_no} · outstanding ${formatTZS(outstanding)}`,
        });
      }
      return { ok: true, payment, outstanding };
    },
    closeOutOrder(orderId, reason) {
      if (!currentUser || currentUser.role !== "staff") return { ok: false, reason: "Staff only" };
      if (!can("finance.edit")) return { ok: false, reason: "Only a supervisor or owner can close out an order" };
      if (!currentStoreId) return { ok: false, reason: "No store context" };
      const order = orders.find((o) => o.id === orderId && o.store_id === currentStoreId);
      if (!order) return { ok: false, reason: "Order not found" };
      if (order.payment_status === "paid" || order.closed_out) return { ok: false, reason: "Nothing outstanding" };
      const held = onlineCollectionBlock(order);
      if (held) return { ok: false, reason: `${held}. To stop an online order, cancel it there.` };
      if (!reason.trim()) return { ok: false, reason: "Give a reason for the write-off" };
      const outstanding = Math.max(0, order.total_amount - (order.amount_paid ?? 0));
      setOrders((prev) => prev.map((o) => o.id === orderId
        ? { ...o, closed_out: true, closeout_reason: reason.trim(), payment_status: "paid" } : o));
      if (outstanding > 0) {
        setExpenses((prev) => [{
          id: `EX-${Date.now()}`, store_id: currentStoreId, date: Date.now(), category: "Other",
          amount: outstanding, description: `Bad debt written off · ${order.customer_name} · ${reason.trim()}`,
          payment_method: "cash",
        }, ...prev]);
      }
      const req = customDishRequests.find((r) => r.order_id === orderId);
      if (req) logAudit({
        store_id: currentStoreId, request_id: req.id, order_id: orderId,
        actor_id: currentUser.id, actor_name: currentUser.full_name, action: "closed_out",
        detail: `${formatTZS(outstanding)} written off — ${reason.trim()}`,
      });
      return { ok: true };
    },
    commissionRateFor(staffId) {
      const p = profiles.find((x) => x.id === staffId);
      const rate = p?.commission_rate ?? store?.commission_rate ?? 0;
      return Math.max(0, Math.min(100, rate));
    },
    staffPerformance(staffId, range) {
      const from = range?.from ?? 0;
      const to = range?.to ?? Number.MAX_SAFE_INTEGER;
      const inRange = (t: number) => t >= from && t <= to;
      const mine = scopedOrders.filter((o) =>
        (o.waiter_id ? o.waiter_id === staffId : o.cashier_id === staffId)
        && !o.is_reversal && !o.reversed && inRange(o.created_at));
      const sales = mine.reduce((s2, o) => s2 + o.total_amount, 0);
      const cashCollected = mine.reduce((s2, o) => s2 + (o.cash_paid ?? 0), 0);
      const walletCollected = mine.reduce((s2, o) => s2 + (o.wallet_paid ?? 0), 0);
      const customersServed = new Set(mine.map((o) => o.customer_id)).size;
      const p = profiles.find((x) => x.id === staffId);
      const commissionRate = Math.max(0, Math.min(100, p?.commission_rate ?? store?.commission_rate ?? 0));
      const myShifts = scopedShifts.filter((sh) => sh.cashier_id === staffId && inRange(sh.opened_at));
      const feed = [
        ...mine.map((o) => ({
          id: `o-${o.id}`, at: o.created_at,
          title: o.customer_id === "walkin" ? "Walk-in sale" : `Served ${o.customer_name}`,
          detail: `${o.items.reduce((n, i) => n + i.qty, 0)} item(s) · ${o.receipt_no ?? o.id}`,
          amount: o.total_amount,
        })),
        ...menuAudits.filter((a) => a.actor_id === staffId && inRange(a.created_at)).map((a) => ({
          id: `a-${a.id}`, at: a.created_at, title: `Menu request ${a.action.replace(/_/g, " ")}`, detail: a.detail,
        })),
        ...myShifts.map((sh) => ({
          id: `s-${sh.id}`, at: sh.opened_at, title: sh.closed_at ? "Shift closed" : "Shift opened",
          detail: new Date(sh.opened_at).toLocaleString(),
        })),
        ...scopedRequests.filter((r) => r.resolved_by === staffId && r.resolved_at && inRange(r.resolved_at)).map((r) => ({
          id: `t-${r.id}`, at: r.resolved_at!, title: `Top-up ${r.status}`, detail: `${r.customer_name} · ${r.reference}`, amount: r.amount,
        })),
        ...scopedPayouts.filter((c) => c.staff_id === staffId && inRange(c.created_at)).map((c) => ({
          id: `c-${c.id}`, at: c.created_at, title: "Commission paid out",
          detail: `${c.run_key} · ${c.rate}% of ${formatTZS(c.sales)}${c.auto ? " · nightly run" : ""}`,
          amount: c.amount,
        })),
      ].sort((a, b) => b.at - a.at).slice(0, 100);
      const commission = Math.round((sales * commissionRate) / 100);
      const commissionPaid = scopedPayouts
        .filter((c) => c.staff_id === staffId && inRange(c.created_at))
        .reduce((n, c) => n + c.amount, 0);
      return {
        orders: mine.length, customersServed, sales, cashCollected, walletCollected,
        commissionRate, commission,
        shifts: myShifts.length, commissionPaid, commissionDue: Math.max(0, commission - commissionPaid), feed,
      };
    },

    // ---- Saved (open) bills — kept as status rows so device merges never revive closed ones ----
    openBills: currentStoreId ? openBills.filter((b) => b.store_id === currentStoreId && b.status === "open").sort((a, b) => b.updated_at - a.updated_at) : [],
    saveBill({ id, label, table_no, waiter_id, items, kitchen_note }) {
      if (!currentUser || currentUser.role !== "staff" || !can("pos.sell")) return { ok: false, reason: "Staff only" };
      if (!currentStoreId) return { ok: false, reason: "No store context" };
      if (!items.length) return { ok: false, reason: "Add at least one item" };
      const name = label.trim() || (table_no?.trim() ? `Table ${table_no.trim()}` : "");
      if (!name) return { ok: false, reason: "Enter a table number or customer name" };
      const waiter = waiter_id ? scopedProfiles.find((p) => p.id === waiter_id && p.role === "staff") : null;
      const now = Date.now();
      const existing = id ? openBills.find((b) => b.id === id && b.status === "open") : undefined;
      const bill: OpenBill = {
        id: existing?.id ?? uid("bill"), store_id: currentStoreId, label: name, table_no: table_no?.trim() || undefined,
        waiter_id: waiter?.id ?? existing?.waiter_id ?? currentUser.id, waiter_name: waiter?.full_name ?? existing?.waiter_name ?? currentUser.full_name,
        items, kitchen_note: kitchen_note?.trim() || undefined, status: "open",
        created_at: existing?.created_at ?? now, updated_at: now,
        created_by_id: existing?.created_by_id ?? currentUser.id, created_by_name: existing?.created_by_name ?? currentUser.full_name,
      };
      setOpenBills((prev) => [bill, ...prev.filter((b) => b.id !== bill.id)]);
      return { ok: true, bill };
    },
    closeBill(id, status, order_id) {
      if (!currentUser || currentUser.role !== "staff") return { ok: false, reason: "Staff only" };
      const now = Date.now();
      setOpenBills((prev) => prev.map((b) => b.id === id ? { ...b, status, order_id, updated_at: now } : b));
      return { ok: true };
    },

    // ---- Waiter tables & sections ----
    waiterTablesEnabled: !isRetail(store?.business_type) && (!!store?.enable_waiter_tables || hasTableService(store?.business_type)),
    tableAssignments: scopedTables,
    assignTable({ section, table_no, waiter_id }) {
      if (!currentUser || currentUser.role !== "staff") return { ok: false, reason: "Staff only" };
      if (!can("team.manage_cashier")) return { ok: false, reason: "Supervisors and owners only" };
      if (!currentStoreId) return { ok: false, reason: "No store context" };
      const table = table_no.trim();
      if (!table) return { ok: false, reason: "Enter a table number" };
      const waiter = profiles.find((x) => x.id === waiter_id && x.role === "staff");
      if (!waiter) return { ok: false, reason: "Pick a staff member" };
      const row: TableAssignment = {
        id: uid("tb"), store_id: currentStoreId, section: section.trim() || "Main",
        table_no: table, waiter_id, waiter_name: waiter.full_name,
      };
      setTableAssignments((prev) => [
        ...prev.filter((t) => !(t.store_id === currentStoreId && t.table_no.toLowerCase() === table.toLowerCase())),
        row,
      ]);
      return { ok: true };
    },
    removeTableAssignment(id) {
      if (!can("team.manage_cashier")) return { ok: false, reason: "Supervisors and owners only" };
      setTableAssignments((prev) => prev.filter((t) => t.id !== id));
      return { ok: true };
    },
    waiterForTable(table_no) {
      const t = table_no.trim().toLowerCase();
      return scopedTables.find((x) => x.table_no.toLowerCase() === t) ?? null;
    },

    // ---- Commission payout run ----
    commissionPayouts: scopedPayouts,
    runCommissionPayout(input) {
      if (!currentStoreId) return { ok: false, reason: "No store context" };
      const day = new Date(input?.day ?? Date.now() - 86400000);
      const start = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
      const end = start + 86400000 - 1;
      const run_key = new Date(start).toISOString().slice(0, 10);
      if (commissionPayouts.some((c) => c.store_id === currentStoreId && c.run_key === run_key)) {
        return { ok: true, paid: 0, total: 0, skipped: true };
      }
      const staff = profiles.filter((x) => x.role === "staff" && x.store_id === currentStoreId && !x.disabled);
      const now = Date.now();
      const rows: CommissionPayout[] = [];
      const exps: Expense[] = [];
      for (const m of staff) {
        const rate = Math.max(0, Math.min(100, m.commission_rate ?? store?.commission_rate ?? 0));
        if (rate <= 0) continue;
        const sales = orders
          .filter((o) => o.store_id === currentStoreId && !o.is_reversal && !o.reversed
            && o.created_at >= start && o.created_at <= end
            && (o.waiter_id ? o.waiter_id === m.id : o.cashier_id === m.id))
          .reduce((n, o) => n + o.total_amount, 0);
        const amount = Math.round((sales * rate) / 100);
        if (amount <= 0) continue;
        const expense_id = uid("EX");
        exps.push({
          id: expense_id, store_id: currentStoreId, date: now, category: "Labor", amount,
          description: `Commission payout · ${m.full_name} · ${run_key} (${rate}% of ${formatTZS(sales)})`,
          payment_method: "cash", shift_id: activeShift?.id,
        });
        rows.push({
          id: uid("cp"), store_id: currentStoreId, run_key, staff_id: m.id, staff_name: m.full_name,
          period_start: start, period_end: end, sales, rate, amount, expense_id,
          created_at: now, auto: !!input?.auto,
        });
      }
      if (rows.length === 0) {
        // Still stamp the run so the nightly job does not retry all day.
        setCommissionPayouts((prev) => [{
          id: uid("cp"), store_id: currentStoreId, run_key, staff_id: "", staff_name: "—",
          period_start: start, period_end: end, sales: 0, rate: 0, amount: 0, expense_id: "",
          created_at: now, auto: !!input?.auto,
        }, ...prev]);
        return { ok: true, paid: 0, total: 0, skipped: false };
      }
      const total = rows.reduce((n, r) => n + r.amount, 0);
      setExpenses((prev) => [...exps, ...prev]);
      adjustCash((c) => c - total);
      setCommissionPayouts((prev) => [...rows, ...prev]);
      setProfiles((prev) => prev.map((m) => {
        const row = rows.find((r) => r.staff_id === m.id);
        return row ? { ...m, commission_balance: (m.commission_balance ?? 0) + row.amount } : m;
      }));
      for (const r of rows) {
        pushNotification({
          store_id: currentStoreId, user_id: r.staff_id, kind: "info",
          title: "Commission paid 💸",
          body: `${formatTZS(r.amount)} commission for ${r.run_key} (${r.rate}% of ${formatTZS(r.sales)}) was booked to your balance.`,
        });
      }
      return { ok: true, paid: rows.length, total, skipped: false };
    },

    // ---- Collections reporting ----
    collectionsReport(month) {
      const rows = scopedOrders.flatMap((o) => (o.payments ?? []).map((pmt) => ({
        order_id: o.id, customer: o.customer_name, at: pmt.created_at, amount: pmt.amount,
        tender: pmt.tender, reference: pmt.reference, receipt_no: pmt.receipt_no, by: pmt.by_name,
      }))).filter((r) => Number.isFinite(new Date(r.at).getTime()) && new Date(r.at).toISOString().slice(0, 7) === month)
        .sort((a, b) => b.at - a.at);
      const total = rows.reduce((n, r) => n + r.amount, 0);
      const cash = rows.filter((r) => r.tender === "cash").reduce((n, r) => n + r.amount, 0);
      const outstanding = scopedOrders
        .filter(isOpenReceivable)
        .reduce((n, o) => n + Math.max(0, o.total_amount - (o.amount_paid ?? 0)), 0);
      return { month, rows, total, cash, mobile: total - cash, outstanding };
    },
    receivables: scopedOrders
      .filter(isOpenReceivable)
      .map((o) => ({ ...o, outstanding: Math.max(0, o.total_amount - (o.amount_paid ?? 0)) })),

    menuAudits: scopedAudits,
    auditsFor: (requestId) => scopedAudits.filter((a) => a.request_id === requestId).sort((a, b) => b.created_at - a.created_at),
    approvalThreshold: store?.approval_threshold ?? 0,
    approveMenuRequest(id, action, reason) {
      if (!currentUser || currentUser.role !== "staff") return { ok: false, reason: "Staff only" };
      if (!can("team.manage_all")) return { ok: false, reason: "Only the owner can approve this request" };
      if (!currentStoreId) return { ok: false, reason: "No store context" };
      const req = customDishRequests.find((r) => r.id === id && r.store_id === currentStoreId);
      if (!req) return { ok: false, reason: "Request not found" };
      if (req.status !== "awaiting_approval") return { ok: false, reason: "This request is not awaiting approval" };
      const now = Date.now();
      const price = req.staff_price ?? 0;

      if (action === "reject") {
        // Give the reserved raw materials back.
        if (req.stock_reserved && req.cost_ingredients) {
          setRawMaterials((prev) => prev.map((r) => {
            const ing = req.cost_ingredients!.find((i) => i.raw_id === r.id);
            return ing ? { ...r, stock: r.stock + ing.qty } : r;
          }));
        }
        setCustomDishRequests((prev) => prev.map((r) => r.id === id ? {
          ...r, status: "cancelled", stock_reserved: false,
          cancelled_reason: reason?.trim() || "Rejected by owner", resolved_at: now,
        } : r));
        logAudit({ store_id: currentStoreId, request_id: id, actor_id: currentUser.id, actor_name: currentUser.full_name, action: "rejected", detail: `Rejected — ${reason?.trim() || "no reason given"}; reserved stock returned` });
        return { ok: true };
      }

      // Approve: charge the wallet (if applicable) and post to the live board.
      let cust: Profile | null = null;
      if (req.payment_mode === "wallet") {
        cust = profiles.find((p) => p.id === req.customer_id) ?? null;
        if (!cust) return { ok: false, reason: "Wallet client not found" };
        const bal = walletFor(cust, currentStoreId);
        const limit = creditLimitOf(cust.id, currentStoreId);
        if (bal + limit < price) return { ok: false, reason: `Insufficient wallet balance — short by ${formatTZS(price - bal)}` };
        setWallet(cust.id, currentStoreId, -price);
        setTransactions((prev) => [{
          id: uid("t"), store_id: currentStoreId, customer_id: cust!.id, order_id: req.order_id,
          type: "deduction", amount: price, description: `Custom dish: ${req.dish_name}`, created_at: now,
        }, ...prev]);
      }
      const orderId = nextOrderId();
      const order: Order = {
        id: orderId, store_id: currentStoreId, customer_id: cust?.id ?? "walkin", customer_name: req.customer_name,
        items: [{ product_id: `custom-${req.id}`, name: `${req.dish_name} (custom)`, price, qty: 1 }],
        total_amount: price, status: "new", delivery_type: "pickup",
        payment_status: req.payment_mode === "wallet" ? "paid" : "unpaid",
        amount_paid: req.payment_mode === "wallet" ? price : 0,
        created_at: now, wallet_paid: req.payment_mode === "wallet" ? price : 0, cash_paid: 0,
        cashier_id: currentUser.id, cashier_name: currentUser.full_name, shift_id: activeShift?.id,
      };
      setOrders((prev) => [order, ...prev]);
      setCustomDishRequests((prev) => prev.map((r) => r.id === id ? {
        ...r, status: "in_kitchen", approved_by: currentUser.full_name, approved_at: now,
        paid_amount: req.payment_mode === "wallet" ? price : 0,
        confirmed_at: req.payment_mode === "wallet" ? now : r.confirmed_at, order_id: orderId,
      } : r));
      logAudit({ store_id: currentStoreId, request_id: id, order_id: orderId, actor_id: currentUser.id, actor_name: currentUser.full_name, action: "approved", detail: `Approved at ${formatTZS(price)} and posted to the order board` });
      return { ok: true };
    },
    cancelMenuRequest(id, reason) {
      if (!currentUser || currentUser.role !== "staff") return { ok: false, reason: "Staff only" };
      if (!can("inventory.edit")) return { ok: false, reason: "Supervisors and owners only" };
      if (!currentStoreId) return { ok: false, reason: "No store context" };
      if (!reason.trim()) return { ok: false, reason: "Give a cancellation reason" };
      const req = customDishRequests.find((r) => r.id === id && r.store_id === currentStoreId);
      if (!req) return { ok: false, reason: "Request not found" };
      if (req.status === "fulfilled" || req.status === "cancelled") return { ok: false, reason: "Too late — this request is already closed" };
      const order = req.order_id ? orders.find((o) => o.id === req.order_id) : undefined;
      if (order?.status === "completed") return { ok: false, reason: "The order was already delivered" };
      const now = Date.now();

      // 1. Return reserved raw materials to inventory.
      if (req.stock_reserved && req.cost_ingredients?.length) {
        setRawMaterials((prev) => prev.map((r) => {
          const ing = req.cost_ingredients!.find((i) => i.raw_id === r.id);
          return ing ? { ...r, stock: r.stock + ing.qty } : r;
        }));
        logAudit({ store_id: currentStoreId, request_id: id, order_id: req.order_id, actor_id: currentUser.id, actor_name: currentUser.full_name, action: "stock_returned", detail: `${req.cost_ingredients.length} raw material line(s) returned to inventory` });
      }
      // 2. Refund whatever the wallet was charged.
      const refund = req.payment_mode === "wallet" ? (req.paid_amount ?? 0) : 0;
      if (refund > 0 && req.customer_id !== "walkin") {
        setWallet(req.customer_id, currentStoreId, refund);
        setTransactions((prev) => [{
          id: uid("t"), store_id: currentStoreId, customer_id: req.customer_id, order_id: req.order_id,
          type: "topup", amount: refund, description: `Refund — cancelled dish "${req.dish_name}"`, created_at: now,
        }, ...prev]);
      }
      // 3. Reverse any cash already collected on a pay-on-delivery order.
      const collected = order?.amount_paid ?? 0;
      if (collected > 0) {
        adjustAccount(accountForReceipt(order?.tender, order?.pay_channel), -collected);
      }
      // 4. Pull the order off the board.
      if (req.order_id) setOrders((prev) => prev.filter((o) => o.id !== req.order_id));
      setCustomDishRequests((prev) => prev.map((r) => r.id === id ? {
        ...r, status: "cancelled", stock_reserved: false, cancelled_reason: reason.trim(),
        resolved_at: now, resolved_by: currentUser.full_name,
      } : r));
      logAudit({ store_id: currentStoreId, request_id: id, order_id: req.order_id, actor_id: currentUser.id, actor_name: currentUser.full_name, action: "cancelled", detail: `Cancelled — ${reason.trim()}${refund > 0 ? ` · ${formatTZS(refund)} refunded to wallet` : ""}${collected > 0 ? ` · ${formatTZS(collected)} cash returned` : ""}` });
      if (req.customer_id !== "walkin") {
        pushNotification({ store_id: currentStoreId, user_id: req.customer_id, kind: "order", title: "Order cancelled", body: `"${req.dish_name}" was cancelled — ${reason.trim()}.${refund > 0 ? ` ${formatTZS(refund)} is back in your wallet.` : ""}` });
      }
      return { ok: true };
    },

    payLaterRequests: scopedPayLater,
    creditLimitOf,
    debtorBalance,
    isOverdue,
    submitPayLaterRequest({ amount, reason }) {
      if (!currentUser || currentUser.role !== "customer") return { ok: false, reason: "Customers only" };
      const sid = activeStoreId;
      if (!sid) return { ok: false, reason: "Choose a store first" };
      if (!(amount > 0)) return { ok: false, reason: "Enter the amount you need" };
      if (payLaterRequests.some((r) => r.customer_id === currentUser.id && r.status === "pending")) {
        return { ok: false, reason: "You already have a pay-later request waiting for approval" };
      }
      const req: PayLaterRequest = {
        id: uid("pl"), store_id: sid, customer_id: currentUser.id, customer_name: currentUser.full_name,
        customer_phone: currentUser.phone, amount: Math.round(amount), reason: reason?.trim(),
        status: "pending", created_at: Date.now(),
      };
      setPayLaterRequests((prev) => [req, ...prev]);
      for (const staff of profiles.filter((p) => p.role === "staff" && p.store_id === sid)) {
        pushNotification({ store_id: sid, user_id: staff.id, kind: "info", title: "Pay-later request", body: `${currentUser.full_name} asked to pay later for ${formatTZS(req.amount)}. Review it in Customers → Pay later.` });
      }
      return { ok: true };
    },
    reviewPayLaterRequest(id, action, input) {
      if (!currentUser || currentUser.role !== "staff") return { ok: false, reason: "Staff only" };
      if (!can("customers.topup")) return { ok: false, reason: "Not allowed" };
      if (currentUser.staff_pin && input?.pin && !secretMatches(currentUser.staff_pin, input.pin, currentUser.id, "staff_pin")) return { ok: false, reason: "Incorrect PIN" };
      const req = payLaterRequests.find((r) => r.id === id);
      if (!req || req.status !== "pending") return { ok: false, reason: "Request not found" };
      const now = Date.now();
      const days = input?.days ?? store?.credit_terms_days ?? 7;
      setPayLaterRequests((prev) => prev.map((r) => r.id === id ? {
        ...r,
        status: action === "approve" ? "approved" : "rejected",
        due_at: action === "approve" ? now + days * 86400000 : undefined,
        reject_reason: action === "reject" ? (input?.reason ?? "Declined") : undefined,
        resolved_at: now, resolved_by: currentUser.full_name,
      } : r));
      pushNotification({
        store_id: req.store_id, user_id: req.customer_id, kind: "info",
        title: action === "approve" ? "Pay later approved ✅" : "Pay later declined",
        body: action === "approve"
          ? `You can spend up to ${formatTZS(req.amount)} on credit. Settle it within ${days} days to avoid an overdue flag.`
          : `Your pay-later request was declined — ${input?.reason ?? "please top up instead"}.`,
      });
      return { ok: true };
    },

    changeOwnPassword(newPassword) {
      if (!currentUser) return { ok: false, reason: "Not signed in" };
      if (newPassword.length < 4) return { ok: false, reason: "Password must be at least 4 characters" };
      if (currentUser.default_password && secretMatches(currentUser.default_password, newPassword, currentUser.id, "default_password")) {
        return { ok: false, reason: "Choose a password different from the one you were given" };
      }
      setProfiles((prev) => prev.map((p) => p.id === currentUser.id
        ? { ...p, password: newPassword, must_change_password: false } : p));
      void savePassword({ data: { targetId: currentUser.id, password: newPassword, mustChange: false } }).catch(() => {});
      return { ok: true };
    },
    resetCustomerPassword(customerId, pin) {
      if (!currentUser || currentUser.role !== "staff") return { ok: false, reason: "Staff only" };
      if (!can("customers.topup")) return { ok: false, reason: "Not allowed" };
      if (!currentUser.staff_pin) return { ok: false, reason: "Set your staff PIN first" };
      if (!secretMatches(currentUser.staff_pin, pin, currentUser.id, "staff_pin")) return { ok: false, reason: "Incorrect PIN" };
      const cust = profiles.find((p) => p.id === customerId && p.role === "customer");
      if (!cust) return { ok: false, reason: "Customer not found" };
      const pw = defaultPasswordFor(cust.phone);
      setProfiles((prev) => prev.map((p) => p.id === customerId
        ? { ...p, password: pw, default_password: pw, must_change_password: true } : p));
      void savePassword({ data: { targetId: customerId, password: pw, mustChange: true, newCustomer: { id: cust.id, full_name: cust.full_name, phone: cust.phone, store_id: cust.store_id ?? currentStoreId ?? "" } } }).catch(() => {});
      pushNotification({
        store_id: currentStoreId ?? cust.store_id ?? "", user_id: customerId, kind: "info",
        title: "Password reset", body: `${currentUser.full_name} reset your password to the default. You'll be asked to set a new one at your next sign-in.`,
      });
      return { ok: true, password: pw };
    },
    storefront: { storeId: storefrontStore?.id ?? null, store: storefrontStore, products: storefrontProducts },
    cartTotal,
    syncOutbox() {
      let synced = 0, failed = 0;
      const reasons: string[] = [];
      const now = Date.now();
      const result = new Map<string, Partial<PendingSale>>();
      const waiting = pendingSales.filter((x) => x.store_id === currentStoreId && isOpenQueued(x)).sort((a, b) => a.queued_at - b.queued_at);
      for (const p of waiting) {
        const d = decideReplay(p, { activeShiftId: activeShift?.id, orders });
        if (d.action === "recorded") { synced++; result.set(p.id, { sent_at: now, order_id: d.order_id, error: undefined, updated_at: now }); continue; }
        if (d.action === "blocked") { failed++; reasons.push(d.reason); result.set(p.id, { error: d.reason, tried_at: now, match_order_id: d.match_order_id, updated_at: now }); continue; }
        // The sale already happened: it keeps the time and the cashier it had, and is never refused for stock or permission.
        const replay: ReplayOptions = { queue_id: p.id, at: p.queued_at, cashier_id: p.cashier_id, cashier_name: p.cashier_name };
        let res: SaleResult;
        if (p.kind === "wallet" && p.customer_id) {
          res = _executePosSale(p.customer_id, p.items, p.cash_portion ?? 0, p.tender, p.reference, p.table_no, p.kitchen_note, p.prepare, undefined, false, replay);
        } else {
          res = _executeCashSale(p.items, p.cash_received ?? p.items.reduce((s, i) => s + i.price * i.qty, 0), p.customer_name ?? "Walk-in", p.tender, p.reference, p.table_no, p.kitchen_note, p.prepare, undefined, undefined, replay, p.channel);
        }
        if (res.ok) { synced++; result.set(p.id, { sent_at: now, order_id: res.order.id, error: undefined, match_order_id: undefined, updated_at: now }); }
        else { failed++; reasons.push(res.reason); result.set(p.id, { error: res.reason, tried_at: now, updated_at: now }); }
      }
      // Rows are kept and marked, never removed: the server keeps every row it was given and would hand a removed one back as waiting.
      if (result.size) setPendingSales((prev) => prev.map((x) => result.has(x.id) ? { ...x, ...result.get(x.id) } : x));
      return { synced, failed, reasons: [...new Set(reasons)] };
    },
    setAsideSale(id, reason) {
      if (!currentUser || currentUser.role !== "staff" || !can("pos.sell")) return { ok: false, reason: "Not allowed" };
      const p = pendingSales.find((x) => x.id === id && x.store_id === currentStoreId);
      if (!p || !isOpenQueued(p)) return { ok: false, reason: "This sale is not waiting any more" };
      if (!p.error) return { ok: false, reason: "Press Send first. A sale can be set aside only after sending it failed." };
      const text = reason.trim();
      if (text.length < 3) return { ok: false, reason: "Write the reason" };
      const now = Date.now();
      setPendingSales((prev) => prev.map((x) => x.id === id ? { ...x, updated_at: now, aside: { at: now, by_id: currentUser.id, by_name: currentUser.full_name, reason: text.slice(0, 200), shift_id: p.shift_id ?? activeShift?.id } } : x));
      return { ok: true };
    },
    markSaleRecorded(id) {
      if (!currentUser || currentUser.role !== "staff" || !can("pos.sell")) return { ok: false, reason: "Not allowed" };
      const p = pendingSales.find((x) => x.id === id && x.store_id === currentStoreId);
      if (!p || !isOpenQueued(p)) return { ok: false, reason: "This sale is not waiting any more" };
      if (!p.match_order_id) return { ok: false, reason: "No matching sale was found" };
      const now = Date.now();
      setPendingSales((prev) => prev.map((x) => x.id === id ? { ...x, updated_at: now, sent_at: now, order_id: p.match_order_id, error: undefined } : x));
      return { ok: true };
    },
    sendQueuedAnyway(id) {
      const now = Date.now();
      setPendingSales((prev) => prev.map((x) => x.id === id && x.store_id === currentStoreId && isOpenQueued(x) ? { ...x, updated_at: now, force_send: true, error: undefined, match_order_id: undefined } : x));
    },
    sendReceiptMessage(order, channel) {
      const cust = profiles.find((p) => p.id === order.customer_id);
      const to_phone = cust?.phone ?? "";
      const to_name = cust?.full_name ?? order.customer_name;
      if (!to_phone || !currentStoreId) return null;
      const log: SmsLog = {
        id: uid("sms"), store_id: currentStoreId, channel, to_phone, to_name,
        message: `BytePay receipt ${order.receipt_no ?? order.id} · TZS ${order.total_amount.toLocaleString()} · Thank you!`,
        kind: "receipt", created_at: Date.now(),
      };
      setSmsLogs((prev) => [log, ...prev]);
      return log;
    },
    tickets: scopedTickets,
    submitTicket({ subject, message, category, priority }) {
      if (!currentUser || currentUser.role !== "staff" || !currentStoreId) return null;
      if (!subject.trim() || !message.trim()) return null;
      const now = Date.now();
      const t: Ticket = {
        id: `TK-${now}`, store_id: currentStoreId, subject: subject.trim(), message: message.trim(), category, priority,
        status: "open", created_by_id: currentUser.id, created_by_name: currentUser.full_name,
        created_at: now, updated_at: now, replies: [],
      };
      setTickets((prev) => [t, ...prev]);
      return t;
    },
    replyToTicket(ticketId, body) {
      if (!body.trim()) return { ok: false, reason: "Reply cannot be empty" };
      const from: "store" | "admin" = superAdminSignedIn ? "admin" : "store";
      const author_name = superAdminSignedIn ? superAdmin.full_name : (currentUser?.full_name ?? "Unknown");
      const now = Date.now();
      setTickets((prev) => prev.map((t) => t.id === ticketId ? {
        ...t, updated_at: now,
        status: t.status === "open" ? "in_progress" : t.status,
        replies: [...t.replies, { id: `rep${now}`, from, author_name, body: body.trim(), created_at: now }],
      } : t));
      return { ok: true };
    },
    updateTicketStatus(ticketId, status) {
      setTickets((prev) => prev.map((t) => t.id === ticketId ? { ...t, status, updated_at: Date.now() } : t));
    },
    superAdmin,
    isAdminSignedIn: superAdminSignedIn,
    adminLogin(verified, token) {
      if (verified === true) {
        if (token) {
          // Keep any staff sign-in on this phone so it can be restored on admin sign-out.
          try { const prev = getSessionToken(); if (prev) localStorage.setItem("bitepay.prev_session", prev); } catch { /* ignore */ }
          saveSessionToken(token);
        }
        setSuperAdminSignedIn(true);
        setAdminAuditLog((prev) => [{ id: uid("au"), action: "sign_in", detail: "Admin signed in", created_at: Date.now() }, ...prev]);
        return true;
      }
      return false;
    },
    adminLogout() {
      let prev: string | null = null;
      try { prev = localStorage.getItem("bitepay.prev_session"); localStorage.removeItem("bitepay.prev_session"); } catch { /* ignore */ }
      saveSessionToken(prev);
      if (!prev) void logoutSession();
      setSuperAdminSignedIn(false);
    },
    addSubscriptionDays(days, storeId) {
      const targetId = storeId ?? currentStoreId;
      if (!targetId || days === 0) return;
      const target = stores.find((s) => s.id === targetId);
      if (!target) return;
      const nowMs = Date.now();
      const base = Math.max(target.subscription.expires_at, nowMs);
      const newExpiry = base + days * 86400000;
      const newStatus: SubscriptionStatus = newExpiry > nowMs ? "active" : "expired";
      setStores((prev) => prev.map((s) => orgIdOf(s) === orgIdOf(target) ? { ...s, subscription: { ...s.subscription, expires_at: newExpiry, status: newStatus } } : s));
      setAdminAuditLog((prev) => [{ id: uid("au"), action: "extend_subscription", detail: `${days > 0 ? "+" : ""}${days} days on ${target.name}`, created_at: Date.now() }, ...prev]);
    },
    changePlan(plan, storeId) {
      const targetId = storeId ?? currentStoreId;
      if (!targetId) return;
      const target = stores.find((s) => s.id === targetId);
      setStores((prev) => prev.map((s) => target && orgIdOf(s) === orgIdOf(target) ? { ...s, subscription: (({ product: _p, currency: _c, price: _pr, cycle: _cy, catalog: _ca, ...rest }) => ({ ...rest, plan, monthly_price: PLAN_PRICE[plan] }))(s.subscription) } : s));
      setAdminAuditLog((prev) => [{ id: uid("au"), action: "change_plan", detail: `Plan → ${PLAN_LABEL[plan]}`, created_at: Date.now() }, ...prev]);
    },
    setSubscriptionStatus(status, storeId) {
      const targetId = storeId ?? currentStoreId;
      if (!targetId) return;
      const target = stores.find((s) => s.id === targetId);
      setStores((prev) => prev.map((s) => target && orgIdOf(s) === orgIdOf(target) ? { ...s, subscription: { ...s.subscription, status } } : s));
      setAdminAuditLog((prev) => [{ id: uid("au"), action: "status_change", detail: `Status → ${status}`, created_at: Date.now() }, ...prev]);
    },
    adminAuditLog,
    subscriptionPayments,
    submitSubscriptionPayment({ plan, receipt_no, payer_name, amount, storeId }) {
      const targetId = storeId ?? currentStoreId;
      const target = stores.find((s) => s.id === targetId);
      if (!target) return { ok: false, reason: "No store selected" };
      if (!receipt_no.trim()) return { ok: false, reason: "Enter the payment receipt number" };
      if (subscriptionPayments.some((p) => p.receipt_no.trim().toLowerCase() === receipt_no.trim().toLowerCase())) {
        return { ok: false, reason: "That receipt number was already submitted" };
      }
      const row: SubscriptionPayment = {
        id: uid("sp"), store_id: target.id, store_name: target.name, plan,
        amount: amount ?? findItem(commercial.catalogs.local, plan)?.price ?? PLAN_PRICE[plan], receipt_no: receipt_no.trim(),
        payer_name: (payer_name ?? currentUser?.full_name ?? "").trim(),
        submitted_by_id: currentUser?.id ?? "", submitted_by_name: currentUser?.full_name ?? "Owner",
        status: "pending", created_at: Date.now(),
      };
      setSubscriptionPayments((prev) => [row, ...prev]);
      setAdminAuditLog((prev) => [{ id: uid("au"), action: "subscription_payment_submitted", detail: `${target.name} · ${PLAN_LABEL[plan]} · receipt ${row.receipt_no}`, created_at: Date.now() }, ...prev]);
      return { ok: true };
    },
    reviewSubscriptionPayment(id, action, note) {
      const row = subscriptionPayments.find((p) => p.id === id);
      if (!row || row.status !== "pending") return { ok: false, reason: "Payment not found" };
      setSubscriptionPayments((prev) => prev.map((p) => p.id === id ? { ...p, status: action === "approve" ? "approved" : "rejected", reviewed_at: Date.now(), note } : p));
      if (action === "approve") {
        const nowMs = Date.now();
        setStores((prev) => prev.map((s) => {
          const target = prev.find((x) => x.id === row.store_id);
          if (!target || orgIdOf(s) !== orgIdOf(target)) return s;
          const base = Math.max(s.subscription.expires_at, nowMs);
          const { product: _p, ...rest } = s.subscription;
          return { ...s, subscription: { ...rest, plan: row.plan, monthly_price: row.amount || PLAN_PRICE[row.plan], expires_at: base + 30 * 86400000, status: "active", currency: "TZS", price: row.amount || PLAN_PRICE[row.plan], cycle: "monthly", catalog: "local" } };
        }));
      }
      setAdminAuditLog((prev) => [{ id: uid("au"), action: action === "approve" ? "subscription_payment_approved" : "subscription_payment_rejected", detail: `${row.store_name} · ${PLAN_LABEL[row.plan]} · receipt ${row.receipt_no}`, created_at: Date.now() }, ...prev]);
      return { ok: true };
    },
    commercial,
    saveCommercial(next, summary) {
      if (!superAdminSignedIn) return { ok: false, reason: "Only the platform admin can change pricing" };
      try { validateCommercial(next); } catch (e) { return { ok: false, reason: e instanceof Error ? e.message : "Invalid pricing settings" }; }
      setCommercialConfig([{ ...next, id: "commercial", updated_at: Date.now() }]);
      setAdminAuditLog((prev) => [{ id: uid("au"), action: "pricing_updated", detail: summary.slice(0, 200), created_at: Date.now() }, ...prev]);
      return { ok: true };
    },
    billingRecords,
    recordBilling(input) {
      if (!superAdminSignedIn) return { ok: false, reason: "Only the platform admin can record billing" };
      if (input.reference.trim() && billingRecords.some((b) => b.status === "paid" && b.reference.trim().toLowerCase() === input.reference.trim().toLowerCase())) return { ok: false, reason: "That payment reference is already recorded" };
      const nowMs = Date.now();
      const number = `INV-${new Date(nowMs).getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const made = makeBilling(commercial, { ...input, id: uid("bill"), number, now: nowMs });
      if (!made.ok) return made;
      const rec = made.record;
      try { validateBillingRecord(rec); } catch (e) { return { ok: false, reason: e instanceof Error ? e.message : "Invalid payment" }; }
      setBillingRecords((prev) => [rec, ...prev]);
      setStores((prev) => prev.map((s) => orgIdOf(s) === rec.org_id ? { ...s, subscription: subscriptionAfterBilling(s.subscription, rec, nowMs) } : s));
      setAdminAuditLog((prev) => [{ id: uid("au"), action: "billing_recorded", detail: `${rec.number} · ${rec.customer_name} · ${rec.currency} ${rec.total} · ${rec.region}`, created_at: nowMs }, ...prev]);
      return { ok: true, value: { number } };
    },
    voidBilling(id, note) {
      if (!superAdminSignedIn) return { ok: false, reason: "Only the platform admin can cancel billing" };
      if (!note.trim()) return { ok: false, reason: "Enter the reason" };
      const row = billingRecords.find((b) => b.id === id);
      if (!row || row.status !== "paid") return { ok: false, reason: "Record not found" };
      setBillingRecords((prev) => prev.map((b) => b.id === id ? { ...b, status: "void", note: note.trim(), updated_at: Date.now() } : b));
      setAdminAuditLog((prev) => [{ id: uid("au"), action: "billing_voided", detail: `${row.number} · ${row.customer_name} · ${note.trim().slice(0, 120)}`, created_at: Date.now() }, ...prev]);
      return { ok: true };
    },
    subscriptionDaysLeft() {
      if (!store) return 0;
      return Math.max(0, Math.ceil((store.subscription.expires_at - Date.now()) / 86400000));
    },
    isSubscriptionBlocked() {
      if (!store) return false;
      const s = store.subscription;
      if (s.status === "suspended") return true;
      if (s.expires_at < Date.now()) return true;
      return false;
    },
  }), [returnCasesHere, currentUser, sessionReady, canteenGroups, orgOfCurrent, profiles, scopedProfiles, scopedProducts, scopedOrders, scopedTx, cart, scopedRaw, scopedBatches, cookedCommodityBatches, menuPortionMappings, cookedCommodityUsages, scopedWaste, scopedPurchases, scopedExpenses, cash, bank, receiptSeq, scopedShifts, activeShift, scopedPending, scopedSms, scopedNotifs, scopedRequests, scopedCustomDishes, customDishRequests, isOnline, sync, store, stores, currentStoreId, hasOwner, LOW_BALANCE_THRESHOLD, hasStaffRole, can, _executePosSale, _executeCashSale, archivedProducts, pushNudgeIfLow, pushNotification, tickets, scopedTickets, superAdminSignedIn, adminAuditLog, subscriptionPayments, commercial, billingRecords, treasuries, orders, batches, products, rawMaterials, rawStockMovements, cookedPotRecipes, setRawMaterials, pendingSales, adjustBank, adjustCash, adjustAccount, activeStoreId, transactions, topUpRequests, purchases, expenses, wastage, shifts, notifications, menuAudits, payLaterRequests, scopedTables, scopedPayouts, commissionPayouts, tableAssignments, setTableAssignments, openBills, vendors, goodsReceipts, riderHandovers, vendorPayments, fundTransfers, balanceAdjustments, itemImports, lossClears, returnRequests, staffDebtPayments, roster, rosterHere, rosterPolicy, returnRecords, safeMovements, hotelRooms, hotelStays, buffetRates, membershipPackages, members, retailStockById, batchPlatesById, potTotalsNow, branchData]);

  // ---- Nightly commission payout run -------------------------------------
  // Once a day (first staff session after midnight) yesterday's commission is
  // booked as a Labor expense and credited to each member's balance.
  const nightlyRef = useRef<string>("");
  const valueRef = useRef(value);
  valueRef.current = value;
  useEffect(() => {
    if (!currentStoreId || !currentUser || currentUser.role !== "staff") return;
    if (!sync.hydrated) return;
    const tick = () => {
      const key = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      if (nightlyRef.current === key) return;
      nightlyRef.current = key;
      valueRef.current.runCommissionPayout({ auto: true });
    };
    tick();
    // Re-check every minute so an open till books the run right after midnight.
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, [currentStoreId, currentUser, sync.hydrated]);

  // ---- Move inline dish photos to server file storage -------------------
  const uploadingRef = useRef(false);
  useEffect(() => {
    if (!isOnline || !sync.hydrated || uploadingRef.current || rawUser?.role !== "staff") return;
    const inline = products.filter((p) => p.image?.startsWith("data:"));
    if (!inline.length) return;
    uploadingRef.current = true;
    void (async () => {
      for (const p of inline.slice(0, 5)) {
        try {
          const { url } = await uploadImage({ data: { dataUrl: p.image! } });
          setProducts((prev) => prev.map((x) => x.id === p.id && x.image === p.image ? { ...x, image: url } : x));
        } catch { break; }
      }
      uploadingRef.current = false;
    })();
  }, [products, isOnline, sync.hydrated, rawUser?.role]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used within StoreProvider");
  return ctx;
}

export const formatTZS = (n: number) => `TZS ${n.toLocaleString("en-US")}`;
