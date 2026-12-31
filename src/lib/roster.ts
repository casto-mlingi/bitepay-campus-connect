/**
 * Roster and punctuality.
 *
 * A manager plans who works which shift on which day (one "cell" per person per
 * day). The app compares that plan with when the person really arrived (the
 * shift they opened, or the "Clock in" button) and records the minutes late.
 *
 * Every cell carries its own copy of the shift's name, times, grace minutes and
 * time zone, so changing a shift type later never rewrites history. Nothing is
 * ever deleted: a cell is cleared, an excuse is withdrawn.
 */

export const DEFAULT_GRACE_MIN = 10;
export const DEFAULT_TZ = "Africa/Dar_es_Salaam";
export const TIME_ZONES = ["Africa/Dar_es_Salaam", "Africa/Nairobi", "Africa/Kigali", "Africa/Kampala", "Africa/Lusaka", "Africa/Johannesburg", "Africa/Lagos", "Europe/London", "UTC"] as const;
export const EXCUSE_REASONS = ["Sick", "Permission given", "Transport or road problem", "Power or system problem", "Family emergency", "Sent elsewhere by the manager", "Other"] as const;
/** Events this long before the start still count as arriving for that shift. */
const EARLY_WINDOW_MS = 6 * 3_600_000;
const MIN = 60_000;

type Base = { id: string; store_id: string; updated_at: number };
export type ShiftTypeRow = Base & { kind: "type"; name: string; start: string; end: string; archived?: boolean };
export type PolicyRow = Base & { kind: "policy"; grace_min: number; tz: string; by_id?: string };
/** One person, one day. status "shift" = works it, "off" = day off, "clear" = nothing planned. */
export type CellRow = Base & {
  kind: "cell"; staff_id: string; date: string; status: "shift" | "off" | "clear";
  type_id?: string; name?: string; start?: string; end?: string; grace?: number; tz?: string; by_id: string; by?: string;
};
export type ExcuseRow = Base & { kind: "excuse"; staff_id: string; date: string; reason: string; by_id: string; by: string; at: number; withdrawn?: boolean };
export type ClockRow = Base & { kind: "clock"; staff_id: string; dir: "in" | "out"; at: number };
export type RosterRow = ShiftTypeRow | PolicyRow | CellRow | ExcuseRow | ClockRow;

export const cellId = (staffId: string, date: string) => `rc-${staffId}-${date}`;
export const excuseId = (staffId: string, date: string) => `rx-${staffId}-${date}`;
export const policyId = (storeId: string) => `rp-${storeId}`;

// ---- Dates and time zones -------------------------------------------------

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
export const validDate = (s: unknown): s is string => typeof s === "string" && DATE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
export const validClock = (s: unknown): s is string => typeof s === "string" && CLOCK.test(s);
export function validZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}

/** Milliseconds the zone is ahead of UTC at that moment. */
export function zoneOffsetMs(epoch: number, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(epoch));
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second")) - Math.floor(epoch / 1000) * 1000;
}

/** The moment a wall-clock time ("2026-12-31", "19:30") happens in the zone. */
export function zonedEpoch(date: string, clock: string, tz: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const [h, mi] = clock.split(":").map(Number);
  const wall = Date.UTC(y, m - 1, d, h, mi);
  const first = wall - zoneOffsetMs(wall, tz);
  return wall - zoneOffsetMs(first, tz);
}

/** The calendar day (YYYY-MM-DD) a moment falls on in the zone. */
export function dateIn(epoch: number, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(epoch));
}

export function addDays(date: string, days: number): string {
  const t = Date.parse(`${date}T00:00:00Z`) + days * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** Monday of the week the date is in. */
export function weekStart(date: string): string {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(date, -((dow + 6) % 7));
}
export const weekDays = (start: string) => Array.from({ length: 7 }, (_, i) => addDays(start, i));

// ---- Planned shifts -------------------------------------------------------

export type Planned = { staff_id: string; date: string; name: string; start: number; end: number; grace: number; tz: string };

/** Start and end of a planned shift. An end at or before the start means the next morning. */
export function plannedFrom(cell: CellRow, fallbackTz = DEFAULT_TZ): Planned | null {
  if (cell.status !== "shift" || !validDate(cell.date) || !validClock(cell.start) || !validClock(cell.end)) return null;
  const tz = validZone(cell.tz) ? cell.tz : fallbackTz;
  const start = zonedEpoch(cell.date, cell.start, tz);
  const endDate = cell.end <= cell.start ? addDays(cell.date, 1) : cell.date;
  return { staff_id: cell.staff_id, date: cell.date, name: cell.name ?? "Shift", start, end: zonedEpoch(endDate, cell.end, tz), grace: Math.max(0, Math.round(cell.grace ?? DEFAULT_GRACE_MIN)), tz };
}

/** What to store in a cell when a manager picks a shift type for a person and day. */
export function cellFor(
  who: { staffId: string; storeId: string; byId: string; by?: string }, date: string,
  pick: { type: ShiftTypeRow } | "off" | "clear", policy: { grace_min: number; tz: string }, now: number,
): CellRow {
  const base = { id: cellId(who.staffId, date), store_id: who.storeId, kind: "cell" as const, staff_id: who.staffId, date, by_id: who.byId, by: who.by, updated_at: now };
  if (pick === "off") return { ...base, status: "off" };
  if (pick === "clear") return { ...base, status: "clear" };
  return { ...base, status: "shift", type_id: pick.type.id, name: pick.type.name, start: pick.type.start, end: pick.type.end, grace: policy.grace_min, tz: policy.tz };
}

/** Copies a week of cells forward. Days without a plan are left as they are, and past or already planned days are never touched. */
export function copyWeek(cells: CellRow[], staffIds: string[], fromWeek: string, weeks: number, who: { storeId: string; byId: string; by?: string }, today: string, now: number): CellRow[] {
  const mine = new Map(cells.filter((c) => staffIds.includes(c.staff_id)).map((c) => [c.id, c]));
  const out: CellRow[] = [];
  for (let w = 1; w <= weeks; w++) {
    for (let i = 0; i < 7; i++) {
      const from = addDays(fromWeek, i), to = addDays(fromWeek, w * 7 + i);
      if (to < today) continue;
      for (const id of staffIds) {
        const src = mine.get(cellId(id, from));
        if (!src || src.status === "clear") continue;
        const target = mine.get(cellId(id, to));
        if (target && target.status !== "clear") continue;
        out.push({ ...src, id: cellId(id, to), date: to, store_id: who.storeId, by_id: who.byId, by: who.by, updated_at: now });
      }
    }
  }
  return out;
}

// ---- What really happened --------------------------------------------------

export type Presence = { staff_id: string; store_id: string; opened?: number; closed?: number; clock?: "in" | "out"; at: number };
type ShiftLike = { store_id: string; cashier_id: string; opened_at: number; closed_at?: number };

/** Arrival and departure moments of one person: shifts opened/closed and Clock in/out presses. */
export function presenceOf(staffId: string, storeId: string, shifts: ShiftLike[], clocks: ClockRow[]) {
  const arrivals: number[] = [];
  const departures: { at: number; openedAt?: number }[] = [];
  for (const c of clocks) {
    if (c.staff_id !== staffId || c.store_id !== storeId) continue;
    if (c.dir === "in") arrivals.push(c.at); else departures.push({ at: c.at });
  }
  const mine = shifts.filter((s) => s.cashier_id === staffId && s.store_id === storeId);
  for (const s of mine) { arrivals.push(s.opened_at); if (s.closed_at) departures.push({ at: s.closed_at, openedAt: s.opened_at }); }
  return { arrivals: arrivals.sort((a, b) => a - b), departures: departures.sort((a, b) => a.at - b.at), open: mine.filter((s) => !s.closed_at).map((s) => s.opened_at) };
}

export type OccStatus = "upcoming" | "waiting" | "not_here" | "on_time" | "late" | "absent" | "excused";
export type Occurrence = Planned & {
  status: OccStatus;
  arrived?: number; left?: number;
  /** Whole minutes after the start the person arrived (or has been missing so far). Always recorded, even inside the grace time. */
  lateMin: number;
  /** Whole minutes before the end the person left, when that is known and more than the grace time. */
  earlyMin: number;
  /** The lateness is more than the grace minutes, so it counts in the score. */
  counts: boolean;
  excuse?: ExcuseRow;
};

/** Every planned shift of one person that starts in [from, to), judged at `now`. */
export function occurrences(
  staffId: string, storeId: string, from: number, to: number, now: number,
  data: { cells: CellRow[]; excuses: ExcuseRow[]; clocks: ClockRow[]; shifts: ShiftLike[] }, fallbackTz = DEFAULT_TZ,
): Occurrence[] {
  const planned = data.cells
    .filter((c) => c.staff_id === staffId && c.store_id === storeId)
    .map((c) => plannedFrom(c, fallbackTz)).filter((p): p is Planned => !!p)
    .filter((p) => p.start >= from && p.start < to).sort((a, b) => a.start - b.start);
  if (!planned.length) return [];
  const { arrivals, departures, open } = presenceOf(staffId, storeId, data.shifts, data.clocks);
  const used = new Set<number>();
  const excuses = new Map(data.excuses.filter((e) => e.staff_id === staffId && e.store_id === storeId && !e.withdrawn).map((e) => [e.date, e]));
  return planned.map((p) => {
    const arrived = arrivals.find((t) => !used.has(t) && t >= p.start - EARLY_WINDOW_MS && t < p.end);
    if (arrived !== undefined) used.add(arrived);
    // Leaving is known from a clock-out, or from closing every shift opened for this day.
    const stillOpen = open.some((t) => t >= p.start - EARLY_WINDOW_MS && t < p.end);
    const out = arrived === undefined ? [] : departures.filter((d) => d.at > arrived && d.at <= p.end + EARLY_WINDOW_MS && (d.openedAt === undefined || (d.openedAt >= p.start - EARLY_WINDOW_MS && d.openedAt < p.end)));
    const left = out.length && !stillOpen ? out[out.length - 1].at : undefined;
    const lateMin = arrived !== undefined ? Math.max(0, Math.floor((arrived - p.start) / MIN)) : now > p.start ? Math.max(0, Math.floor((Math.min(now, p.end) - p.start) / MIN)) : 0;
    const earlyMin = left !== undefined && left < p.end - p.grace * MIN ? Math.floor((p.end - left) / MIN) : 0;
    const excuse = excuses.get(p.date);
    let status: OccStatus;
    if (excuse) status = "excused";
    else if (arrived !== undefined) status = lateMin > p.grace ? "late" : "on_time";
    else if (now < p.start) status = "upcoming";
    else if (now <= p.start + p.grace * MIN) status = "waiting";
    else if (now < p.end) status = "not_here";
    else status = "absent";
    return { ...p, status, arrived, left, lateMin, earlyMin, counts: arrived !== undefined ? lateMin > p.grace : now > p.start + p.grace * MIN, excuse };
  });
}

// ---- Score ---------------------------------------------------------------

export type Punctuality = {
  planned: number; onTime: number; late: number; lateMinutes: number; absent: number; early: number; excused: number;
  score: number | null; band: "good" | "fair" | "low" | "none";
};
export const MIN_SHIFTS_FOR_SCORE = 3;

/** Points for one finished shift: 100 on time; late loses a point per minute (up to 50); absent is 0; leaving early loses a point per minute (up to 30). */
export function shiftPoints(o: Pick<Occurrence, "status" | "lateMin" | "earlyMin">): number {
  if (o.status === "absent") return 0;
  const late = o.status === "late" ? Math.min(50, o.lateMin) : 0;
  return Math.max(0, 100 - late - Math.min(30, o.earlyMin));
}

/** Excused shifts are left out; shifts still to come or still running are not counted yet. */
export function punctuality(occs: Occurrence[]): Punctuality {
  const done = occs.filter((o) => o.status === "on_time" || o.status === "late" || o.status === "absent");
  const late = done.filter((o) => o.status === "late");
  const score = done.length >= MIN_SHIFTS_FOR_SCORE ? Math.round(done.reduce((n, o) => n + shiftPoints(o), 0) / done.length) : null;
  return {
    planned: done.length, onTime: done.filter((o) => o.status === "on_time").length, late: late.length, lateMinutes: late.reduce((n, o) => n + o.lateMin, 0),
    absent: done.filter((o) => o.status === "absent").length, early: done.filter((o) => o.earlyMin > 0).length, excused: occs.filter((o) => o.status === "excused").length,
    score, band: score === null ? "none" : score >= 90 ? "good" : score >= 75 ? "fair" : "low",
  };
}

// ---- Who may write what ---------------------------------------------------

type Person = { id?: unknown; role?: unknown; store_id?: unknown; staff_role?: unknown; memberships?: unknown };
export const staffRoleIn = (p: Person | undefined, storeId: string): string =>
  (p?.memberships as { store_id: string; staff_role: string }[] | undefined)?.find((m) => m.store_id === storeId)?.staff_role
  ?? (p?.store_id === storeId ? String(p.staff_role ?? "") : "");

/** Why this person may not plan or excuse the other one, or "" when they may. Only the owner schedules a supervisor or himself; nobody excuses himself. */
export function rosterBlock(actor: { id: string; role: string }, target: { id: string; role: string }, kind: "cell" | "excuse"): string {
  const owner = actor.role === "owner", supervisor = actor.role === "supervisor";
  if (!owner && !supervisor) return "Only a supervisor or the owner can plan the roster";
  if (kind === "excuse" && actor.id === target.id) return "You cannot excuse yourself";
  if (!owner && (actor.id === target.id || target.role === "owner" || target.role === "supervisor")) return "Only the owner can plan this for a supervisor or owner";
  return "";
}

/**
 * Server rule for an uploaded roster row: true to keep it, false to ignore it.
 * Clock presses are yours alone and never change. Planning and excuses belong to supervisors and the owner;
 * only the owner changes settings, shift types or a day that has already begun.
 */
export function rosterWriteOk(row: Record<string, unknown>, existing: Record<string, unknown> | undefined, previous: Record<string, unknown>, userId: string, now = Date.now()): boolean {
  const profiles = (Array.isArray(previous.profiles) ? previous.profiles : []) as Person[];
  const storeId = String(row.store_id ?? "");
  const actor = profiles.find((p) => p.id === userId);
  const actorRole = staffRoleIn(actor, storeId);
  if (existing && existing.store_id !== row.store_id) return false;
  const kind = row.kind;
  if (kind === "clock") return !existing && row.staff_id === userId && (row.dir === "in" || row.dir === "out") && typeof row.at === "number" && Number.isFinite(row.at);
  if (kind === "policy") return actorRole === "owner" && Number.isFinite(row.grace_min) && Number(row.grace_min) >= 0 && Number(row.grace_min) <= 120 && validZone(row.tz);
  if (kind === "type") return actorRole === "owner" && validClock(row.start) && validClock(row.end) && typeof row.name === "string" && row.name.trim().length > 0;
  if (kind !== "cell" && kind !== "excuse") return false;
  const target = profiles.find((p) => p.id === row.staff_id);
  if (!target || existing && existing.staff_id !== row.staff_id) return false;
  if (rosterBlock({ id: userId, role: actorRole }, { id: String(row.staff_id), role: staffRoleIn(target, storeId) }, kind)) return false;
  if (!validDate(row.date)) return false;
  if (kind === "excuse") return typeof row.reason === "string" && row.reason.trim().length > 0;
  // A cell for a day that has begun is the owner's to change: a supervisor excuses instead of rewriting the plan.
  const tz = validZone(row.tz) ? row.tz : DEFAULT_TZ;
  const today = dateIn(now, tz);
  if (actorRole !== "owner" && (String(row.date) < today || (existing && String(existing.date) < today))) return false;
  if (row.status === "shift") return validClock(row.start) && validClock(row.end) && validZone(row.tz);
  return row.status === "off" || row.status === "clear";
}
