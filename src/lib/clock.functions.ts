/** The server's clock. Clock-ins and shift openings use it, so changing the phone's time cannot hide lateness. */
import { createServerFn } from "@tanstack/react-start";

export const serverTime = createServerFn({ method: "POST" }).handler(async () => ({ now: Date.now() }));
