/**
 * The signed-in staff member, only when their role at this store holds the permission.
 * One check for every staff server call that works on a single store.
 */
import type { Permission } from "./staff-rules";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function requireStaffAt(storeId: string, perm: Permission) {
  const { readSessionCookie } = await import("./auth/session.server");
  const s = readSessionCookie();
  if (!s || s.role !== "staff") throw new Error("Please sign in again.");
  const { getSql } = await import("./db.server");
  const sql = getSql();
  const { loadEntry } = await import("./sync.functions");
  const entry = await loadEntry(sql, "global");
  const snap = (entry?.snapshot ?? {}) as Record<string, Row[] | undefined>;
  const me = snap.profiles?.find((p) => p.id === s.uid && !p.disabled);
  const role = me?.memberships?.find((m: Row) => m.store_id === storeId)?.staff_role ?? (me?.store_id === storeId ? me?.staff_role : undefined);
  const { PERMISSIONS } = await import("./staff-rules");
  if (!role || !PERMISSIONS[role as keyof typeof PERMISSIONS]?.includes(perm)) throw new Error("You are not allowed to do this at this store.");
  return { sql, uid: s.uid, name: (me?.full_name as string | undefined) ?? "", snap };
}
