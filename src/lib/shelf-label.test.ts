import { it } from "node:test";
import assert from "node:assert/strict";
import { code128 } from "./code128";
import { labelHtml, nextBarcodes, labelStatus, labelList } from "./shelf-label";

it("numbers missing barcodes without reusing any", () => {
  assert.deepEqual(nextBarcodes(["000001591", "6001234567890"], 2), ["000001592", "000001593"]);
});
it("encodes a Code 128 symbol with start and stop bars", () => {
  assert.match(code128("000001591"), /^11010010000[01]+1100011101011$/); // odd length: set B
  assert.equal(code128("001591").length, 11 * 5 + 13);
});

const size = { width: 76.2, height: 50.8 };
const one = (name: string, price = 6500, shop = "Asante Supermarket", tpl: Parameters<typeof labelHtml>[4] = "standard") =>
  labelHtml([{ name, price, barcode: "6009644540952", copies: 1 }], size, shop, undefined, tpl);
/** The number the page divides its width by to get the font size; bigger means smaller letters. */
const divisor = (html: string, cls: string) => Number(new RegExp(`class="${cls}"[^>]*?100cqw / ([\\d.]+)`).exec(html)?.[1]);

it("sizes the shop, product name and price from the real printed width, so a wide fallback font never clips", () => {
  const html = one("ZAM SHORTCAKE BISCUIT 1KG");
  for (const cls of ["shop", "name", "price"]) assert.ok(html.includes(`.${cls}`) || html.includes(`class="${cls}"`));
  assert.match(html, /container-type:inline-size/);
  assert.ok(divisor(html, "name") > 0 && divisor(one("A"), "name") >= 1);
});

it("shrinks longer text and bigger prices instead of letting them run off the label", () => {
  assert.ok(divisor(one("COCA COLA SODA ORIGINAL TASTE 500ML PET BOTTLE X 24"), "name") > divisor(one("ZAM BISCUIT"), "name"));
  assert.ok(divisor(one("X", 1250000), "price") > divisor(one("X", 650), "price"));
  const long = labelHtml([{ name: "X", price: 1, barcode: "1", copies: 1 }], size, "ASANTE SUPERMARKET LIMITED KINONDONI BRANCH");
  const short = labelHtml([{ name: "X", price: 1, barcode: "1", copies: 1 }], size, "ASANTE");
  const shopDivisor = (html: string) => Number(/class="shop"><span style="[^"]*100cqw \/ ([\d.]+)/.exec(html)![1]);
  assert.ok(shopDivisor(long) > shopDivisor(short));
});

it("keeps one word wider than the label inside it, and leaves room under the sheet so a label never spills onto a second one", () => {
  const word = "EXTRAORDINARILYLONGSINGLEWORDPRODUCT";
  assert.ok(divisor(one(word), "name") >= divisor(one(word + " 1L"), "name") - 0.01);
  assert.match(one("A"), /height:calc\(100vh - 4\.5mm\)/);
});

it("prints one page per copy and no script", () => {
  const html = labelHtml([{ name: "A", price: 1, barcode: "1", copies: 3 }, { name: "B", price: 2, barcode: "2", copies: 1 }], size, "S");
  assert.equal(html.match(/class="l"/g)!.length, 4);
  assert.ok(!html.includes("<script"));
});

it("barcode stickers carry no price and no shop header", () => {
  const html = one("A", 6500, "S", "sticker");
  assert.match(html, /\.head,\.pr\{display:none\}/);
});

const prod = (id: string, price: number, label_price?: number, label_printed_at?: number, barcode = "1") => ({ id, price, label_price, label_printed_at, barcode });
it("knows if a label was never printed, is current, or shows an old price", () => {
  assert.equal(labelStatus(prod("a", 100)), "none");
  assert.equal(labelStatus(prod("a", 100, 100)), "printed");
  assert.equal(labelStatus(prod("a", 120, 100)), "outdated");
});
it("keeps a product in its list after its label is printed, and always lists printed labels, newest first", () => {
  const list = [prod("new", 100), prod("old", 120, 100), prod("done1", 50, 50, 1000), prod("done2", 70, 70, 2000), prod("nobar", 10, undefined, undefined, "")];
  assert.deepEqual(labelList(list, "pending").map((p) => p.id), ["new", "old", "nobar"]);
  // "new" was just printed: it is now current, yet stays where it was for this visit
  const after = list.map((p) => (p.id === "new" ? { ...p, label_price: 100, label_printed_at: 3000 } : p));
  assert.deepEqual(labelList(after, "pending").map((p) => p.id), ["old", "nobar"]);
  assert.deepEqual(labelList(after, "pending", new Set(["new"])).map((p) => p.id), ["new", "old", "nobar"]);
  assert.deepEqual(labelList(after, "printed").map((p) => p.id), ["new", "done2", "done1"]);
  assert.deepEqual(labelList(after, "missing").map((p) => p.id), ["nobar"]);
  assert.equal(labelList(after, "all").length, 5);
});
it("a product printed in the last day stays on the to-do list, an older one leaves it", () => {
  const now = 10 * 86_400_000;
  const list = [prod("fresh", 50, 50, now - 3_600_000), prod("old", 60, 60, now - 2 * 86_400_000), prod("legacy", 70, 70)];
  assert.deepEqual(labelList(list, "pending", new Set(), now).map((p) => p.id), ["fresh"]);
  assert.deepEqual(labelList(list, "printed", new Set(), now).map((p) => p.id), ["fresh", "old", "legacy"]);
});
it("a price change after printing puts the product back on the to-do list", () => {
  const changed = { ...prod("a", 150, 100, 1000) };
  assert.deepEqual(labelList([changed], "printed"), []);
  assert.deepEqual(labelList([changed], "pending").map((p) => p.id), ["a"]);
});
