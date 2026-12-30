import { it } from "node:test";
import assert from "node:assert/strict";
import { code128 } from "./code128";
import { labelHtml, nextBarcodes } from "./shelf-label";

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
