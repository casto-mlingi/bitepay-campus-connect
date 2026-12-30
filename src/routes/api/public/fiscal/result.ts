import { createFileRoute } from "@tanstack/react-router";

// The bridge reports what the machine did with a receipt: "started" (it has it and is about to print),
// then the fiscal receipt number, a failure, or "unknown". Answers are safe to repeat.
export const Route = createFileRoute("/api/public/fiscal/result")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { bridgeFront } = await import("@/lib/fiscal-route.server");
        return bridgeFront(request, async (key, body) => {
          const { receiveResult } = await import("@/lib/fiscal.server");
          const { getSql } = await import("@/lib/db.server");
          return receiveResult(getSql(), key, body);
        });
      },
    },
  },
});
