import { test } from "node:test";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { compressResponse } from "./http-compression";

const big = JSON.stringify({ products: Array.from({ length: 2000 }, (_, i) => ({ id: "p" + i, store_id: "a1", name: "Item " + i, price: 1000 })) });
const req = (enc = "gzip, deflate, br") => new Request("https://x.test/_serverFn/sync", { headers: { "accept-encoding": enc } });
const res = (body: string, type = "application/json", extra: Record<string, string> = {}) => new Response(body, { headers: { "content-type": type, ...extra } });

test("sync JSON is gzipped and decodes to the same bytes", async () => {
  const out = compressResponse(req(), res(big));
  assert.equal(out.headers.get("content-encoding"), "gzip");
  assert.match(out.headers.get("vary") ?? "", /Accept-Encoding/);
  const zipped = Buffer.from(await out.arrayBuffer());
  assert.equal(gunzipSync(zipped).toString(), big);
  assert.ok(zipped.length * 8 < big.length, `shrinks a lot (${big.length} -> ${zipped.length})`);
});

test("left alone: no gzip support, already encoded, tiny, images, event streams", () => {
  const same = (r: Response, q = req()) => assert.equal(compressResponse(q, r), r);
  same(res(big), req("identity"));
  same(res(big, "application/json", { "content-encoding": "br" }));
  same(res("{}", "application/json", { "content-length": "2" }));
  same(res(big, "image/png"));
  same(res(big, "text/event-stream"));
  same(new Response(null, { status: 304 }));
});
