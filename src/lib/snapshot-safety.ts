import { validateCommercial, validateBillingRecord, mergeBillingRecord, type BillingRecord } from "./commercial";
import { keepRecords, type StaffRecord } from "./staff-records";
import { rosterWriteOk } from "./roster";
import { ownerPackage, storeCreationReason, type PlanStore } from "./subscription-rules";
import { validatePotSnapshot } from "./pot-snapshot-safety";
import { mergeIncomingSecrets } from "./secret-hash";
import { isRetail } from "./business-rules";
export type SnapshotData = Record<string, unknown>;

export function isLocalSyncHost(host: string): boolean {
  const hostname = host.toLowerCase().replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname.endsWith(".localhost");
}

/** Updates may change records, but an ordinary sync must never erase a row. */
export function assertPreservesRecords(previous: SnapshotData, next: SnapshotData): void {
  for (const [field, rows] of Object.entries(previous)) {
    if (!Array.isArray(rows)) continue;
    const incoming = next[field];
    if (!Array.isArray(incoming)) throw new Error(`Data protection: missing ${field}`);
    const ids = new Set(incoming.map((row) => row?.id));
    for (const row of rows) {
      if (row?.id != null && !ids.has(row.id)) throw new Error(`Data protection: ${field} records cannot be removed by sync`);
    }
  }
  const treasury = previous.treasuries;
  if (treasury && typeof treasury === "object") {
    const incoming = next.treasuries;
    for (const id of Object.keys(treasury)) {
      if (!incoming || typeof incoming !== "object" || !(id in incoming)) throw new Error("Data protection: treasury cannot be removed");
    }
  }
}

/** Ignore stale copies belonging to other stores; clients cannot replace them. */
export function scopedSnapshotUpdate(previous: SnapshotData, incoming: SnapshotData, userId: string, storeIds: Set<string>, role = "staff"): SnapshotData {
  validatePotSnapshot(previous, incoming, userId, storeIds, role);
  const result = { ...previous };
  // Authorize new branches against the locked server snapshot, never client-selected plans.
  const authorizedStores = new Set(storeIds);
  const oldStores = (Array.isArray(previous.stores) ? previous.stores : []) as PlanStore[];
  const incomingStores = (Array.isArray(incoming.stores) ? incoming.stores : []) as PlanStore[];
  const actor = (previous.profiles as Record<string, unknown>[] | undefined)?.find((p) => p.id === userId);
  const newBranches: PlanStore[] = [];
  for (const row of incomingStores) {
    if (oldStores.some((s) => s.id === row.id) || row.owner_user_id !== userId) continue;
    if (role !== "staff" || !oldStores.some((s) => s.owner_user_id === userId) || !actor) throw new Error("Only a verified owner can create a branch");
    const error = storeCreationReason([...oldStores, ...newBranches], userId);
    if (error) throw new Error(error);
    const account = ownerPackage(oldStores, userId);
    if (!account.billing) throw new Error("Account package unavailable");
    const branch = { ...row, subscription: { ...account.billing.subscription } };
    newBranches.push(branch);
    authorizedStores.add(row.id);
  }
  for (const [field, value] of Object.entries(incoming)) {
    if (Array.isArray(value)) {
      const old = Array.isArray(previous[field]) ? previous[field] : [];
      const rows = new Map(old.map((row) => [row.id, row]));
      for (const row of value) {
        if (!row || typeof row !== "object" || typeof row.id !== "string") throw new Error("Invalid snapshot record");
        const existing = rows.get(row.id);
        if (field === "shifts" && existing?.closed_at && (existing?.witness_id || existing?.verified_close)) continue;
        if (field === "shifts" && (row.witness_id || row.verified_close) && !(existing?.witness_id || existing?.verified_close)) throw new Error("Closing a shift requires the verified server close");
        if (field === "stores" && storeIds.has(row.id) && existing && row.loyalty_percentage != null && row.loyalty_percentage !== existing.loyalty_percentage) {
          const actor = (previous.profiles as Record<string, unknown>[] | undefined)?.find((p) => p.id === userId);
          const memberships = actor?.memberships as { store_id: string; staff_role: string }[] | undefined;
          const staffRole = memberships?.find((m) => m.store_id === row.id)?.staff_role ?? (actor?.store_id === row.id ? actor?.staff_role : undefined);
          if (role === "customer" || !["owner", "supervisor"].includes(String(staffRole))) throw new Error("Only the owner or manager may change loyalty");
          if (typeof row.loyalty_percentage !== "number" || !Number.isFinite(row.loyalty_percentage) || row.loyalty_percentage < 0 || row.loyalty_percentage > 100) throw new Error("Invalid loyalty percentage");
        }
        if (field === "stores" && storeIds.has(row.id) && existing && row.customer_debt_limit != null && row.customer_debt_limit !== existing.customer_debt_limit && role !== "customer") {
          const actor = (previous.profiles as Record<string, unknown>[] | undefined)?.find((p) => p.id === userId);
          const memberships = actor?.memberships as { store_id: string; staff_role: string }[] | undefined;
          const staffRole = memberships?.find((m) => m.store_id === row.id)?.staff_role ?? (actor?.store_id === row.id ? actor?.staff_role : undefined);
          if (staffRole !== "owner" && staffRole !== "supervisor") throw new Error("Only the store owner or manager may change the customer debt limit");
          if (!Number.isSafeInteger(row.customer_debt_limit) || Number(row.customer_debt_limit) < 0) throw new Error("Invalid customer debt limit");
        }
        // Roster: planning and excuses belong to supervisors and the owner, clock presses to the person; anything else is ignored, never an error.
        if (field === "roster" && (role === "customer" || !rosterWriteOk(row, existing, previous, userId))) continue;
        // Price catalogs and billing records belong to the platform admin only.
        if (field === "commercialConfig" || field === "billingRecords") continue;
        // Posted GRNs are frozen: only reversal, returns and price decisions can change. A stale or
        // edited copy keeps the server version instead of failing the upload (never block other sales).
        if (field === "goodsReceipts" && existing && existing.status !== "draft") {
          if (authorizedStores.has(String(existing.store_id))) rows.set(row.id, mergePostedReceipt(existing, row));
          continue;
        }
        // Online orders (and every order of a shop) are written by the server (online-order), never by a customer's phone.
        if (role === "customer" && field === "orders" && (row.channel === "online" || existing?.channel === "online" || isRetail((oldStores.find((s) => s.id === row.store_id) as { business_type?: never } | undefined)?.business_type))) continue;
        // Customer phones never write money: every customer order is placed and charged by the server.
        if (role === "customer" && field === "orders") continue;
        // Customers may only open a request, or decline a quote / cancel their own pending request. Staff decide the rest.
        if (role === "customer" && (field === "payLaterRequests" || field === "topUpRequests" || field === "customDishRequests")) {
          if (!customerRequestOk(field, existing, row)) continue;
        }
        const allowed = (r: Record<string, unknown>) => role === "customer"
          ? field === "profiles" ? r.id === userId : ["topUpRequests", "notifications", "payLaterRequests", "customDishRequests"].includes(field) && (r.customer_id === userId || r.user_id === userId)
          : field === "stores" ? authorizedStores.has(String(r.id))
          : field === "subscriptionPayments" ? storeIds.has(String(r.store_id)) && (r.submitted_by_id === userId || !!existing)
          : field === "profiles" ? r.id === userId || storeIds.has(String(r.store_id))
          : authorizedStores.has(String(r.store_id));
        if (allowed(row) && (!existing || allowed(existing))) {
          const base = field === "stores" && existing && row.customer_debt_limit == null
            ? { ...row, customer_debt_limit: existing.customer_debt_limit }
            : field === "profiles" && existing
            ? { ...row, role: existing.role, store_id: existing.store_id, memberships: existing.memberships, staff_role: existing.staff_role }
            : { ...row }; // own copy: incoming rows may be the stored objects themselves (change-only uploads, memory cache)
          // Devices hold only hash markers; a missing or hashed secret keeps the stored one, a new value is stored hashed.
          const next = field === "profiles" ? mergeIncomingSecrets(existing, base) : base;
          if (field === "profiles" && existing?.emergency_contact && row.emergency_contact === undefined) next.emergency_contact = existing.emergency_contact;
          if (field === "profiles" && (existing?.records || row.records)) {
            const actor = (previous.profiles as Record<string, unknown>[] | undefined)?.find((p) => p.id === userId);
            next.records = keepRecords((existing?.records ?? []) as StaffRecord[], (row.records ?? []) as StaffRecord[], actor, userId, existing ?? row);
          }
          if (field === "profiles" && existing?.wallet_anchors) next.wallet_anchors = { ...(row.wallet_anchors ?? {}), ...existing.wallet_anchors };
          // A customer's own upload never sets wallet money; only the server and staff do.
          if (field === "profiles" && role === "customer") {
            next.wallets = existing?.wallets; next.wallet_balance = existing?.wallet_balance ?? 0; next.wallet_anchors = existing?.wallet_anchors;
            next.disabled = existing?.disabled;
          }
          if (field === "stores" && existing && row.loyalty_percentage == null) next.loyalty_percentage = existing.loyalty_percentage;
          if (field === "stores" && existing) { next.subscription = existing.subscription; next.owner_user_id = existing.owner_user_id; }
          if (field === "stores" && !existing) {
            const branch = newBranches.find((s) => s.id === row.id);
            if (branch) next.subscription = branch.subscription;
          }
          if (field === "products" && existing) next.opening_stock = existing.opening_stock;
          if (field === "rawMaterials" && existing?.stock_anchor != null) next.stock_anchor = existing.stock_anchor;
          if (field === "subscriptionPayments") {
            next.status = existing?.status ?? "pending";
            if (existing) { next.reviewed_at = existing.reviewed_at; next.note = existing.note; }
          }
          if (field === "profiles" && existing && row.id === userId && newBranches.length) {
            const memberships = Array.isArray(existing.memberships) ? existing.memberships : [];
            next.memberships = [...memberships, ...newBranches.map((s) => ({ store_id: s.id, staff_role: "owner" }))];
            if (newBranches.some((s) => s.id === row.store_id)) { next.store_id = row.store_id; next.staff_role = "owner"; }
          }
          rows.set(row.id, next);
        }
      }
      result[field] = field === "goodsReceipts" ? flagDuplicateInvoices([...rows.values()], authorizedStores) : [...rows.values()];
    } else if (field === "treasuries" && role !== "customer" && value && typeof value === "object") {
      const treasury = { ...(previous.treasuries as Record<string, unknown> ?? {}) };
      for (const [id, balance] of Object.entries(value)) if (authorizedStores.has(id)) treasury[id] = balance;
      result.treasuries = treasury;
    }
    // Device-specific scalars (active shift, receipt counters) are not shared authority.
  }
  assertPreservesRecords(previous, result);
  return result;
}

type Grn = Record<string, unknown> & { id: string; status?: string; returns?: { id: string }[]; price_requests?: { id: string; status?: string }[]; updated_at?: number };

/** Allowed changes to a posted GRN: posted → reversed, appended returns, pending price requests decided. */
export function mergePostedReceipt(existing: Grn, incoming: Grn): Grn {
  const returns = new Map((existing.returns ?? []).map((r) => [r.id, r]));
  for (const r of Array.isArray(incoming.returns) ? incoming.returns : []) if (r && typeof r.id === "string" && !returns.has(r.id)) returns.set(r.id, r);
  const requests = new Map((existing.price_requests ?? []).map((r) => [r.id, r]));
  for (const r of Array.isArray(incoming.price_requests) ? incoming.price_requests : []) {
    const cur = requests.get(r?.id);
    if (!cur) requests.set(r.id, r);
    else if (cur.status === "pending" && (r.status === "approved" || r.status === "rejected")) requests.set(r.id, r);
  }
  const reverse = existing.status === "posted" && incoming.status === "reversed";
  return {
    ...existing,
    returns: [...returns.values()],
    price_requests: [...requests.values()],
    ...(reverse ? { status: "reversed", reversed_at: incoming.reversed_at, reversed_by: incoming.reversed_by, reversal_reason: incoming.reversal_reason } : {}),
    updated_at: Math.max(Number(existing.updated_at ?? 0), Number(incoming.updated_at ?? 0)),
  };
}

/**
 * Two devices offline can post the same supplier invoice. The server never
 * rejects that upload (it would block every other sale in it); the later GRN
 * is flagged duplicate_suspect for a manager to review and reverse.
 */
export function flagDuplicateInvoices(rows: Record<string, unknown>[], stores: Set<string>): Record<string, unknown>[] {
  const norm = (s: unknown) => String(s ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const key = (g: Record<string, unknown>) => `${g.store_id}|${g.vendor_id ? `v:${g.vendor_id}` : `s:${String(g.supplier ?? "").trim().toLowerCase()}`}|${norm(g.invoice_no)}`;
  const live = rows.filter((g) => g.status === "posted" && stores.has(String(g.store_id)) && norm(g.invoice_no))
    .sort((a, b) => Number(a.posted_at ?? 0) - Number(b.posted_at ?? 0) || String(a.id).localeCompare(String(b.id)));
  const first = new Map<string, string>();
  const suspects = new Set<string>();
  for (const g of live) { const k = key(g); if (first.has(k)) suspects.add(String(g.id)); else first.set(k, String(g.id)); }
  return rows.map((g) => {
    if (!stores.has(String(g.store_id))) return g;
    const flag = suspects.has(String(g.id));
    return !!g.duplicate_suspect === flag ? g : { ...g, duplicate_suspect: flag };
  });
}

/**
 * Platform admin uploads: only subscription/billing fields on stores plus the
 * admin log, billing payments, price catalogs, billing records and support tickets. Store business data
 * (sales, wallets, stock, treasuries) is never taken from an admin device.
 */
export function adminSnapshotUpdate(previous: SnapshotData, incoming: SnapshotData): SnapshotData {
  const result = { ...previous };
  const merge = (field: string, pick?: (oldRow: Record<string, unknown>, row: Record<string, unknown>) => Record<string, unknown> | null) => {
    const value = incoming[field];
    if (!Array.isArray(value)) return;
    const old = Array.isArray(previous[field]) ? previous[field] as Record<string, unknown>[] : [];
    const rows = new Map(old.map((row) => [row.id, row]));
    for (const row of value) {
      if (!row || typeof row !== "object" || typeof row.id !== "string") throw new Error("Invalid snapshot record");
      const existing = rows.get(row.id);
      const next = pick ? (existing ? pick(existing, row) : null) : row;
      if (next) rows.set(row.id, next);
    }
    result[field] = [...rows.values()];
  };
  merge("stores", (oldRow, row) => ({ ...oldRow, subscription: row.subscription ?? oldRow.subscription }));
  merge("adminAuditLog");
  merge("subscriptionPayments");
  if (Array.isArray(incoming.commercialConfig)) {
    for (const c of incoming.commercialConfig) validateCommercial(c);
    merge("commercialConfig");
  }
  if (Array.isArray(incoming.billingRecords)) {
    const old = Array.isArray(previous.billingRecords) ? previous.billingRecords as BillingRecord[] : [];
    const rows = new Map(old.map((r) => [r.id, r]));
    for (const r of incoming.billingRecords as BillingRecord[]) {
      const saved = rows.get(r.id);
      if (saved) { rows.set(r.id, mergeBillingRecord(saved, r)); continue; }
      validateBillingRecord(r);
      if ([...rows.values()].some((b) => b.status === "paid" && b.reference.toLowerCase() === r.reference.toLowerCase())) throw new Error("Payment reference already recorded.");
      rows.set(r.id, r);
    }
    result.billingRecords = [...rows.values()];
  }
  merge("tickets");
  assertPreservesRecords(previous, result);
  return result;
}

/** What a customer's phone may change on a request: open it as pending, decline an open quote, or cancel while pending. */
export function customerRequestOk(field: string, existing: Record<string, unknown> | undefined, row: Record<string, unknown>) {
  if (!existing) return row.status === "pending" && !row.resolved_by && !row.paid_amount && !row.staff_price && !row.reviewed_by;
  const money = ["amount", "staff_price", "paid_amount", "suggested_price", "store_id", "customer_id", "reference"];
  if (money.some((k) => JSON.stringify(row[k]) !== JSON.stringify(existing[k]))) return false;
  // Lipa top-up: the customer may ask staff to check a payment (pending, or auto-rejected by their own phone).
  if (field === "topUpRequests" && row.status === "pending" && row.assist_requested_at && !existing.resolved_by && (existing.status === "pending" || existing.status === "rejected")) return true;
  if (row.status === existing.status) return JSON.stringify({ ...row, updated_at: 0 }) === JSON.stringify({ ...existing, updated_at: 0 });
  if (field === "customDishRequests") return (existing.status === "accepted" || existing.status === "pending") && row.status === "cancelled";
  return existing.status === "pending" && (row.status === "cancelled" || (field === "topUpRequests" && row.status === "rejected" && !row.assist_requested_at));
}
