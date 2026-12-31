/**
 * The monthly punctuality report: one line per person (shifts, on time, late, minutes late, absent, left early,
 * excused, score) and the days behind the numbers, printable on A4 and as a CSV for Excel.
 * It is a guide for the owner. It never deducts pay.
 */
import { DEFAULT_GRACE_MIN, occurrences, punctuality, zonedEpoch, type CellRow, type ClockRow, type ExcuseRow, type Occurrence, type Punctuality } from "./roster";

type OccData = { cells: CellRow[]; excuses: ExcuseRow[]; clocks: ClockRow[]; shifts: { store_id: string; cashier_id: string; opened_at: number; closed_at?: number }[] };
export type ReportPerson = { id: string; name: string; role: string };
export type MonthPerson = { staff_id: string; name: string; role: string; p: Punctuality; days: Occurrence[] };
export type MonthReport = { month: string; label: string; tz: string; graceMin: number; people: MonthPerson[]; generatedAt: number };

export const validMonth = (m: unknown): m is string => typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
export const monthOf = (date: string) => date.slice(0, 7);
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const i = y * 12 + (m - 1) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}
export const monthLabel = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

/** [first moment of the month, first moment of the next month) in the store's time zone. */
export function monthRange(month: string, tz: string): { from: number; to: number } {
  return { from: zonedEpoch(`${month}-01`, "00:00", tz), to: zonedEpoch(`${addMonths(month, 1)}-01`, "00:00", tz) };
}

export function monthlyReport(month: string, people: ReportPerson[], storeId: string, now: number, data: OccData, tz: string, graceMin = DEFAULT_GRACE_MIN): MonthReport {
  const { from, to } = monthRange(month, tz);
  const rows: MonthPerson[] = [];
  for (const person of people) {
    const days = occurrences(person.id, storeId, from, to, now, data, tz);
    if (!days.length) continue;
    rows.push({ staff_id: person.id, name: person.name, role: person.role, p: punctuality(days), days });
  }
  rows.sort((a, b) => a.name.localeCompare(b.name));
  return { month, label: monthLabel(month), tz, graceMin, people: rows, generatedAt: now };
}

const fmtTime = (t: number | undefined, tz: string) => t === undefined ? "" : new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz });
const fmtDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const STATUS_TEXT: Record<Occurrence["status"], string> = { on_time: "On time", late: "Late", absent: "Absent", excused: "Excused", upcoming: "Not yet", waiting: "Not yet", not_here: "Absent so far" };
const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The days worth reading: anything that is not simply on time. */
export const noteworthy = (days: Occurrence[]) => days.filter((o) => o.status === "late" || o.status === "absent" || o.status === "excused" || o.earlyMin > 0 || (o.status === "on_time" && o.lateMin > 0));

export function monthlyReportHtml(r: MonthReport, storeName = ""): string {
  const score = (p: Punctuality) => p.score === null ? "–" : `${p.score}`;
  const summary = r.people.map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(x.role)}</td><td class="n">${x.p.planned}</td><td class="n">${x.p.onTime}</td><td class="n">${x.p.late}</td><td class="n">${x.p.lateMinutes}</td><td class="n">${x.p.absent}</td><td class="n">${x.p.early}</td><td class="n">${x.p.excused}</td><td class="n b">${score(x.p)}</td></tr>`).join("");
  const details = r.people.map((x) => {
    const days = noteworthy(x.days);
    if (!days.length) return "";
    return `<h3>${esc(x.name)}</h3><table><thead><tr><th>Day</th><th>Shift</th><th>Planned</th><th>Arrived</th><th>Left</th><th class="n">Minutes late</th><th>Result</th></tr></thead><tbody>${days.map((o) => `<tr><td>${esc(fmtDate(o.date))}</td><td>${esc(o.name)}</td><td>${fmtTime(o.start, r.tz)}–${fmtTime(o.end, r.tz)}</td><td>${fmtTime(o.arrived, r.tz)}</td><td>${fmtTime(o.left, r.tz)}</td><td class="n">${o.arrived !== undefined ? o.lateMin : ""}</td><td>${esc(STATUS_TEXT[o.status])}${o.excuse ? ` · ${esc(o.excuse.reason)}` : ""}${o.earlyMin > 0 ? ` · left ${o.earlyMin} min early` : ""}</td></tr>`).join("")}</tbody></table>`;
  }).join("");
  return `<h1>Punctuality report · ${esc(r.label)}</h1>${storeName ? `<p class="m">${esc(storeName)}</p>` : ""}
<p class="m">Minutes late are always recorded. Only minutes beyond the ${r.graceMin}-minute grace time count in the score. Excused days are left out. The score is a guide for the owner and never changes pay by itself. A score needs at least 3 finished shifts.</p>
${r.people.length ? `<table><thead><tr><th>Name</th><th>Role</th><th class="n">Shifts</th><th class="n">On time</th><th class="n">Late</th><th class="n">Minutes late</th><th class="n">Absent</th><th class="n">Left early</th><th class="n">Excused</th><th class="n">Score</th></tr></thead><tbody>${summary}</tbody></table>${details ? `<h2>Days to look at</h2>${details}` : ""}` : "<p>Nobody was planned this month.</p>"}
<p class="m">Printed ${esc(new Date(r.generatedAt).toLocaleString("en-GB", { timeZone: r.tz }))} (${esc(r.tz)})</p>`;
}

export const MONTH_REPORT_CSS = "@page{size:A4;margin:14mm}body{font:12px/1.4 system-ui,Arial,sans-serif;color:#111}h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:18px 0 4px}h3{font-size:13px;margin:12px 0 4px}table{width:100%;border-collapse:collapse;margin:6px 0}th,td{border:1px solid #bbb;padding:4px 6px;text-align:left}th{background:#f1f1f1}td.n,th.n{text-align:right}.b{font-weight:700}.m{color:#555;margin:2px 0 8px}";

export function monthlyReportDocument(r: MonthReport, storeName = ""): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Punctuality ${esc(r.label)}</title><style>${MONTH_REPORT_CSS}</style></head><body>${monthlyReportHtml(r, storeName)}</body></html>`;
}

const csvCell = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** One line per planned shift of the month, for sorting and totals in Excel. */
export function monthlyReportCsv(r: MonthReport): string {
  const head = ["Date", "Name", "Role", "Shift", "Planned start", "Planned end", "Arrived", "Left", "Minutes late", "Counts against score", "Minutes left early", "Result", "Excuse"];
  const lines = [head.map(csvCell).join(",")];
  for (const x of r.people) {
    for (const o of x.days) {
      if (o.status === "upcoming" || o.status === "waiting") continue;
      lines.push([o.date, x.name, x.role, o.name, fmtTime(o.start, r.tz), fmtTime(o.end, r.tz), fmtTime(o.arrived, r.tz), fmtTime(o.left, r.tz), o.arrived !== undefined ? o.lateMin : "", o.status === "late" || o.status === "absent" ? "yes" : "no", o.earlyMin, STATUS_TEXT[o.status], o.excuse?.reason ?? ""].map(csvCell).join(","));
    }
  }
  return lines.join("\r\n");
}

