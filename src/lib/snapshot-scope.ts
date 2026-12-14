/**
 * What each signed-in person may download from the shared snapshot.
 *
 * The database keeps one shared snapshot; a device only ever receives its own
 * business. Staff get every store in their owner's group (group wallets need
 * sibling-branch transactions to show correct balances), customers get their
 * own records plus the menus of their canteens, signed-out devices get only the
 * store directory and price catalog. Every profile's password/PIN is replaced
 * by a hash marker (see secret-hash). Uploads remain authorized separately by
 * scopedSnapshotUpdate, so a smaller download can never delete server records.
 */
import { redactProfileSecrets } from "./secret-hash";

export type SnapshotData = Record<string, unknown>;
type Row = Record<string, unknown>;
export type Viewer =
  | { role: "super_admin"; uid: string }
  | { role: "staff" | "customer"; uid: string; storeIds: Set<string> }
  | null;

const rowsOf = (s: SnapshotData, field: string): Row[] => (Array.isArray(s[field]) ? (s[field] as Row[]) : []);
const orgOf = (store: Row) => String(store.owner_user_id ?? store.id);

/** Business records customers never download, even for their own canteen. */
const STAFF_ONLY = new Set([
  "expenses", "purchases", "shifts", "safeMovements", "fundTransfers", "staffDebtPayments", "vendors", "vendorPayments",
  "commissionPayouts", "smsLogs", "pendingSales", "hotelStays", "members", "subscriptionPayments", "billingRecords",
  "adminAuditLog", "tickets", "menuAudits", "tableAssignments", "openBills", "rawMaterials", "rawStockMovements",
  "cookedPotRecipes", "batches", "wastage",
]);
/** Fields with a per-customer owner column; customers only see their own rows. */
const CUSTOMER_KEYS = ["customer_id", "user_id"];
/** Platform records that are never tied to a store. */
const PUBLIC_FIELDS = new Set(["commercialConfig"]);

/** Stores (by id) this viewer's data covers: their stores plus sibling branches of the same owner group. */
export function viewerStoreIds(snapshot: SnapshotData, viewer: Viewer): Set<string> {
  if (!viewer || viewer.role === "super_admin") return new Set();
  const stores = rowsOf(snapshot, "stores");
  const orgs = new Set<string>();
  for (const s of stores) if (viewer.storeIds.has(String(s.id))) orgs.add(orgOf(s));
  if (viewer.role === "customer") {
    const me = rowsOf(snapshot, "profiles").find((p) => p.id === viewer.uid);
    for (const k of Object.keys((me?.wallets as Row | undefined) ?? {})) orgs.add(k);
    for (const k of Object.keys((me?.wallet_anchors as Row | undefined) ?? {})) orgs.add(k);
  }
  const ids = new Set(viewer.storeIds);
  for (const s of stores) if (orgs.has(orgOf(s))) ids.add(String(s.id));
  return ids;
}

function profileVisible(p: Row, viewer: Exclude<Viewer, null | { role: "super_admin" }>, storeIds: Set<string>, orgIds: Set<string>): boolean {
  if (p.id === viewer.uid) return true;
  if (viewer.role === "customer") return false;
  if (p.role === "staff") {
    if (storeIds.has(String(p.store_id))) return true;
    return ((p.memberships as Row[] | undefined) ?? []).some((m) => storeIds.has(String(m.store_id)));
  }
  if (storeIds.has(String(p.store_id))) return true;
  const keys = [...Object.keys((p.wallets as Row | undefined) ?? {}), ...Object.keys((p.wallet_anchors as Row | undefined) ?? {})];
  return keys.some((k) => orgIds.has(k) || storeIds.has(k));
}

/** The copy of the shared snapshot this viewer may receive. Never mutates the input. */
export function clientView(snapshot: SnapshotData, viewer: Viewer): SnapshotData {
  if (viewer?.role === "super_admin") {
    return { ...snapshot, profiles: rowsOf(snapshot, "profiles").map(redactProfileSecrets) };
  }
  if (!viewer) {
    const out: SnapshotData = { stores: rowsOf(snapshot, "stores") };
    for (const f of PUBLIC_FIELDS) if (f in snapshot) out[f] = snapshot[f];
    return out;
  }
  const storeIds = viewerStoreIds(snapshot, viewer);
  const orgIds = new Set(rowsOf(snapshot, "stores").filter((s) => storeIds.has(String(s.id))).map(orgOf));
  const out: SnapshotData = {};
  for (const [field, value] of Object.entries(snapshot)) {
    if (field === "treasuries") {
      if (viewer.role === "customer" || !value || typeof value !== "object") continue;
      out.treasuries = Object.fromEntries(Object.entries(value as Row).filter(([id]) => storeIds.has(id)));
      continue;
    }
    if (!Array.isArray(value)) { out[field] = value; continue; }
    if (PUBLIC_FIELDS.has(field)) { out[field] = value; continue; }
    if (field === "profiles") {
      out.profiles = (value as Row[]).filter((p) => profileVisible(p, viewer, storeIds, orgIds)).map(redactProfileSecrets);
      continue;
    }
    if (field === "stores") { out.stores = (value as Row[]).filter((s) => storeIds.has(String(s.id))); continue; }
    if (field === "adminAuditLog") continue;
    if (viewer.role === "customer" && STAFF_ONLY.has(field)) continue;
    if (field === "billingRecords") { out.billingRecords = (value as Row[]).filter((r) => orgIds.has(String(r.org_id))); continue; }
    out[field] = (value as Row[]).filter((r) => {
      if (!r || typeof r !== "object") return false;
      if ("store_id" in r && !storeIds.has(String(r.store_id))) return false;
      if (viewer.role === "customer") {
        for (const k of CUSTOMER_KEYS) if (k in r && r[k] && r[k] !== viewer.uid) return false;
      }
      return "store_id" in r || viewer.role !== "customer";
    });
  }
  return out;
}

/**
 * Change-only uploads: a device sends just the rows it added or edited. The
 * server lays them over its locked copy so every existing safety rule
 * (scopedSnapshotUpdate, pot validation, record preservation) still sees a
 * complete snapshot, exactly as with a full upload.
 */
export function overlayDelta(previous: SnapshotData, delta: SnapshotData): SnapshotData {
  const out: SnapshotData = { ...previous };
  for (const [field, value] of Object.entries(delta)) {
    if (Array.isArray(value)) {
      const rows = new Map<unknown, Row>();
      for (const r of rowsOf(previous, field)) rows.set(r?.id, r);
      for (const r of value as Row[]) {
        if (!r || typeof r !== "object" || typeof r.id !== "string") throw new Error("Invalid snapshot record");
        rows.set(r.id, r);
      }
      out[field] = [...rows.values()];
    } else if (field === "treasuries" && value && typeof value === "object") {
      out.treasuries = { ...((previous.treasuries as Row | undefined) ?? {}), ...(value as Row) };
    }
  }
  return out;
}

/**
 * Rows of `current` that are not the same object as in `base` (state updates
 * replace edited rows, so identity marks a change). Fields whose array is the
 * same object are skipped without scanning.
 */
export function changedRows(current: SnapshotData, base: SnapshotData | null): { delta: SnapshotData; count: number } {
  const delta: SnapshotData = {};
  let count = 0;
  for (const [field, value] of Object.entries(current)) {
    const old = base?.[field];
    if (old === value) continue;
    if (Array.isArray(value)) {
      const known = new Set(Array.isArray(old) ? old : []);
      const changed = (value as unknown[]).filter((r) => !known.has(r));
      if (changed.length) { delta[field] = changed; count += changed.length; }
    } else if (field === "treasuries" && value && typeof value === "object") {
      delta.treasuries = value; count += 1;
    }
  }
  return { delta, count };
}
