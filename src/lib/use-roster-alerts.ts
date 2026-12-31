import { useEffect, useMemo, useState } from "react";
import { useStore, type ClockRow, type ExcuseRow } from "@/lib/store";
import { trueNow } from "@/lib/server-clock";
import { rosterAlerts, type RosterAlert } from "@/lib/roster-alerts";
import type { CellRow } from "@/lib/roster";

const NONE: { all: RosterAlert[]; mine: RosterAlert[]; now: number } = { all: [], mine: [], now: 0 };

/**
 * What needs attention in the roster right now. Managers get everyone; everybody gets their own.
 * Recomputed every minute from the shared records, so it costs nothing while no roster has been planned.
 */
export function useRosterAlerts() {
  const { store, profiles, roster, rosterPolicy, shifts, currentUser, hasStaffRole } = useStore();
  const planned = roster.some((r) => r.kind === "cell");
  const [now, setNow] = useState(() => trueNow());
  useEffect(() => {
    if (!planned) return;
    setNow(trueNow());
    const i = window.setInterval(() => setNow(trueNow()), 60_000);
    return () => window.clearInterval(i);
  }, [planned]);
  const manager = hasStaffRole("supervisor");
  return useMemo(() => {
    if (!planned || !store || !currentUser || currentUser.role !== "staff") return NONE;
    const data = {
      cells: roster.filter((r): r is CellRow => r.kind === "cell"),
      excuses: roster.filter((r): r is ExcuseRow => r.kind === "excuse"),
      clocks: roster.filter((r): r is ClockRow => r.kind === "clock"),
      shifts,
    };
    const staffIds = manager ? profiles.filter((p) => p.role === "staff" && !p.disabled).map((p) => p.id) : [currentUser.id];
    const all = rosterAlerts(staffIds, store.id, now, data, rosterPolicy.tz);
    return { all, mine: all.filter((a) => a.staff_id === currentUser.id), now };
  }, [planned, store, currentUser, manager, profiles, roster, shifts, rosterPolicy.tz, now]);
}
