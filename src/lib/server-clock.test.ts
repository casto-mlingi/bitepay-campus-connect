import { it } from "node:test";
import { strict as assert } from "node:assert";
import { offsetFromSample, syncClock, trueNow, clockOffsetMs } from "./server-clock";

it("the offset is the server's time minus the middle of the question and answer", () => {
  assert.equal(offsetFromSample(1000, 1200, 61_100), 60_000, "phone is a minute behind");
  assert.equal(offsetFromSample(1000, 1200, 1100), 0);
  assert.equal(offsetFromSample(61_000, 61_200, 1100), -60_000, "phone is a minute ahead");
});

it("a slow or broken answer is not trusted", () => {
  assert.equal(offsetFromSample(0, 11_000, 5000), null);
  assert.equal(offsetFromSample(500, 100, 5000), null);
  assert.equal(offsetFromSample(0, 100, Number.NaN), null);
});

it("asking the server moves trueNow; failing keeps the last difference", async () => {
  await syncClock(async () => ({ now: Date.now() + 120_000 }));
  assert.ok(Math.abs(clockOffsetMs() - 120_000) < 1000);
  assert.ok(Math.abs(trueNow() - (Date.now() + 120_000)) < 1000);
  const kept = clockOffsetMs();
  await syncClock(async () => { throw new Error("offline"); });
  assert.equal(clockOffsetMs(), kept);
});
