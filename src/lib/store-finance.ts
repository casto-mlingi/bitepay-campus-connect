/**
 * One store's money, worked out from that store's records alone.
 *
 * Everything that shows finance figures (Finance, Income Statement, Analytics, the Dashboard and its
 * "several stores" view) calls these functions, so a store has exactly one answer for "what did we earn".
 *   revenue = sales without VAT, refunds netted off
 *   cogs    = cost of what was sold (retail: stored sale cost, else average unit cost; hospitality: batch costing)
 *   opex    = expenses + wastage + loyalty cashback
 * Customer wallets belong to the whole store GROUP (one wallet across its stores), so wallet figures are the same
 * for every store of a group; the Dashboard counts them once per group when it adds stores together.
 */
import { stockLosses, debtCosts, debtMoves } from "./staff-books";
import { clearedIds, type LossClear } from "./loss-clear";
import { heldStock, restockedMap, returnCases, returnLossEntries, recoveryMoves, RECOVERY_PREFIX, type ReturnRecord } from "./return-cases";
import type { StaffDebtPayment } from "./staff-debts";
import { buildLedger, type LedgerEntry } from "./accounting";
import { riderBooks, type RiderHandover } from "./delivery";
import { hospitalityCosting } from "./hospitality-costing";
import { isRetail } from "./business-rules";
import { storeFeatures } from "./store-modules";
import { retailStockMap, retailUnitCostMap } from "./retail-stock";
import { buildReceivables } from "./receivables";
import { debtSince } from "./pos-payments";
import type {
  Store, Order, Purchase, Expense, Product, RawMaterial, CookingBatch, CookedCommodityBatch, CookedCommodityUsage,
  Transaction, Shift, Profile, OpenBill, PayLaterRequest,
} from "./store";
import type { VendorPayment } from "./payables";
import type { FundTransfer } from "./shift-controls";

/** Everything the finance screens read about one store. Built by the store context (branchData). */
export type BranchData = {
  store: Store;
  /** Store group that owns the customers' shared wallet. */
  orgId: string;
  orders: Order[];
  purchases: Purchase[];
  expenses: Expense[];
  /** Active (not archived) products. */
  products: Product[];
  rawMaterials: RawMaterial[];
  batches: CookingBatch[];
  cookedCommodityBatches: CookedCommodityBatch[];
  cookedCommodityUsages: CookedCommodityUsage[];
  vendorPayments: VendorPayment[];
  fundTransfers: FundTransfer[];
  transactions: Transaction[];
  shifts: Shift[];
  staffDebtPayments?: StaffDebtPayment[];
  /** Inspection decisions and supplier answers for returned goods (return-cases). */
  returnRecords?: ReturnRecord[];
  /** Stock-adjustment losses the owner cleared (loss-clear): the stock stays, its money value no longer counts. */
  lossClears?: LossClear[];
  cash: number;
  bank: number;
  /** Customers of the store group, each with the live group wallet balance. */
  customers: Profile[];
  receivableOrders: (Order & { outstanding: number })[];
  openBills: OpenBill[];
  payLater: PayLaterRequest[];
  /** Rider cash handovers, shortages and write-offs of this store (delivery.ts). */
  riderHandovers?: RiderHandover[];
};

type Dated = { id: string; date: number; amount: number; memo?: string };
const NO_WASTE: Dated[] = [];

export function storeBooks(d: BranchData) {
  const hospitality = hospitalityCosting(d.orders, d.batches, d.cookedCommodityBatches, d.cookedCommodityUsages);
  const retail = isRetail(d.store?.business_type);
  const features = storeFeatures(d.store);

  const rawInventoryValue = d.rawMaterials.reduce((s, r) => s + r.stock * r.avg_cost, 0);
  const finishedGoodsValue = hospitality.inventoryValue;

  let retailBook = { value: 0, low: 0, out: 0, cost: new Map<string, number>() };
  if (retail) {
    const stock = retailStockMap(d.products, d.purchases, d.orders, restockedMap(d.returnRecords ?? [])), cost = retailUnitCostMap(d.products, d.purchases);
    let value = 0, low = 0, out = 0;
    for (const p of d.products) {
      const q = stock.get(p.id) ?? 0;
      value += q * (cost.get(p.id) ?? 0);
      // Only items the owner set a "low stock" level for are flagged, so a 17,000-item catalogue is not all alerts.
      if (p.low_stock_threshold != null && !p.archived_at) { if (q <= 0) out++; else if (q <= p.low_stock_threshold) low++; }
    }
    retailBook = { value, low, out, cost };
  }

  // Returned goods waiting for inspection are out of stock but still ours, so they stay in the inventory value until decided.
  const heldReturns = retail ? heldStock(returnCases(d.orders), d.returnRecords ?? []) : { qty: new Map<string, number>(), value: 0, count: 0 };
  const totalInventoryValue = rawInventoryValue + finishedGoodsValue + (retail ? retailBook.value + heldReturns.value : 0);
  const customers = d.customers.filter((p) => p.role === "customer");
  const walletLiabilities = customers.reduce((s, p) => s + Math.max(0, p.wallet_balance), 0);
  const walletReceivables = customers.reduce((s, p) => s + Math.max(0, -p.wallet_balance), 0);

  const grossRevenue = d.orders.reduce((s, o) => s + o.total_amount - (o.vat_amount ?? 0), 0);
  const wasteEntries: Dated[] = [...(retail ? NO_WASTE : hospitality.wasteEntries), ...stockLosses(d.purchases, d.lossClears?.length ? clearedIds(d.lossClears) : undefined), ...(retail ? returnLossEntries(d.returnRecords ?? []) : NO_WASTE)];
  const costEntries: Dated[] = retail
    ? d.orders.map((o) => ({ id: o.id, date: o.created_at, amount: o.cost_amount ?? Math.round(o.items.reduce((sum, i) => sum + (retailBook.cost.get(i.product_id) ?? 0) * i.qty, 0)) }))
    : hospitality.entries;
  const cogs = retail ? costEntries.reduce((sum, e) => sum + e.amount, 0) : hospitality.cogs;
  const grossProfit = grossRevenue - cogs;
  const staffCosts = debtCosts(d.staffDebtPayments ?? []);
  const opex = [...d.expenses, ...staffCosts].reduce((s, e) => s + e.amount, 0) + wasteEntries.reduce((s, e) => s + e.amount, 0) + d.orders.reduce((s, o) => s + (o.loyalty_earned ?? 0), 0);
  const netProfit = grossProfit - opex;

  return {
    hospitality, retail, features, retailBook, heldReturns, rawInventoryValue, finishedGoodsValue, totalInventoryValue, walletLiabilities, walletReceivables,
    grossRevenue, wasteEntries, staffCosts, costEntries, cogs, grossProfit, opex, netProfit,
  };
}
export type StoreBooks = ReturnType<typeof storeBooks>;

/** The store's double-entry ledger, built exactly as the Journal and Books build it. */
export function storeLedger(d: BranchData, b: StoreBooks): LedgerEntry[] {
  const riders = riderBooks(d.orders, d.riderHandovers ?? []);
  return buildLedger({
    riderHeld: riders.held, riderDebt: riders.debt,
    orders: d.orders, purchases: d.purchases, vendorPayments: d.vendorPayments, expenses: d.expenses,
    cogs: b.cogs, debtMoves: [...debtMoves(d.shifts, d.staffDebtPayments ?? []), ...recoveryMoves(d.returnRecords ?? [])], costEntries: b.costEntries,
    // Supplier money coming back is cash, not stock: it enters the ledger through debtMoves, not as a negative stock loss.
    wasteEntries: b.wasteEntries.filter((e) => !e.id.startsWith(RECOVERY_PREFIX)), cash: d.cash, bank: d.bank,
    walletLiabilities: b.walletLiabilities, inventoryValue: b.totalInventoryValue, walletReceivables: b.walletReceivables,
    walletPayouts: d.transactions.filter((t) => t.wallet_payout),
    walletTopups: d.transactions.filter((t) => t.type === "topup"),
    fundTransfers: d.fundTransfers,
  } as Parameters<typeof buildLedger>[0]);
}

/**
 * Everything customers owe the store, aged: unpaid delivery orders and open tabs (this store's), plus pay-later wallet debt
 * (the store GROUP's: pass walletDebt=false for the second and later stores of a group so it is counted once).
 */
export function storeReceivableItems(d: BranchData, walletDebt = true) {
  const debtors = walletDebt ? d.customers.filter((p) => p.role === "customer").map((p) => {
    const lines = d.payLater.filter((r) => r.customer_id === p.id && r.status === "approved");
    const due = lines.length ? Math.min(...lines.map((r) => r.due_at ?? Infinity)) : undefined;
    return {
      customer_id: p.id, name: p.full_name, phone: p.phone, balance: p.wallet_balance < 0 ? -p.wallet_balance : 0,
      since: debtSince(d.transactions.filter((t) => t.customer_id === p.id), p.wallet_balance),
      due: due !== undefined && Number.isFinite(due) ? due : undefined,
    };
  }) : [];
  return buildReceivables({ orders: d.receivableOrders, tabs: d.openBills, debtors, termsDays: d.store?.credit_terms_days ?? 7 });
}

/** Remembers a result until one of its inputs is a different object. Lets the store context hand out stable arrays. */
export function createMemo() {
  const seen = new Map<string, { deps: unknown[]; val: unknown }>();
  return <T,>(key: string, deps: unknown[], make: () => T): T => {
    const hit = seen.get(key);
    if (hit && hit.deps.length === deps.length && hit.deps.every((x, i) => Object.is(x, deps[i]))) return hit.val as T;
    const val = make();
    seen.set(key, { deps, val });
    return val;
  };
}

/* Results are remembered per BranchData object. The store context hands out the same object until one of the store's
   records changes, so Finance, the Dashboard and Analytics share one calculation instead of repeating it. */
const booksCache = new WeakMap<BranchData, StoreBooks>();
export function booksOf(d: BranchData): StoreBooks {
  let v = booksCache.get(d);
  if (!v) { v = storeBooks(d); booksCache.set(d, v); }
  return v;
}
const ledgerCache = new WeakMap<BranchData, LedgerEntry[]>();
export function ledgerOf(d: BranchData): LedgerEntry[] {
  let v = ledgerCache.get(d);
  if (!v) { v = storeLedger(d, booksOf(d)); ledgerCache.set(d, v); }
  return v;
}
const receivableCache = new WeakMap<BranchData, { with?: ReturnType<typeof storeReceivableItems>; without?: ReturnType<typeof storeReceivableItems> }>();
export function receivablesOf(d: BranchData, walletDebt = true) {
  const slot = receivableCache.get(d) ?? {};
  receivableCache.set(d, slot);
  const key = walletDebt ? "with" : "without";
  return (slot[key] ??= storeReceivableItems(d, walletDebt));
}
