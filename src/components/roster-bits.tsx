import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useRosterAlerts } from "@/lib/use-roster-alerts";
import type { RosterAlert } from "@/lib/roster-alerts";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { EXCUSE_REASONS, type Occurrence } from "@/lib/roster";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";

/** 19:30 in the store's time zone. */
export const fmtClock = (epoch: number, tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(epoch));
/** Thu 31 Dec, from a YYYY-MM-DD day. */
export const fmtDay = (date: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(`${date}T12:00:00Z`));

const TONE = {
  ok: "bg-emerald-100 text-emerald-800",
  warn: "bg-amber-100 text-amber-800",
  bad: "bg-red-100 text-red-800",
  muted: "bg-muted text-muted-foreground",
} as const;

/** What to say about one planned shift, and in which colour. */
export function occSummary(o: Occurrence, t: (s: string) => string): { text: string; tone: keyof typeof TONE } {
  const mins = (n: number) => `${n} ${t("min")}`;
  const early = o.earlyMin > 0 ? ` · ${t("Left")} ${mins(o.earlyMin)} ${t("early")}` : "";
  switch (o.status) {
    case "upcoming": return { text: t("Not started"), tone: "muted" };
    case "waiting": return { text: t("Expected now"), tone: "muted" };
    case "not_here": return { text: `${t("Not here yet")} · ${mins(o.lateMin)}`, tone: o.counts ? "bad" : "warn" };
    case "on_time": return { text: (o.lateMin > 0 ? `${t("On time")} (${mins(o.lateMin)} ${t("after start")})` : t("On time")) + early, tone: o.earlyMin > 0 ? "warn" : "ok" };
    case "late": return { text: `${t("Late")} ${mins(o.lateMin)}${early}`, tone: "warn" };
    case "absent": return { text: t("Did not come"), tone: "bad" };
    case "excused": return { text: t("Excused"), tone: "muted" };
  }
}

export function OccBadge({ o }: { o: Occurrence }) {
  const { t } = useT();
  const s = occSummary(o, t);
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[s.tone]}`}>{s.text}</span>;
}

/** Pick why a day does not count against someone. Only a supervisor or the owner gets here. */
export function ExcuseDialog({ staffId, name, date, onClose, onDone }: { staffId: string; name: string; date: string; onClose: () => void; onDone: (m: string) => void }) {
  const { t } = useT();
  const { excuseDay } = useStore();
  const [reason, setReason] = useState<string>(EXCUSE_REASONS[0]);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const save = () => {
    const r = excuseDay(staffId, date, note.trim() ? `${t(reason)}: ${note.trim()}` : t(reason));
    if (r.ok) { onDone(t("Excused")); onClose(); } else setError(t(r.reason));
  };
  return (
    <Modal onClose={onClose} title={t("Excuse this day")} label={t("Excuse this day")} size="sm" z={60}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <p className="text-sm">{name} · {fmtDay(date)}</p>
        <p className="text-xs text-muted-foreground">{t("An excused day is left out of the punctuality score. The reason stays on record.")}</p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("Reason")}>
          {EXCUSE_REASONS.map((r) => (
            <button type="button" key={r} role="radio" aria-checked={reason === r} onClick={() => setReason(r)}
              className={`rounded-full border px-3 py-1.5 text-sm ${reason === r ? "border-primary bg-primary text-primary-foreground" : "bg-background"}`}>{t(r)}</button>
          ))}
        </div>
        <Input aria-label={t("More details (optional)")} placeholder={t("More details (optional)")} maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="w-full">{t("Save excuse")}</Button>
      </form>
    </Modal>
  );
}

/** One sentence for a roster alert, for the manager's list (`who` is set) or for the person themselves (`who` empty). */
export function alertText(a: RosterAlert, who: string, tz: string, t: (s: string) => string): string {
  const name = who ? `${who} · ` : "";
  const shift = `${a.name} ${fmtClock(a.start, tz)}–${fmtClock(a.end, tz)}`;
  switch (a.kind) {
    case "not_here": return `${name}${shift} · ${who ? t("not here yet") : t("You are not here yet")}, ${a.minutes} ${t("min late")}`;
    case "should_have_ended": return `${name}${shift} · ${t("ended")} ${a.minutes} ${t("min ago")}, ${who ? t("still open") : t("close your shift or press Clock out")}`;
    case "absent": return `${name}${shift} · ${fmtDay(a.date)} · ${t("did not come")}`;
    case "late": return `${name}${shift} · ${fmtDay(a.date)} · ${t("late")} ${a.minutes} ${t("min")}`;
  }
}

/** A thin banner for the signed-in person when their own planned shift needs something from them. */
export function RosterNotice() {
  const { t } = useT();
  const { mine } = useRosterAlerts();
  const { rosterPolicy, activeShift } = useStore();
  const a = mine.find((x) => x.kind === "should_have_ended") ?? mine.find((x) => x.kind === "not_here");
  if (!a) return null;
  const ended = a.kind === "should_have_ended";
  return (
    <div role="status" className="bg-warning/15 text-foreground px-4 py-2 text-xs text-center font-semibold">
      {alertText(a, "", rosterPolicy.tz, t)}{" "}
      <Link to={ended && activeShift ? "/shift" : "/my-performance"} search={ended && activeShift ? undefined : ({ id: "", period: "month" } as never)} className="underline">{ended && activeShift ? t("Open Shift") : t("Open My stats")}</Link>
    </div>
  );
}
