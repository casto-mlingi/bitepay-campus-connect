import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarDays, ChevronLeft, ChevronRight, Clock, Copy, FileText, Settings2 } from "lucide-react";
import { useStore, type Profile, type ShiftTypeRow, type ExcuseRow, type ClockRow } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { trueNow } from "@/lib/server-clock";
import { addDays, dateIn, DEFAULT_GRACE_MIN, occurrences, rosterBlock, TIME_ZONES, weekDays, weekStart, zonedEpoch, type CellRow, type Occurrence } from "@/lib/roster";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { alertText, ExcuseDialog, fmtClock, fmtDay, OccBadge } from "@/components/roster-bits";
import { MonthlyReportDialog } from "@/components/roster-month";
import { useRosterAlerts } from "@/lib/use-roster-alerts";

const COLORS = ["bg-indigo-100 text-indigo-900", "bg-amber-100 text-amber-900", "bg-teal-100 text-teal-900", "bg-rose-100 text-rose-900", "bg-sky-100 text-sky-900", "bg-lime-100 text-lime-900"];
const DOT = { on_time: "bg-emerald-500", late: "bg-amber-500", absent: "bg-red-500", not_here: "bg-red-500", excused: "bg-slate-400", waiting: "bg-slate-300", upcoming: "" } as const;
const PRESETS = [{ name: "Day", start: "07:30", end: "19:30" }, { name: "Night", start: "19:30", end: "07:30" }, { name: "Office", start: "08:00", end: "17:00" }];

const roleOf = (p: Profile, storeId: string) => p.memberships?.find((m) => m.store_id === storeId)?.staff_role ?? p.staff_role ?? "cashier";

export function RosterPanel() {
  const { t } = useT();
  const { store, profiles, roster, rosterPolicy, shifts, currentUser, hasStaffRole, copyRosterWeek } = useStore();
  const [now, setNow] = useState(() => trueNow());
  useEffect(() => { const i = window.setInterval(() => setNow(trueNow()), 30_000); return () => window.clearInterval(i); }, []);
  const tz = rosterPolicy.tz;
  const today = dateIn(now, tz);
  const [week, setWeek] = useState(() => weekStart(dateIn(trueNow(), tz)));
  const [pick, setPick] = useState<{ staff: Profile; date: string } | null>(null);
  const [times, setTimes] = useState(false);
  const [copy, setCopy] = useState(false);
  const [report, setReport] = useState(false);
  const { all: alerts } = useRosterAlerts();
  const [toast, setToast] = useState("");
  const flash = (m: string) => { setToast(m); window.setTimeout(() => setToast(""), 2500); };

  const storeId = store?.id ?? "";
  const staff = useMemo(() => profiles.filter((p) => p.role === "staff" && !p.disabled).sort((a, b) => (a.created_at ?? 0) - (b.created_at ?? 0)), [profiles]);
  const types = useMemo(() => roster.filter((r): r is ShiftTypeRow => r.kind === "type").sort((a, b) => a.name.localeCompare(b.name)), [roster]);
  const cells = useMemo(() => roster.filter((r): r is CellRow => r.kind === "cell"), [roster]);
  const cellAt = useMemo(() => new Map(cells.map((c) => [`${c.staff_id}|${c.date}`, c])), [cells]);
  const colorOf = (typeId?: string) => COLORS[Math.max(0, types.findIndex((x) => x.id === typeId)) % COLORS.length];
  const days = weekDays(week);

  const data = useMemo(() => ({
    cells, excuses: roster.filter((r): r is ExcuseRow => r.kind === "excuse"), clocks: roster.filter((r): r is ClockRow => r.kind === "clock"), shifts,
  }), [cells, roster, shifts]);
  const lo = zonedEpoch(addDays(week < today ? week : addDays(today, -1), -1), "00:00", tz);
  const hi = zonedEpoch(addDays(addDays(week, 7) > addDays(today, 2) ? addDays(week, 7) : addDays(today, 2), 1), "00:00", tz);
  const occ = useMemo(() => {
    const m = new Map<string, Occurrence>();
    for (const p of staff) for (const o of occurrences(p.id, storeId, lo, hi, now, data, tz)) m.set(`${p.id}|${o.date}`, o);
    return m;
  }, [staff, storeId, lo, hi, now, data, tz]);

  // Everyone whose shift overlaps today: includes last night's shift that is still running this morning.
  const dayStart = zonedEpoch(today, "00:00", tz), dayEnd = zonedEpoch(addDays(today, 1), "00:00", tz);
  const board = [...occ.values()].filter((o) => o.end > dayStart && o.start < dayEnd).sort((a, b) => a.start - b.start);
  const nameOf = (id: string) => staff.find((p) => p.id === id)?.full_name ?? "";

  if (!store || !currentUser) return null;
  const actor = { id: currentUser.id, role: hasStaffRole("owner") ? "owner" : hasStaffRole("supervisor") ? "supervisor" : "other" };
  const canPlan = actor.role !== "other";
  const goTo = (w: string) => setWeek(w);

  return (
    <section aria-label={t("Roster")} className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold"><CalendarDays className="h-5 w-5 text-primary" /> {t("Roster")}</h2>
          <p className="text-sm text-muted-foreground">{t("Plan who works which shift. The app records the minutes late by itself.")}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="rounded-xl" onClick={() => setTimes(true)}><Settings2 className="mr-2 h-4 w-4" /> {t("Shift times")}</Button>
          {canPlan && types.length > 0 && <Button variant="outline" className="rounded-xl" onClick={() => setCopy(true)}><Copy className="mr-2 h-4 w-4" /> {t("Copy week")}</Button>}
          {canPlan && <Button variant="outline" className="rounded-xl" onClick={() => setReport(true)}><FileText className="mr-2 h-4 w-4" /> {t("Monthly report")}</Button>}
        </div>
      </div>

      {types.length === 0 && (
        <div className="rounded-2xl border border-dashed p-4 text-sm">
          <p className="font-semibold">{t("No shift times yet")}</p>
          <p className="mt-1 text-muted-foreground">{actor.role === "owner" ? t("Add the times people work, for example Night 19:30 to 07:30. Then plan the week.") : t("The owner needs to add the shift times first.")}</p>
          {actor.role === "owner" && <Button className="mt-3 rounded-xl" onClick={() => setTimes(true)}>{t("Add shift times")}</Button>}
        </div>
      )}

      {alerts.length > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-amber-950" role="region" aria-label={t("Needs attention")}>
          <h3 className="mb-2 flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4" /> {t("Needs attention")} · {alerts.length}</h3>
          <ul className="divide-y divide-amber-200">
            {alerts.map((a) => {
              const p = staff.find((x) => x.id === a.staff_id);
              return (
                <li key={a.key}>
                  <button type="button" className="w-full py-2 text-left text-sm" onClick={() => p && setPick({ staff: p, date: a.date })}>
                    {alertText(a, nameOf(a.staff_id), tz, t)}
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs opacity-80">{t("Tap a line to excuse the day or fix a time. The app does not decide for you.")}</p>
        </div>
      )}

      <div className="rounded-2xl border p-3">
        <h3 className="mb-2 flex items-center gap-2 font-semibold"><Clock className="h-4 w-4" /> {t("Today")} · {fmtDay(today)}</h3>
        {board.length === 0 ? <p className="text-sm text-muted-foreground">{t("Nobody is planned for today.")}</p> : (
          <ul className="divide-y">
            {board.map((o) => {
              const p = staff.find((x) => x.id === o.staff_id);
              return (
                <li key={`${o.staff_id}|${o.date}`}>
                  <button type="button" className="flex w-full flex-wrap items-center justify-between gap-2 py-2 text-left" onClick={() => p && setPick({ staff: p, date: o.date })} aria-label={`${nameOf(o.staff_id)} ${o.name}`}>
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{nameOf(o.staff_id)}</span>
                      <span className="block text-xs text-muted-foreground">{o.name} {fmtClock(o.start, tz)}–{fmtClock(o.end, tz)}{o.arrived ? ` · ${t("arrived")} ${fmtClock(o.arrived, tz)}` : ""}</span>
                    </span>
                    <OccBadge o={o} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <Button size="icon" variant="outline" aria-label={t("Previous week")} onClick={() => goTo(addDays(week, -7))}><ChevronLeft className="h-4 w-4" /></Button>
            <Button size="icon" variant="outline" aria-label={t("Next week")} onClick={() => goTo(addDays(week, 7))}><ChevronRight className="h-4 w-4" /></Button>
            <Button variant="ghost" size="sm" onClick={() => goTo(weekStart(today))}>{t("This week")}</Button>
          </div>
          <p className="text-sm font-semibold">{fmtDay(days[0])} – {fmtDay(days[6])}</p>
        </div>
        <div className="overflow-x-auto rounded-2xl border">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th className="sticky left-0 z-10 bg-background p-2 text-left font-normal">{t("Team")}</th>
                {days.map((d) => <th key={d} className={`p-2 text-center font-medium ${d === today ? "text-primary" : ""}`}>{fmtDay(d)}</th>)}
              </tr>
            </thead>
            <tbody>
              {staff.map((p) => (
                <tr key={p.id} className="border-t">
                  <th scope="row" className="sticky left-0 z-10 bg-background p-2 text-left font-medium">
                    <span className="block max-w-[8.5rem] truncate">{p.full_name}</span>
                    <span className="block text-xs font-normal capitalize text-muted-foreground">{roleOf(p, storeId).replace("_", " ")}</span>
                  </th>
                  {days.map((d) => {
                    const c = cellAt.get(`${p.id}|${d}`);
                    const o = occ.get(`${p.id}|${d}`);
                    const label = c?.status === "shift" ? c.name ?? t("Shift") : c?.status === "off" ? t("Off") : "+";
                    return (
                      <td key={d} className="p-1 text-center">
                        <button type="button" onClick={() => setPick({ staff: p, date: d })} aria-label={`${p.full_name} ${fmtDay(d)} ${label === "+" ? t("Not planned") : label}`}
                          className={`relative h-11 w-full min-w-[3.2rem] rounded-lg px-1 text-xs font-semibold ${c?.status === "shift" ? colorOf(c.type_id) : c?.status === "off" ? "bg-muted text-muted-foreground" : "border border-dashed text-muted-foreground"} ${d === today ? "ring-2 ring-primary/40" : ""}`}>
                          <span className="block truncate">{label}</span>
                          {o && DOT[o.status] && <span aria-hidden className={`absolute right-1 top-1 h-2 w-2 rounded-full ${DOT[o.status]}`} />}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-500" />{t("On time")}</span>
          <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-500" />{t("Late")}</span>
          <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-red-500" />{t("Did not come")}</span>
          <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-slate-400" />{t("Excused")}</span>
          <span>{t("Grace time")}: {rosterPolicy.grace_min} {t("min")}</span>
        </p>
      </div>

      <MonthlyReportDialog open={report} onClose={() => setReport(false)} />
      {pick && <DayDialog person={pick.staff} date={pick.date} types={types} occ={occ.get(`${pick.staff.id}|${pick.date}`)} cell={cellAt.get(`${pick.staff.id}|${pick.date}`)} actor={actor} today={today} tz={tz} onClose={() => setPick(null)} onDone={flash} />}
      {times && <ShiftTimesDialog onClose={() => setTimes(false)} owner={actor.role === "owner"} types={types} onDone={flash} />}
      {copy && <CopyWeekDialog week={week} onClose={() => setCopy(false)} onCopy={(n) => { const r = copyRosterWeek(week, n, staff.map((p) => p.id)); flash(r.ok ? `${r.count} ${t("days planned")}` : t(r.reason)); setCopy(false); }} />}
      {toast && <div role="status" className="fixed bottom-6 left-1/2 z-[90] -translate-x-1/2 rounded-lg bg-foreground px-4 py-2 text-sm text-background shadow-lg">{toast}</div>}
    </section>
  );
}

function DayDialog({ person, date, types, occ, cell, actor, today, tz, onClose, onDone }: {
  person: Profile; date: string; types: ShiftTypeRow[]; occ?: Occurrence; cell?: CellRow; actor: { id: string; role: string }; today: string; tz: string; onClose: () => void; onDone: (m: string) => void;
}) {
  const { t } = useT();
  const { store, planDay, withdrawExcuse } = useStore();
  const [excuse, setExcuse] = useState(false);
  const [error, setError] = useState("");
  const role = roleOf(person, store?.id ?? "");
  const planBlock = rosterBlock(actor, { id: person.id, role }, "cell") || (actor.role !== "owner" && (date < today || (cell && cell.date < today)) ? "Only the owner can change a day that has already begun" : "");
  const excuseBlock = rosterBlock(actor, { id: person.id, role }, "excuse");
  const set = (p: { typeId: string } | "off" | "clear") => { const r = planDay(person.id, date, p); if (r.ok) { onDone(t("Saved")); onClose(); } else setError(t(r.reason)); };
  const canExcuse = !!occ && !excuseBlock && ["late", "absent", "not_here", "excused", "on_time"].includes(occ.status) && (occ.status !== "on_time" || occ.earlyMin > 0);
  return (
    <Modal onClose={onClose} title={person.full_name} label={`${person.full_name} ${fmtDay(date)}`} size="sm">
      <div className="space-y-4">
        <p className="font-semibold">{fmtDay(date)}</p>
        {occ && (
          <div className="space-y-1 rounded-xl border p-3 text-sm">
            <div className="flex items-center justify-between gap-2"><span className="font-medium">{occ.name} {fmtClock(occ.start, tz)}–{fmtClock(occ.end, tz)}</span><OccBadge o={occ} /></div>
            <p className="text-muted-foreground">{t("Arrived")}: {occ.arrived ? fmtClock(occ.arrived, tz) : "—"} · {t("Left")}: {occ.left ? fmtClock(occ.left, tz) : "—"} · {t("Grace time")}: {occ.grace} {t("min")}</p>
            {occ.excuse && <p className="rounded-lg bg-muted p-2 text-xs">{t("Excused")}: {occ.excuse.reason} · {occ.excuse.by}</p>}
            {canExcuse && (occ.excuse
              ? <Button variant="outline" className="mt-2 w-full" onClick={() => { const r = withdrawExcuse(person.id, date); if (r.ok) { onDone(t("Saved")); onClose(); } else setError(t(r.reason)); }}>{t("Remove excuse")}</Button>
              : <Button variant="outline" className="mt-2 w-full" onClick={() => setExcuse(true)}>{t("Excuse this day")}</Button>)}
          </div>
        )}
        {planBlock ? <p className="text-sm text-muted-foreground">{t(planBlock)}</p> : (
          <div className="space-y-2">
            <p className="text-sm font-semibold">{t("Plan this day")}</p>
            {types.filter((x) => !x.archived).length === 0 && <p className="text-sm text-muted-foreground">{t("Add shift times first.")}</p>}
            <div className="grid gap-2">
              {types.filter((x) => !x.archived).map((x) => (
                <Button key={x.id} variant={cell?.status === "shift" && cell.type_id === x.id ? "default" : "outline"} className="justify-between" onClick={() => set({ typeId: x.id })}>
                  <span>{x.name}</span><span className="text-xs opacity-80">{x.start}–{x.end}</span>
                </Button>
              ))}
              <Button variant={cell?.status === "off" ? "default" : "outline"} onClick={() => set("off")}>{t("Day off")}</Button>
              <Button variant="ghost" onClick={() => set("clear")}>{t("Nothing planned")}</Button>
            </div>
          </div>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
      {excuse && <ExcuseDialog staffId={person.id} name={person.full_name} date={date} onClose={() => setExcuse(false)} onDone={(m) => { onDone(m); onClose(); }} />}
    </Modal>
  );
}

function ShiftTimesDialog({ onClose, owner, types, onDone }: { onClose: () => void; owner: boolean; types: ShiftTypeRow[]; onDone: (m: string) => void }) {
  const { t } = useT();
  const { rosterPolicy, saveShiftType, saveRosterPolicy } = useStore();
  const [grace, setGrace] = useState(String(rosterPolicy.grace_min ?? DEFAULT_GRACE_MIN));
  const [tz, setTz] = useState(rosterPolicy.tz);
  const [fresh, setFresh] = useState({ name: "", start: "19:30", end: "07:30" });
  const [error, setError] = useState("");
  const save = (r: { ok: true } | { ok: false; reason: string }) => { if (r.ok) { setError(""); onDone(t("Saved")); } else setError(t(r.reason)); };
  return (
    <Modal onClose={onClose} title={t("Shift times")} label={t("Shift times")} size="md">
      <div className="space-y-5">
        <section className="space-y-2">
          <h3 className="font-semibold">{t("Rules")}</h3>
          <label className="block text-sm">{t("Grace time (minutes)")}
            <Input type="number" inputMode="numeric" min={0} max={120} disabled={!owner} value={grace} onChange={(e) => setGrace(e.target.value)} className="mt-1" />
          </label>
          <p className="text-xs text-muted-foreground">{t("Arriving within this time after the start is on time. The minutes are still recorded.")}</p>
          <label className="block text-sm">{t("Time zone")}
            <select disabled={!owner} className="mt-1 h-10 w-full rounded-md border bg-background px-2" value={tz} onChange={(e) => setTz(e.target.value)}>
              {(TIME_ZONES as readonly string[]).includes(tz) ? null : <option>{tz}</option>}
              {TIME_ZONES.map((z) => <option key={z}>{z}</option>)}
            </select>
          </label>
          {owner && <Button className="w-full" onClick={() => save(saveRosterPolicy({ grace_min: Number(grace), tz }))}>{t("Save rules")}</Button>}
        </section>

        <section className="space-y-2 border-t pt-3">
          <h3 className="font-semibold">{t("Shifts")}</h3>
          {types.length === 0 && <p className="text-sm text-muted-foreground">{t("No shift times yet")}</p>}
          {types.map((x) => <TypeRow key={x.id} row={x} owner={owner} onSave={(v) => save(saveShiftType({ id: x.id, ...v }))} />)}
          {owner && (
            <form className="space-y-2 rounded-xl border p-3" onSubmit={(e) => { e.preventDefault(); const r = saveShiftType(fresh); save(r); if (r.ok) setFresh({ name: "", start: "19:30", end: "07:30" }); }}>
              <p className="text-sm font-semibold">{t("Add a shift")}</p>
              <div className="flex flex-wrap gap-2">{PRESETS.map((p) => <button type="button" key={p.name} className="rounded-full border px-3 py-1 text-xs" onClick={() => setFresh(p)}>{t(p.name)} {p.start}–{p.end}</button>)}</div>
              <Input aria-label={t("Shift name")} placeholder={t("Shift name")} maxLength={30} value={fresh.name} onChange={(e) => setFresh({ ...fresh, name: e.target.value })} />
              <div className="flex items-center gap-2">
                <Input aria-label={t("Starts")} type="time" value={fresh.start} onChange={(e) => setFresh({ ...fresh, start: e.target.value })} />
                <span>→</span>
                <Input aria-label={t("Ends")} type="time" value={fresh.end} onChange={(e) => setFresh({ ...fresh, end: e.target.value })} />
              </div>
              <p className="text-xs text-muted-foreground">{t("An end time before the start means the next morning, for example 19:30 to 07:30.")}</p>
              <Button type="submit" className="w-full">{t("Add shift")}</Button>
            </form>
          )}
          {!owner && <p className="text-xs text-muted-foreground">{t("Only the owner can change shift times and rules.")}</p>}
        </section>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
    </Modal>
  );
}

function TypeRow({ row, owner, onSave }: { row: ShiftTypeRow; owner: boolean; onSave: (v: { name: string; start: string; end: string; archived?: boolean }) => void }) {
  const { t } = useT();
  const [v, setV] = useState({ name: row.name, start: row.start, end: row.end });
  const changed = v.name !== row.name || v.start !== row.start || v.end !== row.end;
  return (
    <div className={`space-y-2 rounded-xl border p-3 ${row.archived ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label={t("Shift name")} className="min-w-0 flex-1" disabled={!owner} maxLength={30} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
        <Input aria-label={t("Starts")} className="w-28" type="time" disabled={!owner} value={v.start} onChange={(e) => setV({ ...v, start: e.target.value })} />
        <Input aria-label={t("Ends")} className="w-28" type="time" disabled={!owner} value={v.end} onChange={(e) => setV({ ...v, end: e.target.value })} />
      </div>
      {owner && (
        <div className="flex gap-2">
          {changed && <Button size="sm" onClick={() => onSave(v)}>{t("Save")}</Button>}
          <Button size="sm" variant="ghost" onClick={() => onSave({ ...v, archived: !row.archived })}>{row.archived ? t("Use again") : t("Stop using")}</Button>
        </div>
      )}
      {changed && owner && <p className="text-xs text-muted-foreground">{t("Days already planned keep their old times.")}</p>}
    </div>
  );
}

function CopyWeekDialog({ week, onClose, onCopy }: { week: string; onClose: () => void; onCopy: (weeks: number) => void }) {
  const { t } = useT();
  const [weeks, setWeeks] = useState(4);
  return (
    <Modal onClose={onClose} title={t("Copy week")} label={t("Copy week")} size="sm">
      <div className="space-y-3">
        <p className="text-sm">{t("Repeat the week of")} {fmtDay(week)} {t("for the next")}:</p>
        <div className="flex gap-2" role="radiogroup" aria-label={t("Weeks")}>
          {[1, 2, 4, 8].map((n) => <button key={n} type="button" role="radio" aria-checked={weeks === n} onClick={() => setWeeks(n)} className={`h-11 flex-1 rounded-xl border text-sm font-semibold ${weeks === n ? "border-primary bg-primary text-primary-foreground" : ""}`}>{n} {t(n === 1 ? "week" : "weeks")}</button>)}
        </div>
        <p className="text-xs text-muted-foreground">{t("Days already planned and days in the past are left alone.")}</p>
        <Button className="w-full" onClick={() => onCopy(weeks)}>{t("Copy")}</Button>
      </div>
    </Modal>
  );
}
