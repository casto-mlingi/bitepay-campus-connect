import { resolvePaddlePrice } from "@/lib/payments.functions";
import { CARD_CHECKOUT_ENABLED } from "@/lib/card-billing";

const clientToken = import.meta.env.VITE_PAYMENTS_CLIENT_TOKEN as string | undefined;

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    Paddle: any;
  }
}

/** Single source of truth for the payment environment, derived from the client token. */
export function getPaddleEnvironment(): "sandbox" | "live" {
  return clientToken?.startsWith("test_") ? "sandbox" : "live";
}
export const cardPaymentsConfigured = () => CARD_CHECKOUT_ENABLED && !!clientToken;

let ready: Promise<void> | null = null;
let onCompleted: (() => void) | null = null;

export function initializePaddle(): Promise<void> {
  if (ready) return ready;
  if (!clientToken) return Promise.reject(new Error("Card payments are not set up"));
  ready = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
    script.onload = () => {
      window.Paddle.Environment.set(getPaddleEnvironment() === "sandbox" ? "sandbox" : "production");
      window.Paddle.Initialize({ token: clientToken, eventCallback: (ev: { name?: string }) => { if (ev?.name === "checkout.completed") onCompleted?.(); } });
      resolve();
    };
    script.onerror = () => { ready = null; reject(new Error("Could not load card payments. Check your internet.")); };
    document.head.appendChild(script);
  });
  return ready;
}

export async function openCardCheckout(o: { priceId: string; email?: string; customData: Record<string, string>; successUrl: string; onCompleted?: () => void }) {
  await initializePaddle();
  const paddlePriceId = await resolvePaddlePrice({ data: { priceId: o.priceId, environment: getPaddleEnvironment() } });
  onCompleted = o.onCompleted ?? null;
  window.Paddle.Checkout.open({
    items: [{ priceId: paddlePriceId, quantity: 1 }],
    ...(o.email ? { customer: { email: o.email } } : {}),
    customData: o.customData,
    settings: { displayMode: "overlay", successUrl: o.successUrl, allowLogout: false, variant: "one-page" },
  });
}
