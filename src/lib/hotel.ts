import type { StaffRole } from "./staff-rules";
import type { BusinessType } from "./business-rules";

/** Hotel and restaurant service rules. Restaurants have tables only; hotels have rooms and tables. */
export type RoomStatus = "available" | "occupied" | "cleaning" | "maintenance";
export type HotelRoom = { id: string; store_id: string; room_no: string; room_type: string; nightly_rate: number; status: RoomStatus; updated_at: number; created_at: number };
export type IdType = "nida" | "passport" | "driving" | "voter" | "other";
export type FolioCharge = { id: string; label: string; amount: number; at: number; by_name?: string };
export type FolioPayment = { id: string; amount: number; tender: "cash" | "mobile"; reference?: string; at: number; by_name?: string };
export type HotelStay = {
  id: string; store_id: string; room_id: string; room_no: string;
  guest_name: string; phone: string; id_type: IdType; id_number: string;
  email?: string; occupation?: string; nationality?: string;
  guests: number; nightly_rate: number;
  check_in_at: number; expected_check_out_at: number;
  status: "checked_in" | "checked_out";
  self_registered?: boolean;
  charges: FolioCharge[]; payments: FolioPayment[];
  checked_out_at?: number; checked_out_by?: string;
  late_checkout_until?: number;
  created_at: number; updated_at: number;
};
export type BuffetRate = { id: string; store_id: string; name: string; price: number; season?: string; active: boolean; created_at: number; updated_at: number };
export type MembershipPackage = { id: string; store_id: string; name: string; price: number; validity_days: number; discount_percent: number; perks?: string; active: boolean; created_at: number; updated_at: number };
export type Member = { id: string; store_id: string; full_name: string; phone: string; id_number?: string; package_id: string; starts_at: number; expires_at: number; paid_amount: number; created_at: number; updated_at: number };

export const DAY = 86_400_000;

export const hasRooms = (type?: BusinessType) => type === "hotel";
export const hasBuffet = (type?: BusinessType) => type === "hotel" || type === "restaurant";

/** Nights billed: at least one, counted from check-in to the later of now or planned departure. */
export function nightsFor(stay: Pick<HotelStay, "check_in_at" | "expected_check_out_at">, until = Date.now()): number {
  const end = Math.max(stay.expected_check_out_at, until);
  return Math.max(1, Math.ceil((end - stay.check_in_at - 2 * 3_600_000) / DAY));
}

export function folio(stay: HotelStay, until = Date.now()) {
  const nights = nightsFor(stay, stay.checked_out_at ?? until);
  const room = nights * stay.nightly_rate;
  const extras = stay.charges.reduce((s, c) => s + c.amount, 0);
  const paid = stay.payments.reduce((s, p) => s + p.amount, 0);
  return { nights, room, extras, total: room + extras, paid, balance: room + extras - paid };
}

/** Only cashiers, supervisors and owners may check a guest out; guests and waiters never can. */
export function canCheckOut(role?: StaffRole) { return role === "cashier" || role === "supervisor" || role === "owner"; }
export function canManageHotel(role?: StaffRole) { return role === "supervisor" || role === "owner"; }

/** Check-out needs a settled folio unless a supervisor/owner overrides. */
export function checkOutBlock(stay: HotelStay, role: StaffRole | undefined, override = false, now = Date.now()): string | null {
  if (!canCheckOut(role)) return "Only the cashier or a supervisor can check guests out";
  if (stay.status !== "checked_in") return "Guest is already checked out";
  const { balance } = folio(stay, now);
  if (balance > 0 && !(override && canManageHotel(role))) return "Settle the balance before check-out";
  return null;
}

export function validateRegistration(input: { guest_name: string; phone: string; id_number: string; room_id: string; nights: number; email?: string }): string | null {
  if (input.guest_name.trim().length < 3) return "Enter the guest's full name";
  if (!/^\+?\d[\d\s-]{7,16}\d$/.test(input.phone.trim())) return "Enter a valid phone number";
  if (input.id_number.trim().length < 4) return "Enter the ID or passport number";
  if (!input.room_id) return "Choose a room";
  if (!Number.isFinite(input.nights) || input.nights < 1) return "Stay must be at least one night";
  if (input.email && input.email.trim() && !/^\S+@\S+\.\S+$/.test(input.email.trim())) return "Enter a valid email";
  return null;
}

export type Departure = { stay: HotelStay; balance: number; overdue: boolean };
/** Guests due out today (or overdue), sorted by planned time. */
export function departuresDue(stays: HotelStay[], now = Date.now()): Departure[] {
  const end = new Date(now); end.setHours(23, 59, 59, 999);
  return stays
    .filter((s) => s.status === "checked_in" && s.expected_check_out_at <= end.getTime())
    .map((s) => ({ stay: s, balance: folio(s, now).balance, overdue: s.expected_check_out_at < now && !(s.late_checkout_until && s.late_checkout_until > now) }))
    .sort((a, b) => a.stay.expected_check_out_at - b.stay.expected_check_out_at);
}

export function buffetTotal(rate: number, guests: number) { return Math.max(0, Math.round(rate)) * Math.max(0, Math.floor(guests)); }

export function activeMembership(members: Member[], phone: string, now = Date.now()): Member | null {
  const key = phone.replace(/\D/g, "").replace(/^0/, "255");
  if (key.length < 9) return null;
  return members.filter((m) => m.phone.replace(/\D/g, "").replace(/^0/, "255") === key && m.expires_at > now).sort((a, b) => b.expires_at - a.expires_at)[0] ?? null;
}

/** Pulls a likely name and ID number out of OCR text from a NIDA card, passport or licence. */
export function parseIdText(text: string): { name?: string; id_number?: string; id_type?: IdType } {
  const t = text.toUpperCase();
  const nida = t.replace(/[^\d-]/g, " ").match(/\b\d{8}-?\d{5}-?\d{5}-?\d{2}\b/);
  if (nida) return { id_number: nida[0].replace(/-/g, ""), id_type: "nida", ...nameFrom(t) };
  const mrz = t.match(/P<([A-Z]{3})([A-Z<]+)/);
  const passNo = t.match(/\b[A-Z]{1,2}\d{6,8}\b/);
  if (mrz) {
    const parts = (mrz[2] ?? "").split("<<");
    const name = [parts[1]?.replace(/</g, " ").trim(), parts[0]?.replace(/</g, " ").trim()].filter(Boolean).join(" ");
    return { name: titleCase(name), id_type: "passport", ...(passNo ? { id_number: passNo[0] } : {}) };
  }
  if (passNo) return { id_number: passNo[0], id_type: "passport", ...nameFrom(t) };
  const long = t.match(/\b\d{9,20}\b/);
  return long ? { id_number: long[0], id_type: "other", ...nameFrom(t) } : nameFrom(t);
}
function nameFrom(t: string): { name?: string } {
  const m = t.match(/(?:NAME|JINA)[^A-Z]*([A-Z]{2,}(?:\s+[A-Z]{2,}){1,3})/);
  return m?.[1] ? { name: titleCase(m[1]) } : {};
}
function titleCase(s: string) { return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\s+/g, " ").trim(); }
