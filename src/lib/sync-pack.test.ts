import test from "node:test";
import assert from "node:assert/strict";
import { PACK_MIN_CHARS, unpackText, unpackView } from "./sync-pack";
import { packAnswer, packText } from "./sync-pack.server";

const big = () => JSON.stringify({ orders: Array.from({ length: 30_000 }, (_, i) => ({ id: `O-${i}`, store_id: "s1", name: "Product \"quoted\" ünïcode", total: 1000 + i })) });

test("a packed text comes back exactly, including quotes and non-ASCII", async () => {
  const text = big();
  assert.ok(text.length > 1_000_000);
  const packed = await packText(text);
  assert.ok(packed.length < text.length / 5, "gzip should shrink repeated rows a lot");
  assert.equal(await unpackText(packed), text);
});

test("a big payload is packed when the device can unpack, and unpacks to the same view", async () => {
  const payload = big();
  const answer = await packAnswer({ ok: true, found: true, payload, delta: null, etag: "e1" }, true);
  assert.equal(answer.payload, null);
  assert.equal(answer.packed?.kind, "payload");
  const back = await unpackView(answer);
  assert.equal(back.payload, payload);
  assert.equal(back.packed, null);
});

test("a big change set is packed as a delta and unpacks into delta, not payload", async () => {
  const delta = big();
  const answer = await packAnswer({ ok: true, payload: null, delta, etag: "e2" }, true);
  assert.equal(answer.delta, null);
  const back = await unpackView(answer);
  assert.equal(back.delta, delta);
  assert.equal(back.payload, null);
});

test("devices that did not ask, and small answers, get plain text unchanged", async () => {
  const payload = big();
  const plain = await packAnswer({ payload, etag: "e3" }, false);
  assert.equal(plain.payload, payload);
  assert.equal(plain.packed, null);
  const small = await packAnswer({ payload: "x".repeat(PACK_MIN_CHARS - 1), etag: "e4" }, true);
  assert.equal(small.packed, null);
  assert.equal((await unpackView({ ok: true, notModified: true })).notModified, true);
});

test("the same view is packed once and shared by every phone that asks", async () => {
  const payload = big();
  const [a, b] = await Promise.all([packAnswer({ payload, etag: "same" }, true), packAnswer({ payload, etag: "same" }, true)]);
  assert.equal(a.packed?.data, b.packed?.data);
});
