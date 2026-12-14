import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { indexView, diffViews, applyViewDelta, deltaSize } from "./view-delta";

const h = (t: string) => createHash("sha1").update(t).digest("hex");
const base = () => ({
  products: [{ id: "a", price: 1 }, { id: "b", price: 2 }, { id: "c", price: 3 }],
  orders: [{ id: "o1" }],
  treasuries: { s1: { cash: 1 } },
  activeShiftId: null as string | null,
  old: [{ id: "x" }],
});

test("device rebuilds the exact current view from its copy plus the change set", () => {
  const before = base();
  const now = { products: [{ id: "a", price: 1 }, { id: "b", price: 9 }, { id: "d", price: 4 }], orders: [{ id: "o1" }, { id: "o2" }], treasuries: { s1: { cash: 5 } }, activeShiftId: "sh1", added: [{ id: "n" }] };
  const delta = diffViews(indexView(before, h), now, indexView(now, h));
  assert.deepEqual(delta.changed, { products: [{ id: "b", price: 9 }, { id: "d", price: 4 }], orders: [{ id: "o2" }] });
  assert.deepEqual(delta.removed, { products: ["c"] });
  assert.deepEqual(Object.keys(delta.set).sort(), ["activeShiftId", "added", "treasuries"]);
  assert.deepEqual(delta.unset, ["old"]);
  const rebuilt = applyViewDelta(before as Record<string, unknown>, delta);
  assert.deepEqual(rebuilt, now);
  assert.equal(deltaSize(delta), 8);
});

test("unchanged rows keep their object identity (no re-render, no re-upload)", () => {
  const before = base();
  const now = { ...base(), orders: [{ id: "o1" }, { id: "o2" }] };
  const rebuilt = applyViewDelta(before as Record<string, unknown>, diffViews(indexView(before, h), now, indexView(now, h)));
  assert.equal((rebuilt.products as unknown[])[0], before.products[0]);
  assert.equal(rebuilt.products, before.products, "untouched lists stay the same object");
  assert.equal((rebuilt.orders as unknown[])[0], before.orders[0]);
});

test("identical views give an empty change set", () => {
  const v = base();
  const d = diffViews(indexView(v, h), base(), indexView(base(), h));
  assert.equal(deltaSize(d), 0);
});
