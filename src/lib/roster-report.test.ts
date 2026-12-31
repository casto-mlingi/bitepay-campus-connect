import { it } from "node:test";
import { strict as assert } from "node:assert";
import { cellFor, zonedEpoch, type CellRow, type ExcuseRow, type ShiftTypeRow } from "./roster";
import { addMonths, monthLabel, monthlyReport, monthlyReportCsv, monthlyReportHtml, monthRange, noteworthy, validMonth } from "./roster-report";

const TZ = "Africa/Dar_es_Salaam";
const at = (date: string, clock: string) => zonedEpoch(date, clock, TZ);
const MIN = 60_000;
const night: ShiftTypeRow = { id: "t-night", store_id: "s1", kind: "type", name: "Night", start: "19:30", end: "07:30", updated_at: 1 };
const policy = { grace_min: 10, tz: TZ };
const plan = (staff: string, date: string) => cellFor({ staffId: staff, storeId: "s1", byId: "own" }, date, { type: night }, policy, 1);
type Shift = { store_id: string; cashier_id: string; opened_at: number; closed_at?: number };
const people = [{ id: "f", name: "Fatuma", role: "cashier" }, { id: "a", name: "Amina <b>", role: "supervisor" }];
const NOW = at("2027-02-05", "12:00");

// Fatuma, January 2027: six night shifts. On time, 25 min late, inside the grace time (6 min), absent, excused, leaves 45 min early.
const days = ["2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10"];
const cells: CellRow[] = days.map((d) => plan("f", d));
const shifts: Shift[] = [
  { store_id: "s1", cashier_id: "f", opened_at: at("2027-01-05", "19:28"), closed_at: at("2027-01-06", "07:30") },
  { store_id: "s1", cashier_id: "f", opened_at: at("2027-01-06", "19:30") + 25 * MIN, closed_at: at("2027-01-07", "07:30") },
  { store_id: "s1", cashier_id: "f", opened_at: at("2027-01-07", "19:30") + 6 * MIN, closed_at: at("2027-01-08", "07:30") },
  { store_id: "s1", cashier_id: "f", opened_at: at("2027-01-10", "19:30"), closed_at: at("2027-01-11", "07:30") - 45 * MIN },
];
const excuses: ExcuseRow[] = [{ id: "rx-f-2027-01-09", store_id: "s1", kind: "excuse", staff_id: "f", date: "2027-01-09", reason: "Sick", by_id: "own", by: "Owner", at: 1, updated_at: 1 }];
const report = () => monthlyReport("2027-01", people, "s1", NOW, { cells, excuses, clocks: [], shifts }, TZ);

it("months: validation, labels, stepping across a year end, and the range follows the local clock", () => {
  assert.equal(validMonth("2027-01"), true); assert.equal(validMonth("2027-13"), false); assert.equal(validMonth("27-01"), false);
  assert.equal(monthLabel("2027-01"), "January 2027");
  assert.equal(addMonths("2026-12", 1), "2027-01"); assert.equal(addMonths("2027-01", -1), "2026-12"); assert.equal(addMonths("2027-01", 12), "2028-01");
  const r = monthRange("2027-01", TZ);
  assert.equal(r.from, Date.UTC(2026, 11, 31, 21, 0), "midnight in Dar es Salaam is 21:00 UTC the evening before");
  assert.equal(r.to, Date.UTC(2027, 0, 31, 21, 0));
});

it("the month adds up per person: late minutes always recorded, only minutes past the grace count, excused left out", () => {
  const r = report();
  assert.equal(r.people.length, 1, "someone with no planned shift that month is not listed");
  const f = r.people[0].p;
  assert.equal(f.planned, 5, "excused day is not a finished shift");
  assert.equal(f.onTime, 3); assert.equal(f.late, 1); assert.equal(f.lateMinutes, 25); assert.equal(f.absent, 1); assert.equal(f.excused, 1); assert.equal(f.early, 1);
  assert.equal(f.score, Math.round((100 + 75 + 100 + 0 + 70) / 5));
  assert.equal(r.graceMin, 10);
});

it("the days to look at are the late, missed, excused and early ones, plus minutes recorded inside the grace time", () => {
  const days = noteworthy(report().people[0].days);
  assert.deepEqual(days.map((o) => o.date), ["2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10"]);
});

it("a shift still to come this month is not counted and is not a line in the CSV", () => {
  const now = at("2027-01-07", "12:00");
  const sofar = shifts.filter((x) => x.opened_at <= now); // nothing has happened after "now" yet
  const future = monthlyReport("2027-01", people, "s1", now, { cells, excuses, clocks: [], shifts: sofar }, TZ);
  assert.equal(future.people[0].p.planned, 2);
  const csv = monthlyReportCsv(future);
  assert.equal(csv.split("\r\n").length, 1 + 2 + 1, "header, the two finished shifts and the excused day that was already agreed");
});

it("the printable page shows the numbers, the rule and the days, and escapes names", () => {
  const html = monthlyReportHtml({ ...report(), people: [...report().people, { ...report().people[0], name: "Amina <b>", staff_id: "a" }] }, "Asante Supermarket");
  assert.match(html, /Punctuality report · January 2027/); assert.match(html, /Asante Supermarket/);
  assert.match(html, /5-minute|10-minute grace time/); assert.match(html, /never changes pay by itself/);
  assert.match(html, /Days to look at/); assert.match(html, /Sick/); assert.match(html, /left 45 min early/);
  assert.ok(!html.includes("Amina <b>"), "names are escaped"); assert.ok(html.includes("Amina &lt;b&gt;"));
  assert.match(monthlyReportHtml({ ...report(), people: [] }), /Nobody was planned this month/);
});

it("the CSV has one line per finished shift with plain times and quotes names that need it", () => {
  const csv = monthlyReportCsv(report());
  const lines = csv.split("\r\n");
  assert.equal(lines[0], "Date,Name,Role,Shift,Planned start,Planned end,Arrived,Left,Minutes late,Counts against score,Minutes left early,Result,Excuse");
  assert.equal(lines.length, 1 + 6);
  assert.ok(lines.some((l) => l.startsWith("2027-01-06,Fatuma,cashier,Night,19:30,07:30,19:55,07:30,25,yes,0,Late,")));
  assert.ok(lines.some((l) => l.includes(",Excused,Sick")));
  assert.ok(lines.some((l) => l.startsWith("2027-01-08,") && l.includes(",absent") === false && l.includes(",Absent,")));
  const odd = monthlyReport("2027-01", [{ id: "f", name: 'Fa,tu"ma', role: "cashier" }], "s1", NOW, { cells, excuses, clocks: [], shifts }, TZ);
  assert.ok(monthlyReportCsv(odd).includes('"Fa,tu""ma"'));
});
