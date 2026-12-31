import { it } from "node:test";
import { strict as assert } from "node:assert";
import {
  zonedEpoch, dateIn, addDays, weekStart, weekDays, plannedFrom, cellFor, cellId, copyWeek, occurrences, punctuality, shiftPoints,
  rosterBlock, rosterWriteOk, validZone, type CellRow, type ClockRow, type ExcuseRow, type ShiftTypeRow, type Occurrence,
} from "./roster";

const TZ = "Africa/Dar_es_Salaam"; // UTC+3, no daylight saving
const at = (date: string, clock: string) => zonedEpoch(date, clock, TZ);
const MIN = 60_000;
const night: ShiftTypeRow = { id: "t-night", store_id: "s1", kind: "type", name: "Night", start: "19:30", end: "07:30", updated_at: 1 };
const policy = { grace_min: 10, tz: TZ };
const plan = (staff: string, date: string, now = 1) => cellFor({ staffId: staff, storeId: "s1", byId: "own" }, date, { type: night }, policy, now);
const none = { cells: [] as CellRow[], excuses: [] as ExcuseRow[], clocks: [] as ClockRow[], shifts: [] as { store_id: string; cashier_id: string; opened_at: number; closed_at?: number }[] };

it("Dar es Salaam is three hours ahead of UTC, and the day follows the local clock", () => {
  assert.equal(zonedEpoch("2026-12-31", "19:30", TZ), Date.UTC(2026, 11, 31, 16, 30));
  assert.equal(dateIn(Date.UTC(2026, 11, 31, 21, 30), TZ), "2027-01-01", "00:30 local is already the next day");
  assert.equal(dateIn(Date.UTC(2026, 11, 31, 20, 30), TZ), "2026-12-31");
});

it("a zone with daylight saving still lands on the right moment", () => {
  assert.equal(zonedEpoch("2026-07-01", "19:30", "Europe/London"), Date.UTC(2026, 6, 1, 18, 30), "summer: one hour ahead");
  assert.equal(zonedEpoch("2026-12-01", "19:30", "Europe/London"), Date.UTC(2026, 11, 1, 19, 30), "winter: same as UTC");
  assert.equal(validZone("Not/AZone"), false);
  assert.equal(validZone(TZ), true);
});

it("weeks start on Monday", () => {
  assert.equal(weekStart("2026-12-31"), "2026-12-28"); // Thursday
  assert.equal(weekStart("2026-12-28"), "2026-12-28");
  assert.equal(weekStart("2027-01-03"), "2026-12-28"); // Sunday
  assert.deepEqual(weekDays("2026-12-28"), ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});

it("a night shift runs across midnight and belongs to the day it starts", () => {
  const p = plannedFrom(plan("f", "2026-12-31"))!;
  assert.equal(p.start, at("2026-12-31", "19:30"));
  assert.equal(p.end, at("2027-01-01", "07:30"));
  assert.equal(p.end - p.start, 12 * 60 * MIN);
  const day = plannedFrom(cellFor({ staffId: "f", storeId: "s1", byId: "own" }, "2026-12-31", { type: { ...night, start: "07:30", end: "19:30" } }, policy, 1))!;
  assert.equal(day.end - day.start, 12 * 60 * MIN, "a day shift ends the same day");
});

it("a cell keeps its own copy of the times, so editing the shift type later does not change the past", () => {
  const cell = plan("f", "2026-12-31");
  const edited = { ...night, start: "21:00" };
  assert.equal(cell.start, "19:30");
  assert.equal(plannedFrom(cell)!.start, at("2026-12-31", "19:30"));
  assert.notEqual(edited.start, cell.start);
  assert.equal(cell.grace, 10);
  assert.equal(cell.tz, TZ);
});

it("arriving 3 minutes late is recorded as 3 minutes but does not count against the person", () => {
  const cells = [plan("f", "2026-12-31")];
  const clocks: ClockRow[] = [{ id: "c1", store_id: "s1", kind: "clock", staff_id: "f", dir: "in", at: at("2026-12-31", "19:33") + 20_000, updated_at: 1 }];
  const now = at("2027-01-01", "09:00");
  const [o] = occurrences("f", "s1", 0, Infinity, now, { ...none, cells, clocks });
  assert.equal(o.lateMin, 3);
  assert.equal(o.status, "on_time");
  assert.equal(o.counts, false);
});

it("arriving 25 minutes late counts and costs 25 points", () => {
  const cells = [plan("f", "2026-12-31")];
  const shifts = [{ store_id: "s1", cashier_id: "f", opened_at: at("2026-12-31", "19:55"), closed_at: at("2027-01-01", "07:31") }];
  const [o] = occurrences("f", "s1", 0, Infinity, at("2027-01-01", "09:00"), { ...none, cells, shifts });
  assert.equal(o.lateMin, 25);
  assert.equal(o.status, "late");
  assert.equal(o.counts, true);
  assert.equal(shiftPoints(o), 75);
  assert.equal(o.earlyMin, 0, "closing at 07:31 is not leaving early");
});

it("opening a shift is the arrival for a cashier; arriving early is on time", () => {
  const cells = [plan("f", "2026-12-31")];
  const shifts = [{ store_id: "s1", cashier_id: "f", opened_at: at("2026-12-31", "19:05") }];
  const [o] = occurrences("f", "s1", 0, Infinity, at("2026-12-31", "22:00"), { ...none, cells, shifts });
  assert.equal(o.lateMin, 0);
  assert.equal(o.status, "on_time");
  assert.equal(o.left, undefined, "a shift still open means leaving is not known");
});

it("nobody came: waiting, then missing, then absent only when the shift is over", () => {
  const cells = [plan("f", "2026-12-31")];
  const run = (now: number) => occurrences("f", "s1", 0, Infinity, now, { ...none, cells })[0];
  assert.equal(run(at("2026-12-31", "18:00")).status, "upcoming");
  assert.equal(run(at("2026-12-31", "19:38")).status, "waiting", "inside the grace time");
  const missing = run(at("2026-12-31", "20:00"));
  assert.equal(missing.status, "not_here");
  assert.equal(missing.lateMin, 30, "30 minutes missing so far");
  assert.equal(run(at("2027-01-01", "07:31")).status, "absent");
});

it("leaving early is recorded when the shift is closed well before the end", () => {
  const cells = [plan("f", "2026-12-31")];
  const shifts = [{ store_id: "s1", cashier_id: "f", opened_at: at("2026-12-31", "19:30"), closed_at: at("2027-01-01", "06:45") }];
  const [o] = occurrences("f", "s1", 0, Infinity, at("2027-01-01", "09:00"), { ...none, cells, shifts });
  assert.equal(o.earlyMin, 45);
  assert.equal(o.status, "on_time");
  assert.equal(shiftPoints(o), 70, "leaving early costs a point a minute, at most 30");
  const within = [{ ...shifts[0], closed_at: at("2027-01-01", "07:25") }];
  assert.equal(occurrences("f", "s1", 0, Infinity, at("2027-01-01", "09:00"), { ...none, cells, shifts: within })[0].earlyMin, 0, "5 minutes early is inside the grace time");
});

it("a clock-out also tells when someone left", () => {
  const cells = [plan("k", "2026-12-31")];
  const clocks: ClockRow[] = [
    { id: "i", store_id: "s1", kind: "clock", staff_id: "k", dir: "in", at: at("2026-12-31", "19:28"), updated_at: 1 },
    { id: "o", store_id: "s1", kind: "clock", staff_id: "k", dir: "out", at: at("2027-01-01", "07:40"), updated_at: 1 },
  ];
  const [o] = occurrences("k", "s1", 0, Infinity, at("2027-01-01", "09:00"), { ...none, cells, clocks });
  assert.equal(o.left, at("2027-01-01", "07:40"));
  assert.equal(o.earlyMin, 0);
});

it("an excuse takes the day out of the score but keeps the facts", () => {
  const cells = [plan("f", "2026-12-31")];
  const excuses: ExcuseRow[] = [{ id: "x", store_id: "s1", kind: "excuse", staff_id: "f", date: "2026-12-31", reason: "Sick", by_id: "own", by: "Owner", at: 1, updated_at: 1 }];
  const [o] = occurrences("f", "s1", 0, Infinity, at("2027-01-01", "09:00"), { ...none, cells, excuses });
  assert.equal(o.status, "excused");
  assert.equal(o.excuse?.reason, "Sick");
  const [back] = occurrences("f", "s1", 0, Infinity, at("2027-01-01", "09:00"), { ...none, cells, excuses: [{ ...excuses[0], withdrawn: true }] });
  assert.equal(back.status, "absent", "a withdrawn excuse no longer protects the day");
});

it("a day off or a cleared day is never judged", () => {
  const who = { staffId: "f", storeId: "s1", byId: "own" };
  const cells = [cellFor(who, "2026-12-30", "off", policy, 1), cellFor(who, "2026-12-31", "clear", policy, 1)];
  assert.deepEqual(occurrences("f", "s1", 0, Infinity, at("2027-01-02", "00:00"), { ...none, cells }), []);
});

it("one arrival is never used for two shifts, and shifts of other people or stores are ignored", () => {
  const cells = [plan("f", "2026-12-30"), plan("f", "2026-12-31")];
  const shifts = [
    { store_id: "s1", cashier_id: "f", opened_at: at("2026-12-30", "19:30"), closed_at: at("2026-12-31", "07:30") },
    { store_id: "s2", cashier_id: "f", opened_at: at("2026-12-31", "19:30") },
    { store_id: "s1", cashier_id: "other", opened_at: at("2026-12-31", "19:30") },
  ];
  const occ = occurrences("f", "s1", 0, Infinity, at("2027-01-01", "09:00"), { ...none, cells, shifts });
  assert.deepEqual(occ.map((o) => o.status), ["on_time", "absent"]);
});

it("the score: good shifts, a late one and an absence", () => {
  const mk = (status: Occurrence["status"], lateMin = 0, earlyMin = 0) => ({ status, lateMin, earlyMin }) as Occurrence;
  const p = punctuality([mk("on_time"), mk("on_time"), mk("late", 20), mk("absent"), mk("excused"), mk("upcoming")]);
  assert.deepEqual({ planned: p.planned, onTime: p.onTime, late: p.late, lateMinutes: p.lateMinutes, absent: p.absent, excused: p.excused }, { planned: 4, onTime: 2, late: 1, lateMinutes: 20, absent: 1, excused: 1 });
  assert.equal(p.score, Math.round((100 + 100 + 80 + 0) / 4));
  assert.equal(p.band, "low");
  assert.equal(punctuality([mk("on_time"), mk("on_time")]).score, null, "too few shifts to judge");
  assert.equal(punctuality([mk("on_time"), mk("on_time"), mk("on_time")]).band, "good");
  assert.equal(punctuality([mk("on_time"), mk("on_time"), mk("late", 25)]).band, "good", "92 points");
  assert.equal(punctuality([mk("on_time"), mk("on_time"), mk("late", 40)]).band, "fair", "87 points");
});

it("copying a week forward keeps people's plans, skips planned days, and never writes into the past", () => {
  const who = { storeId: "s1", byId: "own" };
  const week = weekStart("2026-12-28");
  const cells = [plan("f", "2026-12-28"), plan("f", "2026-12-29"), cellFor({ staffId: "f", storeId: "s1", byId: "own" }, "2026-12-30", "off", policy, 1), plan("f", "2027-01-05")];
  const out = copyWeek(cells, ["f"], week, 2, { ...who }, "2027-01-05", 5);
  const dates = out.map((c) => c.date).sort();
  assert.deepEqual(dates, ["2027-01-06", "2027-01-11", "2027-01-12", "2027-01-13"], "Jan 4 is in the past, Jan 5 was already planned, Jan 6 and all of week 2 are filled");
  assert.equal(out.find((c) => c.date === "2027-01-13")?.status, "off");
  assert.ok(out.every((c) => c.id === cellId("f", c.date)));
});

// ---- Who may write what ----

const profiles = [
  { id: "own", role: "staff", staff_role: "owner", store_id: "s1" },
  { id: "sup", role: "staff", staff_role: "supervisor", store_id: "s1" },
  { id: "sup2", role: "staff", staff_role: "supervisor", store_id: "s1" },
  { id: "cas", role: "staff", staff_role: "cashier", store_id: "s1" },
  { id: "kit", role: "staff", staff_role: "kitchen", store_id: "s1" },
];
const prev = { profiles };
const now = at("2026-12-31", "10:00");
const cell = (staff: string, date: string, over: Record<string, unknown> = {}) => ({ ...plan(staff, date), ...over }) as unknown as Record<string, unknown>;

it("rules: a supervisor plans cashiers, only the owner plans supervisors, nobody excuses himself", () => {
  assert.equal(rosterBlock({ id: "sup", role: "supervisor" }, { id: "cas", role: "cashier" }, "cell"), "");
  assert.notEqual(rosterBlock({ id: "sup", role: "supervisor" }, { id: "sup2", role: "supervisor" }, "cell"), "");
  assert.notEqual(rosterBlock({ id: "sup", role: "supervisor" }, { id: "sup", role: "supervisor" }, "cell"), "");
  assert.equal(rosterBlock({ id: "own", role: "owner" }, { id: "sup", role: "supervisor" }, "excuse"), "");
  assert.notEqual(rosterBlock({ id: "own", role: "owner" }, { id: "own", role: "owner" }, "excuse"), "");
  assert.notEqual(rosterBlock({ id: "cas", role: "cashier" }, { id: "cas", role: "cashier" }, "cell"), "");
});

it("server: a cashier cannot plan or excuse; a supervisor can, for a cashier", () => {
  assert.equal(rosterWriteOk(cell("cas", "2027-01-02"), undefined, prev, "cas", now), false);
  assert.equal(rosterWriteOk(cell("cas", "2027-01-02"), undefined, prev, "sup", now), true);
  const excuse = { id: "x", store_id: "s1", kind: "excuse", staff_id: "cas", date: "2026-12-30", reason: "Sick", by_id: "cas", by: "Me", at: 1, updated_at: 1 };
  assert.equal(rosterWriteOk(excuse, undefined, prev, "cas", now), false, "not for himself");
  assert.equal(rosterWriteOk(excuse, undefined, prev, "sup", now), true);
  assert.equal(rosterWriteOk({ ...excuse, staff_id: "sup2" }, undefined, prev, "sup", now), false, "a supervisor cannot excuse another supervisor");
  assert.equal(rosterWriteOk({ ...excuse, reason: " " }, undefined, prev, "own", now), false, "a reason is required");
});

it("server: a supervisor cannot rewrite days that have begun, the owner can", () => {
  const past = cell("cas", "2026-12-30");
  assert.equal(rosterWriteOk(past, undefined, prev, "sup", now), false);
  assert.equal(rosterWriteOk(past, undefined, prev, "own", now), true);
  const today = cell("cas", "2026-12-31");
  assert.equal(rosterWriteOk(today, undefined, prev, "sup", now), true, "today is still open for planning");
  const existing = cell("cas", "2026-12-30");
  assert.equal(rosterWriteOk({ ...existing, status: "off" }, existing, prev, "sup", now), false, "an old day cannot be turned into a day off by a supervisor");
});

it("server: clock presses are your own and never change; settings and shift types are the owner's", () => {
  const press = { id: "c", store_id: "s1", kind: "clock", staff_id: "kit", dir: "in", at: now, updated_at: now };
  assert.equal(rosterWriteOk(press, undefined, prev, "kit", now), true);
  assert.equal(rosterWriteOk(press, undefined, prev, "sup", now), false, "nobody presses for someone else");
  assert.equal(rosterWriteOk({ ...press, at: now - 1 }, press, prev, "kit", now), false, "an existing press cannot be edited");
  assert.equal(rosterWriteOk({ id: "rp-s1", store_id: "s1", kind: "policy", grace_min: 10, tz: TZ, updated_at: 1 }, undefined, prev, "own", now), true);
  assert.equal(rosterWriteOk({ id: "rp-s1", store_id: "s1", kind: "policy", grace_min: 999, tz: TZ, updated_at: 1 }, undefined, prev, "own", now), false);
  assert.equal(rosterWriteOk({ id: "rp-s1", store_id: "s1", kind: "policy", grace_min: 60, tz: TZ, updated_at: 1 }, undefined, prev, "sup", now), false);
  assert.equal(rosterWriteOk({ ...night }, undefined, prev, "own", now), true);
  assert.equal(rosterWriteOk({ ...night }, undefined, prev, "cas", now), false);
  assert.equal(rosterWriteOk({ ...night, start: "25:00" }, undefined, prev, "own", now), false);
  assert.equal(rosterWriteOk({ ...cell("cas", "2027-01-02"), store_id: "other-store" }, undefined, prev, "own", now), false, "no rights in a store you do not belong to");
});

// ---- Through the real upload rules ----
import { scopedSnapshotUpdate } from "./snapshot-safety";

it("an upload keeps what the person may write and silently drops the rest", () => {
  const base = {
    stores: [{ id: "s1", owner_user_id: "own" }], profiles, roster: [] as unknown[],
  };
  const stores = new Set(["s1"]);
  const soon = addDays(dateIn(Date.now(), TZ), 5); // the real clock is used by the upload rules
  const excuseFor = (staff: string, by: string) => ({ id: `rx-${staff}-2026-12-30`, store_id: "s1", kind: "excuse", staff_id: staff, date: "2026-12-30", reason: "Sick", by_id: by, by: by, at: 1, updated_at: 1 });
  // A cashier tries to excuse himself, plan himself off, and press his own clock.
  const hack = scopedSnapshotUpdate(base, { roster: [excuseFor("cas", "cas"), cell("cas", soon, { status: "off" }), { id: "k1", store_id: "s1", kind: "clock", staff_id: "cas", dir: "in", at: 5, updated_at: 5 }] }, "cas", stores);
  assert.deepEqual((hack.roster as { id: string }[]).map((r) => r.id), ["k1"], "only his own clock press is kept");
  // A supervisor excuses the cashier and plans him.
  const ok = scopedSnapshotUpdate(base, { roster: [excuseFor("cas", "sup"), cell("cas", soon)] }, "sup", stores);
  assert.equal((ok.roster as unknown[]).length, 2);
  // A customer account can never write the roster.
  const cust = scopedSnapshotUpdate(base, { roster: [cell("cas", soon)] }, "cas", stores, "customer");
  assert.equal((cust.roster as unknown[]).length, 0);
  // Nothing is ever removed by an upload that leaves a row out.
  const later = scopedSnapshotUpdate(ok, { roster: [] }, "sup", stores);
  assert.equal((later.roster as unknown[]).length, 2);
});
