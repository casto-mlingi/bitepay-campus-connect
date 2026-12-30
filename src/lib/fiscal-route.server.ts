/**
 * Shared front door of the two public bridge routes (/api/public/fiscal/pull and /result):
 * who is asking, how often, and how big a body may be. The pairing key is the only credential.
 * Replies tell a bridge nothing about other machines, stores or sales.
 */
import { makeLimiter } from "./tracking";
import { normalizeBridgeKey } from "./fiscal";

const perIp = makeLimiter(600, 60_000);
const badPerIp = makeLimiter(20, 60_000);   // wrong keys: someone is guessing
const perKey = makeLimiter(180, 60_000);    // a bridge asks every 3-10 seconds

const MAX_BODY = 20_000;

const clientIp = (r: Request) => (r.headers.get("x-forwarded-for")?.split(",")[0] ?? r.headers.get("x-real-ip") ?? "unknown").trim();
const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra } });

/** The key from "Authorization: Bearer KEY" or "x-bridge-key: KEY". */
export function bridgeKeyOf(request: Request): string | null {
  const auth = request.headers.get("authorization") ?? "";
  const raw = /^bearer\s+(.+)$/i.exec(auth)?.[1] ?? request.headers.get("x-bridge-key");
  return normalizeBridgeKey(raw);
}

export async function bridgeFront(request: Request, work: (key: string, body: unknown) => Promise<{ status: number; body: unknown }>): Promise<Response> {
  const now = Date.now();
  const ip = clientIp(request);
  if (!perIp.allow(ip, now)) return json(429, { ok: false, error: "Too many requests" }, { "Retry-After": "60" });
  const key = bridgeKeyOf(request);
  if (!key) { if (!badPerIp.allow(ip, now)) return json(429, { ok: false, error: "Too many requests" }, { "Retry-After": "60" }); return json(401, { ok: false, error: "Unknown key" }); }
  if (!perKey.allow(key, now)) return json(429, { ok: false, error: "Too many requests" }, { "Retry-After": "30" });

  let body: unknown = {};
  const text = await request.text();
  if (text.length > MAX_BODY) return json(413, { ok: false, error: "Too large" });
  if (text.trim()) { try { body = JSON.parse(text); } catch { return json(400, { ok: false, error: "Bad JSON" }); } }
  try {
    const r = await work(key, body);
    if (r.status === 401 && !badPerIp.allow(ip, now)) return json(429, { ok: false, error: "Too many requests" }, { "Retry-After": "60" });
    return json(r.status, r.body);
  } catch (e) {
    console.error("Fiscal bridge call failed:", e instanceof Error ? e.message : e);
    return json(500, { ok: false, error: "Server error" });
  }
}
