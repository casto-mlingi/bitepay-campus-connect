// The PWA plugin writes sw.js (+ workbox runtime) to dist/client after Nitro has
// already copied public files into .output/public, so the Node/Docker deploy
// served no /sw.js and the offline cache never installed. Copy them across.
import { existsSync, readdirSync, copyFileSync } from "node:fs";
import { join } from "node:path";

const from = "dist/client";
const to = ".output/public";
if (existsSync(from) && existsSync(to)) {
  const files = readdirSync(from).filter((f) => f === "sw.js" || f === "sw.js.map" || /^workbox-[\w-]+\.js(\.map)?$/.test(f));
  for (const f of files) copyFileSync(join(from, f), join(to, f));
  console.log(`[copy-service-worker] copied ${files.join(", ") || "nothing"} to ${to}`);
}
