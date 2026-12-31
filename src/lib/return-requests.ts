import type { ReturnLine } from "./returns";
import { canApproveRefund } from "./business-rules";

/**
 * A customer return that a cashier cannot finish alone. The cashier either types a supervisor's or the owner's PIN
 * at once, or sends the return for approval; nothing moves (no money, no stock, no credit note) until one of them
 * approves it with their PIN. Rows are never deleted: a decision replaces the row with a newer copy.
 */
export type ReturnRequestStatus = "pending" | "approved" | "rejected" | "cancelled";
export type ReturnRequest = {
  id: string; store_id: string;
  order_id: string; receipt_no: string;
  lines: ReturnLine[];
  /** What the list shows: one text per returned item, and the money that goes back. */
  summary: string[]; amount: number; tender: "cash" | "mobile";
  /** The cashier's shift. The money comes out of this shift's drawer, so only an open shift can still be approved. */
  shift_id?: string;
  status: ReturnRequestStatus;
  by_id: string; by_name: string;
  created_at: number; updated_at: number;
  decided_by_id?: string; decided_by_name?: string; decided_at?: number; note?: string;
  /** The credit note written when it was approved. */
  credit_id?: string; credit_no?: string;
};

/**
 * The credit note's id is fixed by the request, so two supervisors approving the same request on two devices
 * (one of them offline) write the same note and the merge keeps one, never two refunds.
 */
export const creditIdFor = (request: Pick<ReturnRequest, "id">) => `rtn-${request.id}`;

/** The answer when a typed PIN belongs to no supervisor or owner of the store (the screen counts these). */
export const WRONG_PIN = "Wrong supervisor PIN";

/** A cashier needs a supervisor or the owner; they never need anyone else. */
export const returnNeedsApproval = (staffRole?: string) => !canApproveRefund(staffRole);

type Person = {
  id: string; full_name: string; role?: string; disabled?: boolean; staff_pin?: string; staff_role?: string; store_id?: string;
  memberships?: { store_id: string; staff_role?: string }[];
};
/** A person's role in one store (a person can work in more than one). */
export const roleInStore = (p: Person, storeId: string) => p.memberships?.find((m) => m.store_id === storeId)?.staff_role ?? (p.store_id === storeId ? p.staff_role : undefined);

/** The supervisors and owners of a store who have a PIN, so any of them can approve. */
export const approversOf = (profiles: Person[], storeId: string) =>
  profiles.filter((p) => p.role === "staff" && !p.disabled && !!p.staff_pin && canApproveRefund(roleInStore(p, storeId)));

/**
 * Who typed this PIN? Only a supervisor or the owner of this store counts, never the cashier.
 * `matches` is the app's own PIN check (the PINs are stored hashed). If two approvers share a PIN the first one is named.
 */
export function approverByPin(profiles: Person[], storeId: string, pin: string, matches: (p: Person, pin: string) => boolean): Person | null {
  const typed = pin.trim();
  if (!/^\d{4,6}$/.test(typed)) return null;
  return approversOf(profiles, storeId).find((p) => matches(p, typed)) ?? null;
}

/** "waiting" while the cashier's shift is open; "expired" once it is closed (the drawer it would come out of is gone). */
export function requestState(r: ReturnRequest, openShiftIds: ReadonlySet<string>): ReturnRequestStatus | "expired" {
  if (r.status !== "pending") return r.status;
  return r.shift_id && openShiftIds.has(r.shift_id) ? "pending" : "expired";
}

/** Requests of one store, newest first. */
export const requestsOf = (all: ReturnRequest[], storeId: string) => all.filter((r) => r.store_id === storeId).sort((a, b) => b.created_at - a.created_at);

/** The pending request on a sale, if any, so the same items are not sent twice. */
export const pendingOnOrder = (all: ReturnRequest[], orderId: string) => all.find((r) => r.order_id === orderId && r.status === "pending");

/** A decided copy of a request. The old row is never changed. */
export function decided(r: ReturnRequest, status: Exclude<ReturnRequestStatus, "pending">, by: { id: string; name: string }, now: number, extra: Partial<Pick<ReturnRequest, "note" | "credit_id" | "credit_no">> = {}): ReturnRequest {
  return { ...r, ...extra, status, decided_by_id: by.id, decided_by_name: by.name, decided_at: now, updated_at: now };
}
