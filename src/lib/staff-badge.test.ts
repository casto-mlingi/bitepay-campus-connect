import test from "node:test";
import assert from "node:assert/strict";
import { badgeAccent, badgeHtml, dominantColor, readableOn, roleLabel, DEFAULT_BADGE_COLOR } from "./staff-badge";

const px = (n: number, [r, g, b, a = 255]: number[]) => Array.from({ length: n }, () => [r, g, b, a]).flat();

test("only a real #rrggbb colour is accepted", () => {
  assert.equal(badgeAccent("#D71920"), "#d71920");
  assert.equal(badgeAccent("  #00ff7f "), "#00ff7f");
  for (const bad of ["red", "#fff", "#12345", "#12345g", "url(x)", "#d71920;}</style><script>", "", undefined, null]) assert.equal(badgeAccent(bad as string), null);
});

test("label text is white on dark colours and dark on light ones", () => {
  assert.equal(readableOn("#d71920"), "#ffffff");
  assert.equal(readableOn("#1d4ed8"), "#ffffff");
  assert.equal(readableOn("#facc15"), "#1f2023");
  assert.equal(readableOn("#ffffff"), "#1f2023");
});

test("the logo colour is the colourful part, not the white background or grey lettering", () => {
  const logo = [...px(600, [255, 255, 255]), ...px(120, [215, 25, 32]), ...px(200, [70, 70, 75])];
  const c = dominantColor(logo)!;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  assert.ok(r > 190 && g < 60 && b < 60, c);
});

test("the most common colour wins", () => {
  const c = dominantColor([...px(50, [215, 25, 32]), ...px(300, [20, 90, 220])])!;
  assert.ok(parseInt(c.slice(5, 7), 16) > 180, c); // blue
});

test("a logo with no real colour gives nothing (the default is used)", () => {
  assert.equal(dominantColor([...px(100, [255, 255, 255]), ...px(100, [30, 30, 30]), ...px(100, [128, 128, 128])]), null);
  assert.equal(dominantColor(px(100, [215, 25, 32, 0])), null); // fully transparent
  assert.equal(dominantColor([]), null);
  assert.equal(dominantColor([...px(1000, [255, 255, 255]), ...px(5, [215, 25, 32])]), null); // a speck is not the brand
});

test("a very light colour is pulled down so it still prints", () => {
  const c = dominantColor(px(100, [255, 250, 120]))!;
  assert.ok(Math.max(...[1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))) <= 236, c);
});

const card = { name: "Medardi Kavishe", code: "ASA-SUP-0001", shop: "Asante Supermarkets", role: "supervisor" };

test("the badge shows name, role, code, barcode and the shop's name in two parts", () => {
  const h = badgeHtml({ ...card, accent: "#d71920" });
  for (const t of ["Medardi Kavishe", ">Supervisor<", "ASA-SUP-0001", "<b class=\"w1\">Asante</b>", ">Supermarkets</b>", "#d71920"]) assert.ok(h.includes(t), t);
  assert.ok(h.includes("<svg viewBox=\"0 0 "), "barcode");
  assert.ok(h.includes("54mm") && h.includes("85.6mm"), "card size");
});

test("names and shop names cannot inject markup", () => {
  const h = badgeHtml({ ...card, name: '<img src=x onerror=alert(1)>', shop: 'A"><script>1</script> Shop', role: "<b>x</b>", photo: 'a.jpg" onerror="1', logo: 'l.png"><script>' });
  assert.ok(!/<script>|<img src=x/.test(h));
  assert.ok(!h.includes('onerror="1'));
});

test("a bad colour falls back to the default instead of reaching the style sheet", () => {
  const h = badgeHtml({ ...card, accent: "red;}</style><script>x</script>" });
  assert.ok(h.includes(DEFAULT_BADGE_COLOR));
  assert.ok(!h.includes("<script>"));
});

test("without a photo the badge shows initials; without a logo, a letter disc", () => {
  const h = badgeHtml(card);
  assert.ok(h.includes("photo none") && h.includes(">MK<"));
  assert.ok(h.includes("mark disc") && h.includes(">A</span>"));
});

test("a wide logo is shown alone, a square one beside the name", () => {
  assert.ok(badgeHtml({ ...card, logo: "l.png", logoWide: true }).includes('class="wide"'));
  const sq = badgeHtml({ ...card, logo: "l.png" });
  assert.ok(sq.includes('class="mark"') && sq.includes('class="rule"') && !sq.includes('class="wide"'));
});

test("a code the barcode cannot hold still prints the text and does not fail", () => {
  const h = badgeHtml({ ...card, code: "ASA-SÜP-1" });
  assert.ok(h.includes("ASA-S&#220;P-1".replace("&#220;", "Ü")) || h.includes("ASA-SÜP-1"));
  assert.ok(!h.includes('class="bars"'));
});

test("a one-word shop name and a long person name still lay out", () => {
  const h = badgeHtml({ ...card, shop: "Rosavelle", name: "Christopher Mwakyusa-Nyirenda Junior" });
  assert.ok(h.includes('class="w1">Rosavelle</b>') && !h.includes('class="w2"'));
  assert.ok(h.includes("font-size:3.1mm"));
});

test("role names read like titles", () => {
  assert.equal(roleLabel("supervisor"), "Supervisor");
  assert.equal(roleLabel("grn_manager"), "GRN Manager");
  assert.equal(roleLabel("grn manager"), "GRN Manager");
  assert.equal(roleLabel("KITCHEN"), "Kitchen");
  assert.equal(roleLabel(""), "");
});
