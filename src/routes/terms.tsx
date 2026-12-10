import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalPage, LegalSection as Section, LegalContact, SELLER_NAME, linkClass } from "@/components/legal-page";

const description =
  "Terms and Conditions for BitePay, the POS, stock and prepaid wallet system provided by Computerized Africa Company Limited.";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms & Conditions — BitePay" },
      { name: "description", content: description },
      { property: "og:title", content: "Terms & Conditions — BitePay" },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <LegalPage title="Terms & Conditions" updated="11 December 2026">
      <Section title="1. Who you are contracting with">
        <p>
          BitePay is provided by <b>{SELLER_NAME}</b> ("we", "us"), a company registered in
          Tanzania. When you use BitePay you are entering into a contract with {SELLER_NAME}.
        </p>
      </Section>

      <Section title="2. Acceptance">
        <p>
          By creating an account or continuing to use BitePay you agree to these terms. If you use
          BitePay for a business, you confirm you have authority to accept them for that business.
          If you do not agree, please do not use the service.
        </p>
      </Section>

      <Section title="3. The service">
        <p>
          BitePay is an online point-of-sale, stock, accounting and prepaid wallet system for
          shops, supermarkets, restaurants, bars, hotels and canteens. The tools and the number of
          stores available to you depend on the package you choose: Starter, Growth, Business Pro
          or Enterprise. New accounts start with a free trial.
        </p>
        <p>
          We give you a limited, non-exclusive, non-transferable right to use BitePay for your own
          business while your package is active.
        </p>
      </Section>

      <Section title="4. Your account">
        <p>
          Give accurate information and keep it up to date. Keep passwords and PINs private; you
          are responsible for what is done under your account and the staff accounts you create.
        </p>
      </Section>

      <Section title="5. Acceptable use">
        <p>You must not misuse BitePay. In particular you must not:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>use it for anything unlawful, or to record false or fraudulent transactions;</li>
          <li>send spam or deceive customers, staff or other users;</li>
          <li>infringe anyone's intellectual property or other rights;</li>
          <li>interfere with security: no malware, probing, scraping or attempts to get around access controls or package limits;</li>
          <li>copy, resell, redistribute or reverse engineer the service.</li>
        </ul>
      </Section>

      <Section title="6. Ownership">
        <p>
          {SELLER_NAME} owns BitePay and all its intellectual property, including the software,
          documentation, design and the BitePay name and logo. These terms do not transfer any of
          it to you. The business records you enter remain yours; you allow us to host and process
          them only to provide the service.
        </p>
      </Section>

      <Section title="7. Payment and subscriptions">
        <p>
          Packages are billed monthly in advance and renew automatically until cancelled. You can
          cancel at any time; your package then stays active until the end of the period you have
          paid for.
        </p>
        <p>
          Our order process is conducted by our online reseller Paddle.com. Paddle.com is the
          Merchant of Record for all our orders. Paddle provides all customer service inquiries and
          handles returns.
        </p>
        <p>
          For payment, billing, tax, cancellation and refund mechanics, see{" "}
          <a href="https://www.paddle.com/legal/checkout-buyer-terms" target="_blank" rel="noreferrer" className={linkClass}>Paddle's Buyer Terms</a>{" "}
          and our <Link to="/refund" className={linkClass}>Refund Policy</Link>.
        </p>
      </Section>

      <Section title="8. Service level">
        <p>
          We work to keep BitePay available and accurate, but we do not guarantee that it will be
          uninterrupted or error-free. To the fullest extent the law allows, BitePay is provided
          "as is" without implied warranties.
        </p>
      </Section>

      <Section title="9. Suspension and termination">
        <p>We may suspend or end access to BitePay for:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>a material breach of these terms;</li>
          <li>non-payment;</li>
          <li>a security or fraud risk;</li>
          <li>repeated or serious violations of these terms.</li>
        </ul>
        <p>
          You may stop using BitePay at any time. When access ends, your records stay saved for a
          reasonable period so you can renew or ask for a copy.
        </p>
      </Section>

      <Section title="10. Liability">
        <p>
          To the fullest extent the law allows, we are not liable for indirect or consequential
          loss, such as lost profit, data or goodwill, and our total liability is limited to the
          fees you paid in the 12 months before the claim. Nothing in these terms limits liability
          that cannot be limited by law.
        </p>
      </Section>

      <Section title="11. Privacy">
        <p>
          Our <Link to="/privacy" className={linkClass}>Privacy Policy</Link> explains how we
          handle personal data.
        </p>
      </Section>

      <Section title="12. Governing law">
        <p>These terms are governed by the laws of the United Republic of Tanzania.</p>
      </Section>

      <Section title="13. Contact">
        <LegalContact />
      </Section>
    </LegalPage>
  );
}
