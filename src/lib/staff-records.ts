export type StaffRecord = {
  id: string; store_id: string; kind: "incident" | "praise"; type: string; text: string; happened: string;
  by_id: string; by: string; at: number; reply?: string; outcome?: string; closed_at?: number; withdrawn?: boolean;
};
export const RECORD_TYPES = {
  incident: ["Cash handling", "Late or absent", "Customer complaint", "Stock or goods", "Rule not followed", "Other"],
  praise: ["Great customer service", "Extra effort", "Caught a problem", "Teamwork", "Other"],
} as const;

/** Why this person may not write on that record, or "" when they may. */
export function recordBlock(actor: { id: string; isSupervisor: boolean; isOwner: boolean }, target: { id: string; role: string }) {
  if (!actor.isSupervisor) return "Only a supervisor or the owner can record this";
  if (actor.id === target.id) return "You cannot write about yourself";
  if (!actor.isOwner && (target.role === "owner" || target.role === "supervisor")) return "Only the owner can record this for a supervisor or owner";
  return "";
}

type Person = { id?: unknown; role?: unknown; store_id?: unknown; staff_role?: unknown; memberships?: unknown };
const roleIn = (p: Person | undefined, storeId: string): string =>
  (p?.memberships as { store_id: string; staff_role: string }[] | undefined)?.find((m) => m.store_id === storeId)?.staff_role
  ?? (p?.store_id === storeId ? String(p.staff_role ?? "") : "");

/** You see your own records; the owner sees the team's; a supervisor sees those of staff below them. */
export function visibleRecords(records: StaffRecord[], viewer: Person | undefined, viewerId: string, target: Person): StaffRecord[] {
  if (target.id === viewerId) return records;
  return records.filter((r) => {
    const mine = roleIn(viewer, r.store_id);
    return mine === "owner" || (mine === "supervisor" && !["owner", "supervisor"].includes(roleIn(target, r.store_id)));
  });
}

/** Server rule for uploads: nothing is deleted, and only those allowed to write can add or change. */
export function keepRecords(stored: StaffRecord[], incoming: StaffRecord[], actor: Person | undefined, actorId: string, target: Person): StaffRecord[] {
  const out = new Map(stored.map((r) => [r.id, r]));
  for (const r of incoming) {
    const old = out.get(r.id);
    const owner = roleIn(actor, r.store_id) === "owner";
    const block = recordBlock({ id: actorId, isOwner: owner, isSupervisor: owner || roleIn(actor, r.store_id) === "supervisor" }, { id: String(target.id), role: roleIn(target, r.store_id) });
    if (block || old?.closed_at || old?.withdrawn) continue;
    if (!old) out.set(r.id, owner ? r : { ...r, outcome: undefined, closed_at: undefined, withdrawn: undefined });
    else out.set(r.id, { ...old, reply: r.reply ?? old.reply, ...(owner ? { outcome: r.outcome, closed_at: r.closed_at, withdrawn: r.withdrawn } : {}) });
  }
  return [...out.values()].sort((a, b) => b.at - a.at);
}
