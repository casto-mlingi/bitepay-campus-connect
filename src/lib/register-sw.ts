const SW_URL = "/sw.js";

function isBlockedContext(): boolean {
  if (typeof window === "undefined") return true;
  if (!import.meta.env.PROD) return true;
  try {
    if (window.self !== window.top) return true;
  } catch {
    return true;
  }
  const host = window.location.hostname;
  if (host.startsWith("id-preview--") || host.startsWith("preview--")) return true;
  if (host === "lovableproject.com" || host.endsWith(".lovableproject.com")) return true;
  if (host === "lovableproject-dev.com" || host.endsWith(".lovableproject-dev.com")) return true;
  if (host === "beta.lovable.dev" || host.endsWith(".beta.lovable.dev")) return true;
  if (new URLSearchParams(window.location.search).get("sw") === "off") return true;
  return false;
}

async function unregisterAppWorkers() {
  if (!("serviceWorker" in navigator)) return;
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.allSettled(
    registrations
      .filter((registration) => {
        const url = registration.active?.scriptURL ?? registration.installing?.scriptURL ?? "";
        return url.endsWith(SW_URL);
      })
      .map((registration) => registration.unregister()),
  );
}

/** Fired on window when a newer version of the app has been installed behind the page that is open. */
export const UPDATE_READY_EVENT = "bitepay:update-ready";
let updateReady = false;
export function isUpdateReady(): boolean { return updateReady; }

/** How often an open app asks the server whether a newer version exists. */
const UPDATE_CHECK_MS = 30 * 60 * 1000;

export function registerServiceWorker() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  if (isBlockedContext()) {
    void unregisterAppWorkers();
    return;
  }
  // A phone keeps an installed app alive in the background for days, so it never reloads by itself and
  // keeps showing the version it started with. When a new worker takes over, tell the page so it can offer a reload.
  let controlled = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (controlled) { updateReady = true; window.dispatchEvent(new Event(UPDATE_READY_EVENT)); }
    controlled = true;
  });
  void navigator.serviceWorker.register(SW_URL, { scope: "/" }).then((reg) => {
    const check = () => { void reg.update().catch(() => { /* offline: try again later */ }); };
    // Look for a new version every time the app comes back to the front, and now and then while it stays open.
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); });
    window.setInterval(check, UPDATE_CHECK_MS);
  }).catch(() => {
    /* offline support is best-effort */
  });
}
