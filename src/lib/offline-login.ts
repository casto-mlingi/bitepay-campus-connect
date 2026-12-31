// Lets someone who has signed in online on this device sign in again without internet.
/** Same length as the server's sign-in key (30 days), which is renewed every time the app opens online. */
export const OFFLINE_LOGIN_DAYS = 30;
const DAYS = OFFLINE_LOGIN_DAYS;
const key = (phone: string) => `offline-login:${phone.trim()}`;
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((n) => n.toString(16).padStart(2, "0")).join("");

async function derive(password: string, salt: string) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 210_000 }, base, 256));
}

/** Call after a successful online sign-in. Only a salted hash is kept. */
export async function rememberLogin(phone: string, password: string, userId: string) {
  try {
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    localStorage.setItem(key(phone), JSON.stringify({ salt, hash: await derive(password, salt), userId, at: Date.now() }));
  } catch { /* offline sign-in is then unavailable */ }
}

/** True when this phone can still open this account without internet (signed in online here within the last 30 days). */
export function hasOfflineLogin(phone: string): boolean {
  try {
    const s = JSON.parse(localStorage.getItem(key(phone)) ?? "null") as { at: number } | null;
    return !!s && Date.now() - s.at <= DAYS * 86_400_000;
  } catch { return false; }
}

export const forgetLogin = (phone: string) => { try { localStorage.removeItem(key(phone)); } catch { /* nothing stored */ } };

export async function offlineLogin(phone: string, password: string): Promise<string | null> {
  try {
    const s = JSON.parse(localStorage.getItem(key(phone)) ?? "null") as { salt: string; hash: string; userId: string; at: number } | null;
    if (!s || Date.now() - s.at > DAYS * 86_400_000) return null;
    return (await derive(password, s.salt)) === s.hash ? s.userId : null;
  } catch { return null; }
}
