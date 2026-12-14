import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { compressResponse } from "./lib/http-compression";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

// The PWA plugin writes sw.js after Nitro has listed its static files, so Nitro never
// served it on the Node/Docker deploy and the offline cache never installed. Serve the
// worker files from .output/public (copied there by scripts/copy-service-worker.mjs).
const SERVICE_WORKER_FILE = /^\/(sw\.js|workbox-[\w-]+\.js)$/;
async function serviceWorkerFile(pathname: string): Promise<Response | null> {
  if (!SERVICE_WORKER_FILE.test(pathname)) return null;
  try {
    const [{ readFile }, { dirname, join }] = await Promise.all([import("node:fs/promises"), import("node:path")]);
    const roots = [join(dirname(process.argv[1] ?? ""), "..", "public"), join(process.cwd(), ".output", "public")];
    for (const root of roots) {
      const body = await readFile(join(root, pathname)).catch(() => null);
      if (body) return new Response(body, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache", "service-worker-allowed": "/" } });
    }
  } catch { /* no filesystem on this host: fall through */ }
  return null;
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const sw = await serviceWorkerFile(new URL(request.url).pathname);
      if (sw) return compressResponse(request, sw);
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      // gzip text/JSON (sync data shrinks ~8-10x) when the browser accepts it.
      return compressResponse(request, await normalizeCatastrophicSsrResponse(response));
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
