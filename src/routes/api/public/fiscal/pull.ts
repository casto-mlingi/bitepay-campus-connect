import { createFileRoute } from "@tanstack/react-router";

// The bridge program in the shop asks "is there a receipt for my machine?" every few seconds and gets
// the machine's settings plus the receipts waiting for it. The pairing key is the only credential
// (see lib/fiscal.server.ts). BitePay never opens a connection into the shop.
export const Route = createFileRoute("/api/public/fiscal/pull")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { bridgeFront } = await import("@/lib/fiscal-route.server");
        return bridgeFront(request, async (key, body) => {
          const { pull } = await import("@/lib/fiscal.server");
          const { getSql } = await import("@/lib/db.server");
          const b = (body ?? {}) as { version?: unknown; driver?: unknown };
          return pull(getSql(), key, b);
        });
      },
    },
  },
});
