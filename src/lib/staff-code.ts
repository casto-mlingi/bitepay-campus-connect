const ROLE: Record<string, string> = { owner: "OWN", supervisor: "SUP", cashier: "CSH", grn_manager: "GRN", waiter: "WTR", kitchen: "KIT", delivery: "DLV" };

/** A code such as ASA-CSH-0012. The number is never given out twice and the code never changes. */
export function nextStaffCode(shop: string, role: string, used: (string | undefined)[]): string {
  const prefix = shop.replace(/[^a-z]/gi, "").slice(0, 3).toUpperCase() || "STF";
  const last = used.reduce((n, c) => Math.max(n, Number(c?.split("-").pop()) || 0), 0);
  return `${prefix}-${ROLE[role] ?? "STF"}-${String(last + 1).padStart(4, "0")}`;
}
