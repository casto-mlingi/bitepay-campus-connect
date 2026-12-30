import { it } from "node:test";
import assert from "node:assert/strict";
import { eplLabel, eplDots, DEFAULT_SIZE, DEFAULT_OFFSET, EPL_FONTS, BARCODE_TEXT, EPL_AUTOSENSE, type EplSize } from "./epl";
import { code128 } from "./code128";

type Box = { kind: string; x: number; y: number; w: number; h: number };
/** Reads the printed boxes back out of the EPL, the way the printer would place them. */
function boxes(epl: string): Box[] {
  const out: Box[] = [];
  for (const line of epl.split("\n")) {
    let m = /^A(-?\d+),(-?\d+),0,(\d),(\d+),(\d+),N,"(.*)"$/.exec(line);
    if (m) { const f = Number(m[3]) as 2 | 3 | 4 | 5; out.push({ kind: `text:${m[6]}`, x: +m[1], y: +m[2], w: m[6].length * EPL_FONTS.pitch[f] * +m[4] - 2 * +m[4], h: EPL_FONTS.height[f] * +m[5] }); continue; }
    m = /^B(-?\d+),(-?\d+),0,1[BC],(\d),\d,(\d+),B,"(.*)"$/.exec(line);
    if (m) { out.push({ kind: "barcode", x: +m[1], y: +m[2], w: code128(m[5]).length * +m[3], h: +m[4] + BARCODE_TEXT }); continue; }
    m = /^LO(-?\d+),(-?\d+),(\d+),(\d+)$/.exec(line);
    if (m) out.push({ kind: "rule", x: +m[1], y: +m[2], w: +m[3], h: +m[4] });
  }
  return out;
}
const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const samples = [
  { shop: "Asante Supermarkets", name: "Apollo Noodles Chicken", price: 800, barcode: "6091091000301" },
  { shop: "Asante Supermarkets", name: "Zam Shortcake Biscuit 1kg", price: 6500, barcode: "6009644540952" },
  { shop: "Asante Supermarket Limited Kinondoni Branch", name: "Coca Cola Soda Original Taste 500ml Pet Bottle X 24", price: 15500, barcode: "000001591" },
  { shop: "Asante", name: "Azam Ultra Premium Basmati Rice 25kg Family Pack Extra Long Name Here Please", price: 12500000, barcode: "6001234567890" },
  { shop: "Asante", name: "X", price: 5, barcode: "000001593" },
];
const sizes: EplSize[] = [DEFAULT_SIZE, { widthMm: 76.2, heightMm: 50.8, gapMm: 3 }, { widthMm: 50, heightMm: 30, gapMm: 3 }, { widthMm: 100, heightMm: 150, gapMm: 3 }];

it("tells the printer the real label size, in dots", () => {
  assert.deepEqual(eplDots(DEFAULT_SIZE), { width: 480, height: 320, gap: 24 });
  const out = eplLabel({ ...samples[0], copies: 3 }, 0, 0, DEFAULT_SIZE);
  assert.match(out, /q480\nQ320,24/);
  assert.match(out, /P3\n$/);
  assert.doesNotMatch(out, /\^XA/);
  assert.match(eplLabel({ ...samples[0], copies: 1 }, 0, 0, { widthMm: 76.2, heightMm: 50.8, gapMm: 3 }), /q610\nQ406,24/);
});

it("keeps every shop, name, price and barcode inside the label and apart from each other, at any size and with long text", () => {
  for (const size of sizes) {
    const { width, height } = eplDots(size);
    for (const s of samples) {
      const b = boxes(eplLabel({ ...s, copies: 1 }, 0, 0, size));
      assert.ok(b.length >= 5, `${s.name} at ${size.widthMm}x${size.heightMm} lost an element`);
      for (const x of b) assert.ok(x.x >= 0 && x.y >= 0 && x.x + x.w <= width && x.y + x.h <= height, `${x.kind} outside ${size.widthMm}x${size.heightMm}: ${JSON.stringify(x)}`);
      for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) assert.ok(!overlap(b[i], b[j]), `${b[i].kind} overlaps ${b[j].kind} on ${s.name} at ${size.widthMm}x${size.heightMm}`);
    }
  }
});

it("uses the room: a short price gets the big digits and the longest still fits", () => {
  const big = boxes(eplLabel({ ...samples[1], copies: 1 })).find((x) => x.kind === "text:6,500")!;
  const long = boxes(eplLabel({ ...samples[3], copies: 1 })).find((x) => x.kind === "text:12,500,000")!;
  assert.equal(big.h, 96);
  assert.equal(long.h, 48);
});

it("moves the whole design by the alignment offsets, within limits", () => {
  const a = boxes(eplLabel({ ...samples[0], copies: 1 }));
  const b = boxes(eplLabel({ ...samples[0], copies: 1 }, 7, 5));
  a.forEach((x, i) => { assert.equal(b[i].x - x.x, 7); assert.equal(b[i].y - x.y, 5); });
  const far = eplLabel({ ...samples[0], copies: 1 }, 999, 999);
  for (const m of far.matchAll(/^[AB](\d+),(\d+),/gm)) assert.ok(Number(m[1]) < 700 && Number(m[2]) < 500);
});

it("can draw a frame around the label to check alignment, and an AutoSense command exists", () => {
  assert.match(eplLabel({ ...samples[0], copies: 1 }, 0, 0, DEFAULT_SIZE, true), /\nX1,1,3,478,318\n/);
  assert.doesNotMatch(eplLabel({ ...samples[0], copies: 1 }), /\nX\d/);
  assert.equal(EPL_AUTOSENSE.trim(), "xa");
});

it("when the printer starts too low, shortens the design so the barcode digits stay on the label", () => {
  assert.equal(DEFAULT_OFFSET.y, -28);
  for (const size of sizes) {
    const { height } = eplDots(size);
    for (const s of samples) {
      const epl = eplLabel({ ...s, copies: 1 }, 0, DEFAULT_OFFSET.y, size);
      assert.match(epl, new RegExp(`\\nQ${height},\\d+\\n`), "the form length stays the real label length");
      const b = boxes(epl);
      for (const x of b) assert.ok(x.y >= 0 && x.y + x.h <= height - 28, `${x.kind} runs below the printable part at ${size.widthMm}x${size.heightMm}: ${JSON.stringify(x)}`);
      for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) assert.ok(!overlap(b[i], b[j]), `${b[i].kind} overlaps ${b[j].kind}`);
      assert.equal(b.find((x) => x.kind === "rule")!.y, boxes(eplLabel({ ...s, copies: 1 }, 0, 0, size)).find((x) => x.kind === "rule")!.y, "the top stays where it was");
    }
  }
  const huge = boxes(eplLabel({ ...samples[0], copies: 1 }, 0, -999));
  assert.ok(Math.max(...huge.map((x) => x.y + x.h)) <= 320 - 80);
});
