import { useMemo, useState } from "react";
import { LogIn, LogOut } from "lucide-react";
import { useStore, type Profile, type ClockRow, type CellRow, type ExcuseRow } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { trueNow, clockOffsetMs, CLOCK_SKEW_WARN_MS } from "@/lib/server-clock";
import { occurrences, punctuality, rosterBlock, MIN_SHIFTS_FOR_SCORE, type Occurrence } from "@/lib/roster";
import { Button } from "@/components/ui/button";
import { ExcuseDialog, fmtClock, fmtDay, OccBadge } from "@/components/roster-bits";

const DAY = 86_400_000;
const BAND = {
  good: { text: "Good", cls: "bg-emerald-100 text-emerald-800" },
  fair: { text: "Fair", cls: "bg-amber-100 text-amber-800" },
  low: { text: "Needs attention", cls: "bg-red-100 text-red-800" },
  none: { text: "Not enough shifts yet", cls: "bg-muted text-muted-foreground" },
} as const;

/** The last `days` days of one person's planned shifts, newest first, with the score over the finished ones. */
export function usePunctuality(personId: string, days = 30) {
  const { store, roster, shifts, rosterPolicy } = useStore();
  return useMemo(() => {
    if (!store) return { occs: [] as Occurrence[], summary: punctuality([]) };
    const now = trueNow();
    const data = {
      cells: roster.filter((r): r is CellRow => r.kind === "cell"), excuses: roster.filter((r): r is ExcuseRow => r.kind === "excuse"),
      clocks: roster.filter((r): r is ClockRow => r.kind === "clock"), shifts,
    };
    const occs = occurrences(personId, store.id, now - days * DAY, now + DAY, now, data, rosterPolicy.tz).reverse();
    return { occs, summary: punctuality(occs) };
  }, [store, roster, shifts, rosterPolicy.tz, personId, days]);
}

/** Punctuality of one person: score, counts and the recent shifts. Supervisors and the owner can excuse a day. */
export function PunctualityBlock({ person, role, title }: { person: Profile; role: string; title?: string }) {
  const { t } = useT();
  const { currentUser, hasStaffRole, rosterPolicy } = useStore();
  const { occs, summary: s } = usePunctuality(person.id);
  const [excuse, setExcuse] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  if (!currentUser) return null;
  const actor = { id: currentUser.id, role: hasStaffRole("owner") ? "owner" : hasStaffRole("supervisor") ? "supervisor" : "other" };
  const mayExcuse = !rosterBlock(actor, { id: person.id, role }, "excuse");
  const band = BAND[s.band];
  const stat = (label: string, value: string) => <div className="rounded-xl border p-2"><dd className="text-lg font-bold tabular-nums">{value}</dd><dt className="text-xs text-muted-foreground">{label}</dt></div>;
  const recent = occs.filter((o) => o.status !== "upcoming").slice(0, 8);
  return (
    <section className="space-y-2 border-t pt-3" aria-label={title ?? t("Punctuality")}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">{title ?? t("Punctuality")} <span className="text-xs font-normal text-muted-foreground">· {t("last 30 days")}</span></h3>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${band.cls}`}>{s.score !== null ? `${s.score} · ` : ""}{t(band.text)}</span>
      </div>
      {s.planned === 0 && occs.length === 0 ? <p className="text-sm text-muted-foreground">{t("No planned shifts in the last 30 days.")}</p> : (
        <>
          {s.band === "none" && <p className="text-xs text-muted-foreground">{t("A score appears after")} {MIN_SHIFTS_FOR_SCORE} {t("finished shifts.")}</p>}
          <dl className="grid grid-cols-3 gap-2">
            {stat(t("Planned"), String(s.planned))}
            {stat(t("On time"), String(s.onTime))}
            {stat(s.late ? `${t("Late")} · ${s.lateMinutes} ${t("min")}` : t("Late"), String(s.late))}
            {stat(t("Did not come"), String(s.absent))}
            {stat(t("Left early"), String(s.early))}
            {stat(t("Excused"), String(s.excused))}
          </dl>
          <ul className="divide-y text-sm">
            {recent.map((o) => (
              <li key={o.date} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span className="min-w-0"><span className="font-medium">{fmtDay(o.date)}</span> <span className="text-xs text-muted-foreground">{o.name} {fmtClock(o.start, rosterPolicy.tz)}–{fmtClock(o.end, rosterPolicy.tz)}{o.arrived ? ` · ${t("arrived")} ${fmtClock(o.arrived, rosterPolicy.tz)}` : ""}</span>
                  {o.excuse && <span className="block text-xs text-muted-foreground">{o.excuse.reason} · {o.excuse.by}</span>}</span>
                <span className="flex items-center gap-2">
                  <OccBadge o={o} />
                  {mayExcuse && !o.excuse && (o.status === "late" || o.status === "absent") && <Button size="sm" variant="outline" onClick={() => setExcuse(o.date)}>{t("Excuse")}</Button>}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">{t("How is this worked out?")}</summary>
        <p className="mt-1">{t("Every finished shift starts at 100 points. Late loses 1 point for each minute, up to 50. Not coming is 0. Leaving early loses 1 point for each minute, up to 30. Excused days are left out. Arriving within")} {rosterPolicy.grace_min} {t("minutes of the start counts as on time. It is a guide for the owner, not a verdict.")}</p>
      </details>
      {msg && <p role="status" className="text-sm">{msg}</p>}
      {excuse && <ExcuseDialog staffId={person.id} name={person.full_name} date={excuse} onClose={() => setExcuse(null)} onDone={setMsg} />}
    </section>
  );
}

/** My own day: the planned shift, Clock in / Clock out, and my punctuality. */
export function MyDay() {
  const { t } = useT();
  const { currentUser, store, roster, shifts, rosterPolicy, clockPress, can } = useStore();
  const [msg, setMsg] = useState("");
  const now = trueNow();
  const mine = useMemo(() => {
    if (!currentUser || !store) return null;
    const data = {
      cells: roster.filter((r): r is CellRow => r.kind === "cell"), excuses: roster.filter((r): r is ExcuseRow => r.kind === "excuse"),
      clocks: roster.filter((r): r is ClockRow => r.kind === "clock"), shifts,
    };
    return occurrences(currentUser.id, store.id, now - DAY, now + 7 * DAY, now, data, rosterPolicy.tz).find((o) => o.end > now) ?? null;
  }, [currentUser, store, roster, shifts, rosterPolicy.tz, now]);
  const last = useMemo(() => roster.filter((r): r is ClockRow => r.kind === "clock" && r.staff_id === currentUser?.id).sort((a, b) => b.at - a.at)[0], [roster, currentUser?.id]);
  if (!currentUser || !store || currentUser.role !== "staff") return null;
  const skew = clockOffsetMs();
  const press = (dir: "in" | "out") => { const r = clockPress(dir); setMsg(r.ok ? (dir === "in" ? t("Clocked in") : t("Clocked out")) : t(r.reason)); };
  const role = currentUser.memberships?.find((m) => m.store_id === store.id)?.staff_role ?? currentUser.staff_role ?? "cashier";
  return (
    <section aria-label={t("My day")} className="mb-6 space-y-3 rounded-2xl border p-4">
      <h2 className="text-lg font-bold">{t("My day")}</h2>
      {mine ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/60 p-3">
          <div><p className="font-semibold">{fmtDay(mine.date)} · {mine.name}</p><p className="text-sm text-muted-foreground">{fmtClock(mine.start, rosterPolicy.tz)} – {fmtClock(mine.end, rosterPolicy.tz)}</p></div>
          <OccBadge o={mine} />
        </div>
      ) : <p className="text-sm text-muted-foreground">{t("No shift planned for you in the coming days.")}</p>}
      <div className="flex gap-2">
        <Button className="h-12 flex-1 rounded-xl" onClick={() => press("in")}><LogIn className="mr-2 h-4 w-4" /> {t("Clock in")}</Button>
        <Button variant="outline" className="h-12 flex-1 rounded-xl" onClick={() => press("out")}><LogOut className="mr-2 h-4 w-4" /> {t("Clock out")}</Button>
      </div>
      {can("shift.manage") && <p className="text-xs text-muted-foreground">{t("Opening your shift on the Shift page also counts as arriving.")}</p>}
      {last && <p className="text-xs text-muted-foreground">{t("Last press")}: {last.dir === "in" ? t("Clock in") : t("Clock out")} {fmtDay(new Intl.DateTimeFormat("en-CA", { timeZone: rosterPolicy.tz }).format(new Date(last.at)))} {fmtClock(last.at, rosterPolicy.tz)}</p>}
      {Math.abs(skew) > CLOCK_SKEW_WARN_MS && <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">{t("This phone's clock is")} {Math.round(Math.abs(skew) / 60_000)} {t("minutes")} {skew > 0 ? t("behind") : t("ahead")}. {t("BytePay uses the server's time for clock-ins and shifts.")}</p>}
      {msg && <p role="status" className="text-sm font-medium">{msg}</p>}
      <PunctualityBlock person={currentUser} role={role} title={t("My punctuality")} />
    </section>
  );
}
