/**
 * Compressed snapshot downloads.
 *
 * The whole shop lives in one snapshot. Sent as plain text it passes ~7 MB and
 * the phone can no longer read the answer (the framework's reader runs out of
 * stack on one huge string), so a new phone, or any phone after the server
 * restarts, could not download its data at all. The server therefore sends
 * big answers as gzip text (a 13 MB snapshot becomes about 1 to 2 MB) and the
 * device unpacks it here. Devices that cannot unpack do not ask for it and keep
 * getting plain text, exactly as before.
 */
export type Packed = { kind: "payload" | "delta"; data: string };

/** Answers shorter than this are sent as they are. */
export const PACK_MIN_CHARS = 200_000;

/** This device can unpack gzip (all current phones and browsers; very old ones cannot). */
export const CAN_UNPACK = typeof DecompressionStream !== "undefined" && typeof Blob !== "undefined";

export async function unpackText(base64: string): Promise<string> {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return await new Response(stream).text();
}

/** Put the unpacked text back where the sync code expects it (`payload` or `delta`). */
export async function unpackView<R extends object>(res: R): Promise<R> {
  const packed = (res as { packed?: Packed | null }).packed;
  if (!packed) return res;
  const text = await unpackText(packed.data);
  return { ...res, packed: null, ...(packed.kind === "delta" ? { delta: text } : { payload: text }) };
}
