import { createFileRoute } from "@tanstack/react-router";

// The payment provider posts subscription events here. Nothing is trusted until
// the signature verifies; the owner is taken from the checkout's customData.
export const Route = createFileRoute("/api/public/payments/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const env = new URL(request.url).searchParams.get("env") === "live" ? "live" : "sandbox";
        const { verifyWebhook, EventName } = await import("@/lib/paddle.server");
        let event: Awaited<ReturnType<typeof verifyWebhook>>;
        try {
          event = await verifyWebhook(request, env);
        } catch (e) {
          console.error("Payment webhook rejected:", e instanceof Error ? e.message : e);
          return new Response("Invalid signature", { status: 400 });
        }
        const type = event.eventType;
        if (type !== EventName.SubscriptionCreated && type !== EventName.SubscriptionUpdated && type !== EventName.SubscriptionCanceled) {
          return Response.json({ received: true });
        }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const d = event.data as any;
        const item = d.items?.[0];
        const priceId: string | undefined = item?.price?.importMeta?.externalId;
        if (item && !priceId) console.warn("Subscription price has no importMeta.externalId", item?.price?.id);
        try {
          const { getSql } = await import("@/lib/db.server");
          const { recordCardEvent } = await import("@/lib/card-billing.server");
          const row = await recordCardEvent(getSql(), env, {
            subscription_id: String(d.id),
            org_id: typeof d.customData?.orgId === "string" ? d.customData.orgId : null,
            customer_id: d.customerId ?? null,
            price_id: priceId ?? null,
            status: type === EventName.SubscriptionCanceled ? "canceled" : String(d.status),
            period_end: d.currentBillingPeriod?.endsAt ? new Date(d.currentBillingPeriod.endsAt).getTime() : null,
            cancel_scheduled: d.scheduledChange?.action === "cancel",
            occurred_at: event.occurredAt ? new Date(event.occurredAt).getTime() : Date.now(),
          });
          if (!row) console.warn("Subscription event skipped (stale or no owner)", d.id);
          return Response.json({ received: true });
        } catch (e) {
          console.error("Payment webhook failed:", e instanceof Error ? e.message : e);
          return new Response("Webhook error", { status: 500 });
        }
      },
    },
  },
});
