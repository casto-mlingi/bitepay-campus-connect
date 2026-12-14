/**
 * gzip for text responses (pages, scripts, JSON sync data). Sync data is
 * repetitive JSON and shrinks ~8–10x, which matters most on slow mobile data.
 * Skips: clients that don't accept gzip, already-encoded or tiny bodies,
 * event streams, partial content, and non-text types (images are compressed already).
 */
const COMPRESSIBLE = /^(text\/(html|css|plain|javascript)|application\/(json|javascript|x-ndjson|manifest\+json|xml)|image\/svg\+xml)/i;
const MIN_BYTES = 1024;

export function shouldCompress(request: Request, response: Response): boolean {
  if (!response.body || response.status === 204 || response.status === 206 || response.status === 304) return false;
  if (request.method === "HEAD") return false;
  if (!/\bgzip\b/i.test(request.headers.get("accept-encoding") ?? "")) return false;
  if (response.headers.has("content-encoding")) return false;
  const type = response.headers.get("content-type") ?? "";
  if (!COMPRESSIBLE.test(type) || /event-stream/i.test(type)) return false;
  const length = Number(response.headers.get("content-length") ?? NaN);
  if (Number.isFinite(length) && length < MIN_BYTES) return false;
  return typeof CompressionStream !== "undefined";
}

export function compressResponse(request: Request, response: Response): Response {
  if (!shouldCompress(request, response)) return response;
  const headers = new Headers(response.headers);
  headers.set("content-encoding", "gzip");
  headers.delete("content-length");
  const vary = headers.get("vary");
  if (!vary) headers.set("vary", "Accept-Encoding");
  else if (!/accept-encoding/i.test(vary)) headers.set("vary", `${vary}, Accept-Encoding`);
  return new Response(response.body!.pipeThrough(new CompressionStream("gzip")), {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
