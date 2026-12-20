import { createFileRoute } from "@tanstack/react-router";
import { makeLimiter, normalizeTrackingCode } from "@/lib/tracking";

// A rider's phone (Traccar Client app) or a vehicle tracker posts its position here. The tracking
// code in the request is the only credential; it is checked against a hash, and positions are kept
// only while that rider has an order on the road (see lib/tracking.ts). The reply is always short
// and tells a phone nothing about orders, riders or other devices.
const perIp = makeLimiter(1500, 60_000);   // many phones can share one mobile-network address
const badPerIp = makeLimiter(20, 60_000);  // wrong codes: someone is guessing
const perCode = makeLimiter(240, 60_000);  // a buffering phone may send a burst after a tunnel

const MAX_BODY = 20_000;

function clientIp(request: Request): string {
  return (request.headers.get("x-forwarded-for")?.split(",")[0] ?? request.headers.get("x-real-ip") ?? "unknown").trim();
}

async function handle(request: Request): Promise<Response> {
  const now = Date.now();
  const ip = clientIp(request);
  if (!perIp.allow(ip, now)) return new Response("Too many requests", { status: 429, headers: { "Retry-After": "60" } });

  const url = new URL(request.url);
  const params: Record<string, string> = Object.fromEntries(url.searchParams);
  let json: unknown;
  if (request.method === "POST") {
    const text = await request.text();
    if (text.length > MAX_BODY) return new Response("Too large", { status: 413 });
    if (text.trim()) {
      const type = request.headers.get("content-type") ?? "";
      if (type.includes("json") || text.trimStart().startsWith("{")) {
        try { json = JSON.parse(text); } catch { return new Response("Bad request", { status: 400 }); }
      } else {
        for (const [k, v] of new URLSearchParams(text)) params[k] ??= v;
      }
    }
  }

  const { receivePing } = await import("@/lib/tracking.server");
  const { getSql } = await import("@/lib/db.server");
  // Limit per code before any database work, so one stuck phone cannot flood the server.
  const code = normalizeTrackingCode(params.id ?? params.deviceid ?? params.device_id ?? (json as { device_id?: unknown } | undefined)?.device_id ?? (json as { id?: unknown } | undefined)?.id);
  if (code && !perCode.allow(code, now)) return new Response("Too many requests", { status: 429, headers: { "Retry-After": "30" } });
  try {
    const r = await receivePing(getSql(), { params, json, now });
    if (r.status === 401 && !badPerIp.allow(ip, now)) return new Response("Too many requests", { status: 429, headers: { "Retry-After": "60" } });
    return new Response(r.body, { status: r.status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("Tracking ping failed:", e instanceof Error ? e.message : e);
    return new Response("Server error", { status: 500 });
  }
}

export const Route = createFileRoute("/api/public/tracking")({
  server: {
    handlers: {
      GET: ({ request }) => handle(request),
      POST: ({ request }) => handle(request),
    },
  },
});
