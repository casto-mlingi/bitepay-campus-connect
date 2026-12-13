/**
 * Passwords and PINs never leave the server in plain text.
 *
 * Profiles sent to a device carry `h1:<sha256>` markers instead of the secret.
 * The device can still verify a PIN offline (approver PIN, wallet PIN, owner
 * PIN) by hashing what the person typed with the same profile-bound salt.
 * Older local copies may still hold plain values, so both forms are accepted.
 */
export const SECRET_FIELDS = ["password", "staff_pin", "wallet_pin", "default_password"] as const;
export type SecretField = typeof SECRET_FIELDS[number];
const PREFIX = "h1:";

export const isHashedSecret = (v: unknown): v is string => typeof v === "string" && v.startsWith(PREFIX);

export function hashSecret(profileId: string, field: SecretField, value: string): string {
  return PREFIX + sha256Hex(`bitepay:${profileId}:${field}:${value}`);
}

/** True when `input` is the secret stored for this profile field (hashed or legacy plain). */
export function secretMatches(stored: unknown, input: unknown, profileId: string, field: SecretField): boolean {
  if (typeof stored !== "string" || !stored || typeof input !== "string" || !input) return false;
  if (isHashedSecret(stored)) return hashSecret(profileId, field, input) === stored;
  return stored === input;
}

/** Replace every plain secret on a profile with its hash marker. */
export function redactProfileSecrets<T extends Record<string, unknown>>(profile: T): T {
  let out: Record<string, unknown> | null = null;
  for (const f of SECRET_FIELDS) {
    const v = profile[f];
    if (typeof v === "string" && v && !isHashedSecret(v)) {
      out ??= { ...profile };
      out[f] = hashSecret(String(profile.id), f, v);
    }
  }
  return (out ?? profile) as T;
}

/**
 * Server-side upload rule: a missing or hashed secret means "unchanged", so the
 * stored value is kept; a new plain value is a deliberate change and is stored hashed.
 */
export function mergeIncomingSecrets(existing: Record<string, unknown> | undefined, row: Record<string, unknown>): Record<string, unknown> {
  const next = { ...row };
  for (const f of SECRET_FIELDS) {
    const v = row[f];
    if (v === undefined || v === null || v === "" || isHashedSecret(v)) {
      if (existing && existing[f] !== undefined) next[f] = existing[f];
      else if (isHashedSecret(v)) next[f] = v;
      else delete next[f];
    } else if (typeof v === "string") {
      next[f] = hashSecret(String(row.id), f, v);
    }
  }
  return next;
}

// ---- Small synchronous SHA-256 (PIN checks run inside synchronous store actions) ----
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256Hex(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const bitLen = bytes.length * 8;
  const padded = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bitLen / 0x100000000));
  view.setUint32(padded.length - 4, bitLen >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  return Array.from(h, (x) => x.toString(16).padStart(8, "0")).join("");
}
