import { gzip, constants } from "node:zlib";
import { promisify } from "node:util";
import { PACK_MIN_CHARS, type Packed } from "./sync-pack";

const gzipAsync = promisify(gzip);

/** gzip, then base64 (the framework carries text). Runs on the thread pool, so it never blocks other requests. */
export async function packText(text: string): Promise<string> {
  const buf = await gzipAsync(Buffer.from(text, "utf8"), { level: constants.Z_BEST_SPEED });
  return buf.toString("base64");
}

/** Whole views are packed once per etag; many phones ask for the same one after a restart. */
const packedViews = new Map<string, Promise<string>>();
const KEEP_VIEWS = 4;

async function packView(etag: string | null | undefined, text: string): Promise<string> {
  if (!etag) return packText(text);
  let hit = packedViews.get(etag);
  if (!hit) {
    hit = packText(text);
    packedViews.set(etag, hit);
    hit.catch(() => packedViews.delete(etag));
    while (packedViews.size > KEEP_VIEWS) packedViews.delete(packedViews.keys().next().value as string);
  }
  return hit;
}

type ViewAnswer = { payload?: string | null; delta?: string | null; etag?: string | null };

/**
 * Replace a big `payload` or `delta` in an answer with its packed form, for
 * devices that said they can unpack. Everything else passes through untouched.
 */
export async function packAnswer<R extends ViewAnswer>(res: R, wanted: boolean | undefined): Promise<R & { packed: Packed | null }> {
  if (!wanted) return { ...res, packed: null };
  if (typeof res.payload === "string" && res.payload.length > PACK_MIN_CHARS) {
    return { ...res, payload: null, packed: { kind: "payload", data: await packView(res.etag, res.payload) } };
  }
  if (typeof res.delta === "string" && res.delta.length > PACK_MIN_CHARS) {
    return { ...res, delta: null, packed: { kind: "delta", data: await packText(res.delta) } };
  }
  return { ...res, packed: null };
}
