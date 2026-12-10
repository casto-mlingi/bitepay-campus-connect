import { createFileRoute } from "@tanstack/react-router";
import { LegalPage, LegalSection as Section, LegalContact, SELLER_NAME, linkClass } from "@/components/legal-page";

const description =
  "BitePay refund policy: a 30-day money-back guarantee on package payments, with refunds processed by Paddle.";

export const Route = createFileRoute("/refund")({
  head: () => ({
    meta: [
      { title: "Refund Policy — BitePay" },
      { name: "description", content: description },
      { property: "og:title", content: "Refund Policy — BitePay" },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RefundPage,
});

function RefundPage() {
  return (
    <LegalPage title="Refund Policy" updated="11 December 2026">
      <Section title="30-day money-back guarantee">
        <p>
          BitePay is provided by {SELLER_NAME}. If you are not satisfied with a BitePay package
          you paid for, you can request a full refund within <b>30 days</b> of your order date.
        </p>
      </Section>

      <Section title="How to request a refund">
        <p>
          Refunds are processed by our payment provider, Paddle, which is the Merchant of Record
          for our orders. To request a refund, visit{" "}
          <a href="https://paddle.net" target="_blank" rel="noreferrer" className={linkClass}>paddle.net</a>{" "}
          and look up your order with the email address you paid with, or contact us and we will
          help you:
        </p>
        <LegalContact />
      </Section>

      <Section title="Cancelling a package">
        <p>
          You can cancel a package at any time. It stays active until the end of the period you
          have already paid for and does not renew after that. Your records stay saved.
        </p>
      </Section>
    </LegalPage>
  );
}
