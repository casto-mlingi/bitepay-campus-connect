// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { VitePWA } from "vite-plugin-pwa";
import { execSync } from "node:child_process";

// A short stamp shown in the app so anyone can see which build a device is running.
function buildStamp(): string {
  const when = new Date().toLocaleString("en-GB", { timeZone: "Africa/Dar_es_Salaam", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
  let sha = (process.env.SOURCE_COMMIT || process.env.GIT_COMMIT || "").slice(0, 7);
  if (!sha) { try { sha = execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { /* no git in the build */ } }
  return sha ? `${when} · ${sha}` : when;
}

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  // Pre-compress built files (gzip + brotli) so first loads and app updates download ~4x less.
  // (passed through to Nitro; the Lovable config type does not list this option)
  nitro: { preset: "node-server", ...({ compressPublicAssets: true } as unknown as Record<string, never>) },
  vite: {
    define: { __APP_BUILD__: JSON.stringify(buildStamp()) },
    plugins: [
      VitePWA({
        registerType: "autoUpdate",
        injectRegister: null,
        filename: "sw.js",
        // Write the worker next to the public client files so every host (incl. self-hosted Node) serves /sw.js.
        outDir: "dist/client",
        devOptions: { enabled: false },
        manifest: {
          name: "BytePay — Smart POS & Business Management",
          short_name: "BytePay",
          description:
            "Sell, track stock and know your profit — POS, credit and wallets for shops, supermarkets, restaurants, bars, hotels and canteens. Keeps working offline.",
          id: "/",
          start_url: "/",
          scope: "/",
          display: "standalone",
          background_color: "#ffffff",
          theme_color: "#f97316",
          icons: [
            { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
            { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
            { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          ],
        },
        workbox: {
          globDirectory: "dist/client",
          globPatterns: ["**/*.{js,css,html,ico,png,svg,woff,woff2}"],
          navigateFallback: null,
          navigateFallbackDenylist: [/^\/~oauth/, /^\/api\//],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          runtimeCaching: [
            {
              urlPattern: ({ request, sameOrigin }) =>
                sameOrigin && request.mode === "navigate",
              handler: "NetworkFirst",
              options: {
                cacheName: "bitepay-pages",
                networkTimeoutSeconds: 5,
                expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 },
              },
            },
            {
              urlPattern: ({ request, sameOrigin }) =>
                sameOrigin &&
                ["style", "script", "worker", "font", "image"].includes(request.destination) &&
                /\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.[^/]+$/.test(request.url),
              handler: "CacheFirst",
              options: {
                cacheName: "bitepay-assets",
                expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 60 },
              },
            },
            {
              urlPattern: ({ url }) => url.origin === "https://fonts.googleapis.com" || url.origin === "https://fonts.gstatic.com",
              handler: "StaleWhileRevalidate",
              options: { cacheName: "bitepay-fonts" },
            },
          ],
        },
      }),
    ],
  },
});
