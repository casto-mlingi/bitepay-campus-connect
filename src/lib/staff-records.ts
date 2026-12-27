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
