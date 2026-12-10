import type { HotelStay } from "./hotel";

/** Guest register rules: one guest is recognised by their ID number across every stay. */
export const idKey = (idNumber: string) => idNumber.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Shows only the last four characters, so lists and reports never carry a full ID number. */
export function maskId(idNumber: string): string {
  const k = idKey(idNumber);
  if (k.length <= 4) return "•".repeat(k.length);
  return `${"•".repeat(Math.min(8, k.length - 4))}${k.slice(-4)}`;
}

/** Registration reference printed for the guest: G + date + five characters unique to the stay. */
export function guestRef(stayId: string, at: number): string {
  const d = new Date(at);
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  return `G${ymd}-${stayId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 5).toUpperCase()}`;
}
export const refOf = (s: Pick<HotelStay, "id" | "created_at" | "reg_no">) => s.reg_no ?? guestRef(s.id, s.created_at);

export type GuestMatch = { visits: HotelStay[]; last: HotelStay | null; active: HotelStay | null };
/** Every earlier registration with the same ID number, newest first. Short numbers are never matched. */
export function guestMatch(stays: HotelStay[], idNumber: string): GuestMatch {
  const k = idKey(idNumber);
  if (k.length < 6) return { visits: [], last: null, active: null };
  const visits = stays.filter((s) => idKey(s.id_number) === k).sort((a, b) => b.check_in_at - a.check_in_at);
  return { visits, last: visits[0] ?? null, active: visits.find((s) => s.status === "checked_in") ?? null };
}

/** A guest already in a room is not registered a second time unless staff confirm it is on purpose. */
export function duplicateBlock(stays: HotelStay[], idNumber: string, confirmed = false): string | null {
  const { active } = guestMatch(stays, idNumber);
  return active && !confirmed ? `This guest is already checked in to Room ${active.room_no}` : null;
}

const dayStart = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

export type GuestRegisterStats = { guests: number; today: number; inHouse: number; returning: number; week: number; month: number };
export function guestRegisterStats(stays: HotelStay[], now = Date.now()): GuestRegisterStats {
  const perGuest = new Map<string, number>();
  for (const s of stays) { const k = idKey(s.id_number) || s.id; perGuest.set(k, (perGuest.get(k) ?? 0) + 1); }
  const today = dayStart(now);
  return {
    guests: perGuest.size,
    today: stays.filter((s) => s.check_in_at >= today).length,
    inHouse: stays.filter((s) => s.status === "checked_in").length,
    returning: [...perGuest.values()].filter((n) => n > 1).length,
    week: stays.filter((s) => s.check_in_at >= today - 6 * 86_400_000).length,
    month: stays.filter((s) => s.check_in_at >= today - 29 * 86_400_000).length,
  };
}

export type GuestPeriod = "today" | "week" | "month" | "all";
export type GuestRow = { stay: HotelStay; ref: string; visit: number };
/** Registration history, newest first, filtered by period and by name, phone, room, reference or ID number. */
export function guestRows(stays: HotelStay[], filter: { q?: string; period?: GuestPeriod }, now = Date.now()): GuestRow[] {
  const today = dayStart(now);
  const since = filter.period === "today" ? today : filter.period === "week" ? today - 6 * 86_400_000 : filter.period === "month" ? today - 29 * 86_400_000 : 0;
  const q = (filter.q ?? "").trim().toLowerCase();
  const qKey = idKey(q);
  const order = [...stays].sort((a, b) => a.check_in_at - b.check_in_at);
  const seen = new Map<string, number>();
  const rows: GuestRow[] = [];
  for (const s of order) {
    const k = idKey(s.id_number) || s.id;
    const visit = (seen.get(k) ?? 0) + 1; seen.set(k, visit);
    if (s.check_in_at < since) continue;
    const ref = refOf(s);
    if (q && !(s.guest_name.toLowerCase().includes(q) || s.phone.replace(/\s/g, "").includes(q.replace(/\s/g, "")) || s.room_no.toLowerCase() === q || ref.toLowerCase().includes(q) || (qKey.length >= 4 && idKey(s.id_number).includes(qKey)))) continue;
    rows.push({ stay: s, ref, visit });
  }
  return rows.reverse();
}
