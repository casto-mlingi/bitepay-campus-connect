import type { StaffRole } from "./staff-rules";
import type { BusinessType } from "./business-rules";

/** Hotel and restaurant service rules. Restaurants have tables only; hotels have rooms and tables. */
export type RoomStatus = "available" | "occupied" | "cleaning" | "maintenance";
export type HotelRoom = { id: string; store_id: string; room_no: string; room_type: string; building?: string; nightly_rate: number; status: RoomStatus; updated_at: number; created_at: number };
export type IdType = "nida" | "passport" | "driving" | "voter" | "other";
export type FolioCharge = { id: string; label: string; amount: number; at: number; by_name?: string; /** Room-service order this charge came from. */ order_id?: string };
export type FolioPayment = { id: string; amount: number; tender: "cash" | "mobile"; reference?: string; at: number; by_name?: string };
export type HotelStay = {
  id: string; store_id: string; room_id: string; room_no: string; building?: string;
  guest_name: string; phone: string; id_type: IdType; id_number: string;
  email?: string; occupation?: string; nationality?: string;
  /** Read from the guest's ID card and confirmed by staff. Dates are YYYY-MM-DD. */
  given_names?: string; last_name?: string; dob?: string; sex?: "M" | "F"; id_expiry?: string;
  /** From the scanned document, only where it carries them: issue date, issuing country code, address, and document-specific details such as passport type or home ward. */
  id_issue?: string; id_country?: string; residence?: string; id_details?: Record<string, string>;
  /** Registration reference given to the guest, who registered them, and when the guest agreed to their ID details being kept. */
  reg_no?: string; registered_by?: string; consent_at?: number;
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

/** Rooms without a building name are grouped under this label. */
export const DEFAULT_BUILDING = "Main building";
export const buildingOf = (room?: Pick<HotelRoom, "building"> | null) => room?.building?.trim() || DEFAULT_BUILDING;

/**
 * Nights billed: the nights booked, plus one more for each day the guest stays past
 * check-out time. Two hours of grace apply, or longer when a supervisor allowed a late check-out.
 */
export function nightsFor(stay: Pick<HotelStay, "check_in_at" | "expected_check_out_at"> & { late_checkout_until?: number }, until = Date.now()): number {
  const planned = Math.max(1, Math.round((stay.expected_check_out_at - stay.check_in_at) / DAY));
  const grace = Math.max(stay.expected_check_out_at + 2 * 3_600_000, stay.late_checkout_until ?? 0);
  return planned + (until > grace ? Math.ceil((until - grace) / DAY) : 0);
}

/** Planned departure: 11:00 on the morning after the last booked night. */
export function plannedCheckOut(checkInAt: number, nights: number): number {
  const d = new Date(checkInAt + Math.max(1, Math.floor(nights)) * DAY); d.setHours(11, 0, 0, 0);
  return d.getTime();
}

/** Staff may back-date an arrival by up to 30 days, never post-date it. */
export function checkInTime(requested: number | undefined, now = Date.now()): number {
  if (requested == null || !Number.isFinite(requested)) return now;
  return Math.min(now, Math.max(now - 30 * DAY, requested));
}

export function folio(stay: HotelStay, until = Date.now()) {
  const nights = nightsFor(stay, stay.checked_out_at ?? until);
  const room = nights * stay.nightly_rate;
  const extras = stay.charges.reduce((s, c) => s + c.amount, 0);
  const paid = stay.payments.reduce((s, p) => s + p.amount, 0);
  return { nights, room, extras, total: room + extras, paid, balance: room + extras - paid };
}

export type BookingStatus = "paid" | "part" | "unpaid";
/** Paid when nothing is owed, part-paid when some money came in, otherwise not yet paid. */
export function bookingStatus(stay: HotelStay, until = Date.now()): BookingStatus {
  const f = folio(stay, until);
  return f.balance <= 0 ? "paid" : f.paid > 0 ? "part" : "unpaid";
}
/** How many of the billed nights the money received so far covers. */
export function nightsCovered(stay: HotelStay, until = Date.now()): number {
  const f = folio(stay, until);
  return stay.nightly_rate > 0 ? Math.min(f.nights, Math.floor(f.paid / stay.nightly_rate)) : f.nights;
}

/** A room payment first clears unpaid room-service bills (oldest first); the rest pays for the room itself. */
export function allocateFolioPayment(amount: number, open: { id: string; outstanding: number }[]): { orders: { id: string; amount: number }[]; room: number } {
  let left = Math.max(0, Math.round(amount));
  const orders: { id: string; amount: number }[] = [];
  for (const o of open) {
    const pay = Math.min(left, Math.max(0, Math.round(o.outstanding)));
    if (pay > 0) { orders.push({ id: o.id, amount: pay }); left -= pay; }
  }
  return { orders, room: left };
}

export type BuildingStat = { building: string; rooms: number; occupied: number; occupancy: number; stays: number; guests: number; nights: number; billed: number; collected: number };
/** Compares buildings: rooms in use now, and guests, nights and money for stays that began on or after `since`. */
export function buildingStats(rooms: HotelRoom[], stays: HotelStay[], since = 0, now = Date.now()): BuildingStat[] {
  const map = new Map<string, BuildingStat>();
  const row = (name: string) => { let r = map.get(name); if (!r) { r = { building: name, rooms: 0, occupied: 0, occupancy: 0, stays: 0, guests: 0, nights: 0, billed: 0, collected: 0 }; map.set(name, r); } return r; };
  for (const r of rooms) { const b = row(buildingOf(r)); b.rooms += 1; if (r.status === "occupied") b.occupied += 1; }
  for (const s of stays) {
    if (s.check_in_at < since) continue;
    const b = row(s.building?.trim() || buildingOf(rooms.find((r) => r.id === s.room_id)));
    const f = folio(s, now);
    b.stays += 1; b.guests += s.guests; b.nights += f.nights; b.billed += f.total; b.collected += f.paid;
  }
  for (const b of map.values()) b.occupancy = b.rooms ? Math.round((b.occupied / b.rooms) * 100) : 0;
  return [...map.values()].sort((a, z) => z.collected - a.collected || z.stays - a.stays || a.building.localeCompare(z.building));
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
