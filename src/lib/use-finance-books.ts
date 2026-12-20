import { useStore } from "@/lib/store";
import { booksOf, ledgerOf, type BranchData } from "@/lib/store-finance";

const EMPTY: BranchData = {
  store: null as never, orgId: "", orders: [], purchases: [], expenses: [], products: [], rawMaterials: [], batches: [],
  cookedCommodityBatches: [], cookedCommodityUsages: [], vendorPayments: [], fundTransfers: [], transactions: [], shifts: [],
  cash: 0, bank: 0, customers: [], receivableOrders: [], openBills: [], payLater: [],
};

/** A store's records for the finance maths. The same object until something it reads changes. */
export function useBranch(storeId?: string | null): BranchData {
  const { branchData, currentStoreId } = useStore();
  return branchData(storeId === undefined ? currentStoreId : storeId) ?? EMPTY;
}

/**
 * The store's money figures, worked out once (store-finance). Finance, the Dashboard, the Income Statement and
 * Analytics all read these, so one question ("what did we earn?") never has two answers.
 */
export function useFinanceBooks() {
  return booksOf(useBranch());
}

/** The store's double-entry ledger, built the same way the Journal and Books build it. Only call it on screens that need it. */
export function useFinanceLedger() {
  return ledgerOf(useBranch());
}
