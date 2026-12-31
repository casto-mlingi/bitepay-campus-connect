/**
 * What needs a manager's attention right now, worked out from the roster and what people really did.
 * Nothing here is stored: it is recomputed from the shared records, so every device shows the same list.
 */
import { occurrences, type CellRow, type ClockRow, type ExcuseRow, type Occurrence } from "./roster";

type OccData = { cells: CellRow[]; excuses: ExcuseRow[]; clocks: ClockRow[]; shifts: { store_id: string; cashier_id: string; opened_at: number; closed_at?: number }[] };

/** In order of how urgent each is. */
export type AlertKind = "not_here" | "should_have_ended" | "absent" | "late";
export type RosterAlert = { key: string; kind: AlertKind; staff_id: string; date: string; name: string; minutes: number; start: number; end: number };

const MIN = 60_000, HOUR = 3_600_000;
const RANK: Record<AlertKind, number> = { not_here: 0, should_have_ended: 1, absent: 2, late: 3 };
/** How long a finished problem stays on the list before the manager is no longer reminded. */
const ABSENT_FOR_MS = 36 * HOUR;
const LATE_FOR_MS = 24 * HOUR;
const OVERRUN_FOR_MS = 24 * HOUR;

export function rosterAlerts(staffIds: string[], storeId: string, now: number, data: OccData, tz: string): RosterAlert[] {
  const out: RosterAlert[] = [];
  const push = (kind: AlertKind, o: Occurrence, minutes: number) => out.push({ key: `${kind}|${o.staff_id}|${o.date}`, kind, staff_id: o.staff_id, date: o.date, name: o.name, minutes, start: o.start, end: o.end });
  for (const id of staffIds) {
    for (const o of occurrences(id, storeId, now - 3 * 24 * HOUR, now + HOUR, now, data, tz)) {
      if (o.status === "excused") continue;
      if (o.status === "not_here") push("not_here", o, o.lateMin);
      else if (o.status === "absent" && now - o.start <= ABSENT_FOR_MS) push("absent", o, Math.floor((o.end - o.start) / MIN));
      else if (o.status === "late" && o.arrived !== undefined && now - o.arrived <= LATE_FOR_MS) push("late", o, o.lateMin);
      // Still here after the planned end: arrived, never clocked out and never closed the shift.
      if (o.arrived !== undefined && o.left === undefined && now > o.end + o.grace * MIN && now - o.end <= OVERRUN_FOR_MS) push("should_have_ended", o, Math.floor((now - o.end) / MIN));
    }
  }
  return out.sort((a, b) => RANK[a.kind] - RANK[b.kind] || b.start - a.start);
}

/** The alerts that mean something right now (not the finished late/absent history). Used for the Team menu badge. */
export const urgentAlerts = (alerts: RosterAlert[]) => alerts.filter((a) => a.kind === "not_here" || a.kind === "should_have_ended" || a.kind === "absent");
