declare const __APP_BUILD__: string;

/** When (and from which commit, if known) this copy of the app was built. Empty while running under tests. */
export const APP_VERSION: string = typeof __APP_BUILD__ === "undefined" ? "" : __APP_BUILD__;
