import { useBranch } from "@/lib/use-finance-books";
import { receivablesOf } from "@/lib/store-finance";

/** Everything customers owe the store (pay-on-delivery, pay-later wallet debt, open tabs), aged. Shared by the Customer Balances screen and the dashboard. */
export function useReceivableItems() {
  return receivablesOf(useBranch(), true);
}
