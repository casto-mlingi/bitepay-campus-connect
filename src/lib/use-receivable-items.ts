import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { buildReceivables } from "@/lib/receivables";
import { debtSince } from "@/lib/pos-payments";

/** Everything customers owe the store (pay-on-delivery, pay-later wallet debt, open tabs), aged. Shared by the Customer Balances screen and the dashboard. */
export function useReceivableItems() {
  const { receivables, openBills, profiles, payLaterRequests, debtorBalance, store, transactions } = useStore();
  return useMemo(() => {
    const debtors = profiles.filter((p) => p.role === "customer").map((p) => {
      const lines = payLaterRequests.filter((r) => r.customer_id === p.id && r.status === "approved");
      return {
        customer_id: p.id, name: p.full_name, phone: p.phone, balance: debtorBalance(p.id),
        since: debtSince(transactions.filter((t) => t.customer_id === p.id), p.wallet_balance),
        due: lines.length ? Math.min(...lines.map((r) => r.due_at ?? Infinity)) : undefined,
      };
    }).map((d) => ({ ...d, due: Number.isFinite(d.due) ? d.due : undefined }));
    return buildReceivables({ orders: receivables, tabs: openBills, debtors, termsDays: store?.credit_terms_days ?? 7 });
  }, [receivables, openBills, profiles, payLaterRequests, debtorBalance, store?.credit_terms_days, transactions]);
}
