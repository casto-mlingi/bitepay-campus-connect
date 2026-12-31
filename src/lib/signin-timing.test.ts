import test from "node:test";
import assert from "node:assert/strict";
import { withinTime, SignInTimeout, SIGNIN_SERVER_WAIT_MS, FIRST_SIGNIN_SERVER_WAIT_MS, readSignInTimings, recordSignIn } from "./signin-timing";

test("a quick answer comes through unchanged", async () => {
  assert.equal(await withinTime(Promise.resolve("ok"), 1000), "ok");
});

test("a server that never answers ends in a SignInTimeout instead of waiting for the network", async () => {
  const never = new Promise<string>(() => {});
  await assert.rejects(withinTime(never, 20), (e: unknown) => e instanceof SignInTimeout && /did not answer/.test((e as Error).message));
});

test("a real failure is passed on as it is, not turned into a timeout", async () => {
  await assert.rejects(withinTime(Promise.reject(new Error("boom")), 1000), /boom/);
});

test("a phone that has signed in before waits less than a brand new one", () => {
  assert.ok(SIGNIN_SERVER_WAIT_MS < FIRST_SIGNIN_SERVER_WAIT_MS);
  assert.equal(SIGNIN_SERVER_WAIT_MS, 10_000);
});

test("timings are kept newest first, at most 10, and storage trouble never throws", () => {
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };
  for (let i = 0; i < 12; i++) recordSignIn({ at: i, route: "online", ms: i * 100 });
  const rows = readSignInTimings();
  assert.equal(rows.length, 10);
  assert.equal(rows[0].at, 11);
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  assert.deepEqual(readSignInTimings(), []);
  assert.doesNotThrow(() => recordSignIn({ at: 1, route: "failed", ms: 1 }));
  delete (globalThis as { localStorage?: unknown }).localStorage;
});
