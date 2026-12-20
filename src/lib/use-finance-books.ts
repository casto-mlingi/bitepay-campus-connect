import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { hospitalityCosting } from "@/lib/hospitality-costing";
import { storeFeatures } from "@/lib/store-modules";
import { isRetail } from "@/lib/business-rules";
import { retailStockMap, retailUnitCostMap } from "@/lib/retail-stock";
import { buildLedger } from "@/lib/accounting";

const NO_WASTE: { id: string; date: number; amount: number }[] = [];

/**
 * The store's money figures, worked out once. Finance, the dashboard and Analytics all read these,
 * so one question ("what did we earn?") never has two answers.
 *   revenue  = sales without VAT, refunds netted off
 *   cogs     = cost of what was sold (retail: stored sale cost, else average unit cost; hospitality: batch costing)
 *   opex     = expenses + wastage + loyalty cashback
 */
export function useFinanceBooks() {
  const { rawMaterials, batches, profiles, orders, purchases, expenses, products, store, cookedCommodityBatches, cookedCommodityUsages } = useStore();
  const hospitality = useMemo(() => hospitalityCosting(orders, batches, cookedCommodityBatches, cookedCommodityUsages), [orders, batches, cookedCommodityBatches, cookedCommodityUsages]);
  const retail = isRetail(store?.business_type);
  const features = storeFeatures(store);

  const rawInventoryValue = useMemo(() => rawMaterials.reduce((s, r) => s + r.stock * r.avg_cost, 0), [rawMaterials]);
  const finishedGoodsValue = hospitality.inventoryValue;

  const retailBook = useMemo(() => {
    if (!retail) return { value: 0, low: 0, out: 0, cost: new Map<string, number>() };
    const stock = retailStockMap(products, purchases, orders), cost = retailUnitCostMap(products, purchases);
    let value = 0, low = 0, out = 0;
    for (const p of products) {
      const q = stock.get(p.id) ?? 0;
      value += q * (cost.get(p.id) ?? 0);
      // Only items the owner set a "low stock" level for are flagged, so a 17,000-item catalogue is not all alerts.
      if (p.low_stock_threshold != null && !p.archived_at) { if (q <= 0) out++; else if (q <= p.low_stock_threshold) low++; }
    }
    return { value, low, out, cost };
  }, [retail, products, purchases, orders]);

  const totalInventoryValue = rawInventoryValue + finishedGoodsValue + (retail ? retailBook.value : 0);
  const walletLiabilities = useMemo(() => profiles.filter((p) => p.role === "customer").reduce((s, p) => s + Math.max(0, p.wallet_balance), 0), [profiles]);
  const walletReceivables = useMemo(() => profiles.filter((p) => p.role === "customer").reduce((s, p) => s + Math.max(0, -p.wallet_balance), 0), [profiles]);

  const grossRevenue = useMemo(() => orders.reduce((s, o) => s + o.total_amount - (o.vat_amount ?? 0), 0), [orders]);
  const wasteEntries = retail ? NO_WASTE : hospitality.wasteEntries;
  const costEntries = useMemo(() => retail
    ? orders.map((o) => ({ id: o.id, date: o.created_at, amount: o.cost_amount ?? Math.round(o.items.reduce((sum, i) => sum + (retailBook.cost.get(i.product_id) ?? 0) * i.qty, 0)) }))
    : hospitality.entries, [retail, orders, retailBook.cost, hospitality.entries]);
  const cogs = retail ? costEntries.reduce((sum, e) => sum + e.amount, 0) : hospitality.cogs;
  const grossProfit = grossRevenue - cogs;
  const opex = expenses.reduce((s, e) => s + e.amount, 0) + wasteEntries.reduce((s, e) => s + e.amount, 0) + orders.reduce((s, o) => s + (o.loyalty_earned ?? 0), 0);
  const netProfit = grossProfit - opex;

  return {
    hospitality, retail, features, retailBook, rawInventoryValue, finishedGoodsValue, totalInventoryValue, walletLiabilities, walletReceivables,
    grossRevenue, wasteEntries, costEntries, cogs, grossProfit, opex, netProfit,
  };
}

/** The store's double-entry ledger, built the same way the Journal and Books build it. Only call it on screens that need it. */
export function useFinanceLedger(books: ReturnType<typeof useFinanceBooks>) {
  const { orders, purchases, expenses, vendorPayments, cash, bank, transactions, fundTransfers } = useStore();
  const { cogs, costEntries, wasteEntries, walletLiabilities, walletReceivables, totalInventoryValue } = books;
  return useMemo(() => buildLedger({
    orders, purchases, vendorPayments, expenses, cogs, costEntries, wasteEntries, cash, bank,
    walletLiabilities, inventoryValue: totalInventoryValue, walletReceivables,
    walletPayouts: transactions.filter((t) => t.wallet_payout),
    walletTopups: transactions.filter((t) => t.type === "topup"),
    fundTransfers,
  }), [orders, purchases, vendorPayments, expenses, cogs, costEntries, wasteEntries, cash, bank, walletLiabilities, walletReceivables, totalInventoryValue, transactions, fundTransfers]);
}
