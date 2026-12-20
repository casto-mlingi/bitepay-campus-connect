import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { project, unproject, toScreen, panBy, zoomAt, fitView, visibleTiles, isTileTemplate, tileTemplate, DEFAULT_TILE_URL, TILE_SIZE } from "./map-math";

const DAR = { lat: -6.7924, lng: 39.2083 };
const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);

describe("map maths", () => {
  it("projects the world corners and the equator/meridian", () => {
    const o = project({ lat: 0, lng: 0 }, 0);
    near(o.x, TILE_SIZE / 2); near(o.y, TILE_SIZE / 2);
    const w = project({ lat: 0, lng: -180 }, 3);
    near(w.x, 0);
  });
  it("unproject undoes project", () => {
    for (const z of [3, 11, 16.5]) {
      const p = project(DAR, z);
      const back = unproject(p.x, p.y, z);
      near(back.lat, DAR.lat, 1e-7); near(back.lng, DAR.lng, 1e-7);
    }
  });
  it("the view centre is the middle of the box and points east/north land right/up", () => {
    const v = { ...DAR, zoom: 14 };
    const c = toScreen(DAR, v, 400, 300);
    near(c.x, 200, 1e-6); near(c.y, 150, 1e-6);
    const east = toScreen({ lat: DAR.lat, lng: DAR.lng + 0.01 }, v, 400, 300);
    const north = toScreen({ lat: DAR.lat + 0.01, lng: DAR.lng }, v, 400, 300);
    assert.ok(east.x > 200 && Math.abs(east.y - 150) < 1e-6);
    assert.ok(north.y < 150);
  });
  it("dragging the map moves the view the opposite way", () => {
    const v = { ...DAR, zoom: 14 };
    const moved = panBy(v, 100, 0);
    assert.ok(moved.lng < v.lng);
    const back = panBy(moved, -100, 0);
    near(back.lng, v.lng, 1e-9); near(back.lat, v.lat, 1e-9);
  });
  it("zooming keeps the point under the cursor in place", () => {
    const v = { ...DAR, zoom: 13 };
    const target = { lat: DAR.lat + 0.004, lng: DAR.lng - 0.006 };
    const before = toScreen(target, v, 400, 300);
    const z = zoomAt(v, 15, before.x, before.y, 400, 300);
    const after = toScreen(target, z, 400, 300);
    near(after.x, before.x, 1e-3); near(after.y, before.y, 1e-3);
    assert.equal(z.zoom, 15);
  });
  it("zoom is kept inside the allowed range", () => {
    assert.equal(zoomAt({ ...DAR, zoom: 10 }, 40, 100, 100, 200, 200).zoom, 19);
    assert.equal(zoomAt({ ...DAR, zoom: 10 }, -3, 100, 100, 200, 200).zoom, 2);
  });
  it("fitView shows every point inside the box", () => {
    const pts = [DAR, { lat: -6.7, lng: 39.3 }, { lat: -6.85, lng: 39.15 }];
    const v = fitView(pts, 500, 300, 40);
    for (const p of pts) {
      const s = toScreen(p, v, 500, 300);
      assert.ok(s.x >= 39 && s.x <= 461 && s.y >= 39 && s.y <= 261, JSON.stringify(s));
    }
  });
  it("fitView of one point is street level, of nothing is a default, and tighter points zoom in more", () => {
    assert.equal(fitView([DAR], 400, 300).zoom, 17);
    assert.equal(fitView([], 400, 300).zoom, 11);
    const near1 = fitView([DAR, { lat: DAR.lat + 0.002, lng: DAR.lng }], 400, 300).zoom;
    const far = fitView([DAR, { lat: DAR.lat + 0.2, lng: DAR.lng }], 400, 300).zoom;
    assert.ok(near1 > far);
  });
  it("visibleTiles covers the box, uses the template and stays inside the world", () => {
    const tiles = visibleTiles({ ...DAR, zoom: 14 }, 600, 400, DEFAULT_TILE_URL);
    assert.ok(tiles.length >= 6 && tiles.length <= 20);
    for (const t of tiles) assert.match(t.src, /^https:\/\/tile\.openstreetmap\.org\/14\/\d+\/\d+\.png$/);
    assert.ok(Math.min(...tiles.map((t) => t.left)) <= 0);
    assert.ok(Math.max(...tiles.map((t) => t.left + t.size)) >= 600);
    assert.ok(Math.min(...tiles.map((t) => t.top)) <= 0);
    assert.ok(Math.max(...tiles.map((t) => t.top + t.size)) >= 400);
  });
  it("fractional zoom scales tiles from the nearest whole zoom", () => {
    const tiles = visibleTiles({ ...DAR, zoom: 14.4 }, 400, 300, DEFAULT_TILE_URL);
    assert.ok(tiles.every((t) => t.src.includes("/14/")));
    near(tiles[0].size, TILE_SIZE * 2 ** 0.4, 1e-9);
  });
  it("tiles wrap around the date line and never ask for a row outside the world", () => {
    const tiles = visibleTiles({ lat: 80, lng: 179.9, zoom: 4 }, 800, 600, "https://t/{z}/{x}/{y}.png");
    for (const t of tiles) {
      const [, z, x, y] = t.src.match(/\/(\d+)\/(\d+)\/(\d+)\.png/)!.map(Number);
      assert.ok(x >= 0 && x < 2 ** z && y >= 0 && y < 2 ** z);
    }
  });
  it("only accepts https tile addresses that have {z}, {x} and {y}", () => {
    assert.ok(isTileTemplate("https://api.example.com/tiles/{z}/{x}/{y}.png?key=abc"));
    assert.ok(!isTileTemplate("http://tile.example.com/{z}/{x}/{y}.png"));
    assert.ok(!isTileTemplate("https://tile.example.com/{z}/{x}.png"));
    assert.ok(!isTileTemplate("javascript:alert(1)"));
    assert.ok(!isTileTemplate("https://x/{z}/{x}/{y} .png"));
    assert.equal(tileTemplate("nonsense"), DEFAULT_TILE_URL);
    assert.equal(tileTemplate(undefined), DEFAULT_TILE_URL);
    assert.equal(tileTemplate("https://t.example.com/{z}/{x}/{y}.png"), "https://t.example.com/{z}/{x}/{y}.png");
  });
});
