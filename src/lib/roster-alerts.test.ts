import { it } from "node:test";
import { strict as assert } from "node:assert";
import { cellFor, zonedEpoch, type CellRow, type ClockRow, type ExcuseRow, type ShiftTypeRow } from "./roster";
import { rosterAlerts, urgentAlerts } from "./roster-alerts";

const TZ = "Africa/Dar_es_Salaam";
const at = (date: string, clock: string) => zonedEpoch(date, clock, TZ);
const MIN = 60_000;
const night: ShiftTypeRow = { id: "t-night", store_id: "s1", kind: "type", name: "Night", start: "19:30", end: "07:30", updated_at: 1 };
const policy = { grace_min: 10, tz: TZ };
const plan = (staff: string, date: string) => cellFor({ staffId: staff, storeId: "s1", byId: "own" }, date, { type: night }, policy, 1);
type Shift = { store_id: string; cashier_id: string; opened_at: number; closed_at?: number };
const data = (over: Partial<{ cells: CellRow[]; excuses: ExcuseRow[]; clocks: ClockRow[]; shifts: Shift[] }> = {}) => ({ cells: [], excuses: [], clocks: [], shifts: [], ...over });
const kinds = (a: { kind: string }[]) => a.map((x) => x.kind);

it("someone who should have started and is past the grace time is flagged with the minutes so far", () => {
  const now = at("2026-12-31", "19:30") + 25 * MIN;
  const a = rosterAlerts(["f"], "s1", now, data({ cells: [plan("f", "2026-12-31")] }), TZ);
  assert.deepEqual(kinds(a), ["not_here"]);
  assert.equal(a[0].minutes, 25);
});

it("inside the grace time nothing is flagged yet, and before the shift nothing is either", () => {
  const cells = [plan("f", "2026-12-31")];
  assert.deepEqual(rosterAlerts(["f"], "s1", at("2026-12-31", "19:30") + 8 * MIN, data({ cells }), TZ), []);
  assert.deepEqual(rosterAlerts(["f"], "s1", at("2026-12-31", "19:00"), data({ cells }), TZ), []);
});

it("an excused day is never flagged, and a person who arrived on time is not flagged", () => {
  const cells = [plan("f", "2026-12-31")];
  const excuse: ExcuseRow = { id: "rx-f-2026-12-31", store_id: "s1", kind: "excuse", staff_id: "f", date: "2026-12-31", reason: "Sick", by_id: "own", by: "Owner", at: 1, updated_at: 1 };
  const now = at("2026-12-31", "19:30") + 40 * MIN;
  assert.deepEqual(rosterAlerts(["f"], "s1", now, data({ cells, excuses: [excuse] }), TZ), []);
  const here = { store_id: "s1", cashier_id: "f", opened_at: at("2026-12-31", "19:28") };
  assert.deepEqual(rosterAlerts(["f"], "s1", now, data({ cells, shifts: [here] }), TZ), []);
});

it("a shift that is still open after the planned end plus the grace time is flagged, a closed one is not", () => {
  const cells = [plan("f", "2026-12-31")];
  const open = { store_id: "s1", cashier_id: "f", opened_at: at("2026-12-31", "19:25") };
  assert.deepEqual(rosterAlerts(["f"], "s1", at("2027-01-01", "07:35"), data({ cells, shifts: [open] }), TZ), [], "inside the grace time");
  const a = rosterAlerts(["f"], "s1", at("2027-01-01", "08:15"), data({ cells, shifts: [open] }), TZ);
  assert.deepEqual(kinds(a), ["should_have_ended"]);
  assert.equal(a[0].minutes, 45);
  const closed = { ...open, closed_at: at("2027-01-01", "07:40") };
  assert.deepEqual(rosterAlerts(["f"], "s1", at("2027-01-01", "08:15"), data({ cells, shifts: [closed] }), TZ), []);
});

it("someone who clocked in and never clocked out is flagged the same way", () => {
  const cells = [plan("g", "2026-12-31")];
  const clocks: ClockRow[] = [{ id: "c1", store_id: "s1", kind: "clock", staff_id: "g", dir: "in", at: at("2026-12-31", "19:31"), updated_at: 1 }];
  assert.deepEqual(kinds(rosterAlerts(["g"], "s1", at("2027-01-01", "09:00"), data({ cells, clocks }), TZ)), ["should_have_ended"]);
  const out: ClockRow = { id: "c2", store_id: "s1", kind: "clock", staff_id: "g", dir: "out", at: at("2027-01-01", "07:32"), updated_at: 1 };
  assert.deepEqual(rosterAlerts(["g"], "s1", at("2027-01-01", "09:00"), data({ cells, clocks: [...clocks, out] }), TZ), []);
});

it("a missed shift stays on the list for a day and a half, a late arrival for a day, then they drop off", () => {
  const cells = [plan("f", "2026-12-30")];
  const afterEnd = at("2026-12-31", "08:00");
  assert.deepEqual(kinds(rosterAlerts(["f"], "s1", afterEnd, data({ cells }), TZ)), ["absent"]);
  assert.deepEqual(rosterAlerts(["f"], "s1", at("2027-01-02", "10:00"), data({ cells }), TZ), []);
  const lateShift = { store_id: "s1", cashier_id: "f", opened_at: at("2026-12-30", "19:55") };
  assert.deepEqual(kinds(rosterAlerts(["f"], "s1", afterEnd, data({ cells, shifts: [{ ...lateShift, closed_at: at("2026-12-31", "07:30") }] }), TZ)), ["late"]);
  assert.deepEqual(rosterAlerts(["f"], "s1", at("2027-01-01", "20:00"), data({ cells, shifts: [{ ...lateShift, closed_at: at("2026-12-31", "07:30") }] }), TZ), []);
});

it("the most urgent come first, and only the ones that need action count for the menu badge", () => {
  const cells = [plan("a", "2026-12-30"), plan("b", "2026-12-31"), plan("c", "2026-12-30")];
  const shifts: Shift[] = [{ store_id: "s1", cashier_id: "c", opened_at: at("2026-12-30", "20:10") }];
  const now = at("2026-12-31", "20:00");
  const alerts = rosterAlerts(["a", "b", "c"], "s1", now, data({ cells, shifts }), TZ);
  assert.deepEqual(alerts.map((x) => `${x.kind}:${x.staff_id}`), ["not_here:b", "should_have_ended:c", "absent:a", "late:c"]);
  assert.equal(urgentAlerts(alerts).length, 3, "the late arrival is history, not something to act on");
  assert.equal(urgentAlerts([{ ...alerts[0], kind: "late" }]).length, 0);
});
