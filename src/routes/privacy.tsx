import { createFileRoute } from "@tanstack/react-router";
import { LegalPage, LegalSection as Section, LegalContact, SELLER_NAME, linkClass } from "@/components/legal-page";

const description =
  "How Computerized Africa Company Limited handles your data in BitePay: account and sales records, payments, device storage, retention and your rights.";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — BitePay" },
      { name: "description", content: description },
      { property: "og:title", content: "Privacy Policy — BitePay" },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="11 December 2026">
      <Section title="1. Who we are">
        <p>
          BitePay is a point-of-sale, stock and prepaid wallet system used by shops, supermarkets,
          restaurants, bars, hotels and canteens. It is provided by <b>{SELLER_NAME}</b> ("we",
          "us"), a company registered in Tanzania.
        </p>
        <p>
          {SELLER_NAME} is the <b>data controller</b> for the personal data of people who create a
          BitePay account, subscribe to a BitePay package or contact us. For the records a business
          enters about its own customers, guests and staff, that business decides how the data is
          used and we handle it on the business's behalf.
        </p>
      </Section>

      <Section title="2. Personal data we collect">
        <ul className="list-disc space-y-1 pl-5">
          <li>Account details: name, phone number, email address, and a password or PIN.</li>
          <li>Business records: sales, orders, stock counts, expenses, staff records and shift reports entered by the business.</li>
          <li>Customer wallet records: phone number, wallet balance, top-ups and purchases.</li>
          <li>Hotel guest records entered by a hotel: name, phone number, identity document type and number, and stay dates. Pictures of identity documents are not kept.</li>
          <li>Subscription records: the package chosen, its status and renewal dates.</li>
          <li>Support messages you send us.</li>
          <li>Usage and device information: pages visited, browser, device type, country and errors.</li>
        </ul>
      </Section>

      <Section title="3. Why we use it and our legal basis">
        <ul className="list-disc space-y-1 pl-5">
          <li><b>To provide the service</b> — creating accounts, processing sales, keeping balances correct, syncing devices and producing reports. Legal basis: performance of our contract with you.</li>
          <li><b>To manage subscriptions</b> — activating, renewing and ending packages. Legal basis: performance of our contract with you.</li>
          <li><b>To keep the service secure</b> — preventing fraud and misuse, and fixing errors. Legal basis: our legitimate interests.</li>
          <li><b>To improve the product and answer support requests.</b> Legal basis: our legitimate interests.</li>
          <li><b>To meet legal duties</b> — such as tax and accounting records. Legal basis: legal obligation.</li>
          <li><b>To read an identity document with the camera</b> at hotel check-in. Legal basis: the guest's consent, recorded at check-in.</li>
        </ul>
      </Section>

      <Section title="4. Payments">
        <p>
          BitePay package subscriptions paid by card are sold by Paddle.com, which acts as our
          reseller and Merchant of Record. Paddle collects and processes your payment details,
          handles invoicing and tax, and manages the subscription. We do not receive or store your
          card number. Paddle's own privacy policy explains how it handles that data.
        </p>
        <p>
          Mobile money top-ups and payments are processed by AzamPay. When you pay, your phone
          number and the payment amount are sent to AzamPay to complete the transaction.
        </p>
        <p>
          For Lipa Namba payments, the business may connect a phone that reads payment confirmation
          SMS messages. The app reads only the payment details needed to confirm a sale (amount,
          reference number and sender) and does not read personal messages.
        </p>
      </Section>

      <Section title="5. Who we share data with">
        <p>We do not sell personal data. Data is shared only with:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li><b>Paddle</b>, our Merchant of Record, for the sale of BitePay packages, subscription management, payments, tax compliance and invoicing.</li>
          <li><b>Service providers</b> that help us run BitePay: Lovable (hosting and visitor analytics), our database hosting provider, and AzamPay (mobile money payments).</li>
          <li><b>Professional advisers</b>, such as lawyers and accountants, where needed.</li>
          <li><b>Authorities</b>, where the law requires it.</li>
        </ul>
      </Section>

      <Section title="6. How long we keep data">
        <p>
          We keep account, business and subscription records for as long as the account is active
          and for as long afterwards as we need them to provide the service or to meet legal, tax
          and accounting duties. When data is no longer needed it is deleted or anonymised.
        </p>
      </Section>

      <Section title="7. Security">
        <p>
          We use appropriate technical and organisational measures to protect personal data,
          including encrypted connections, hashed passwords, staff PINs and role-based access so
          that each person sees only what their role allows.
        </p>
      </Section>

      <Section title="8. What is stored on your device">
        <p>BitePay works offline, so it stores some information in your browser or app:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Your sign-in session (a cookie and local storage), so you stay logged in.</li>
          <li>A local copy of recent business data, so sales keep working without internet and sync when the connection returns.</li>
          <li>Your language preference.</li>
          <li>Cached app files (through a service worker) so the app opens quickly and works offline.</li>
        </ul>
        <p>
          These are needed for the app to work; we use no advertising cookies. Clearing your
          browser or app data removes them. Our hosting provider sets one strictly necessary
          cookie. It makes sure every page you load comes from the same version of the site. It
          holds no information about you and expires within 7 days.
        </p>
      </Section>

      <Section title="9. Visitor analytics">
        <p>
          This site uses Lovable's visitor analytics to understand how the app is used. It uses no
          cookies, stores nothing on the visitor's device, doesn't keep IP addresses and doesn't
          identify visitors.
        </p>
        <p>
          It records the pages visited, where visitors came from, their country, browser, operating
          system and device type, how long they stay, how fast pages load, errors, and which
          buttons and links are clicked. We record clicks and other actions for every visitor,
          unless your browser sends a Global Privacy Control signal. We count basic visit
          statistics for every visitor: pages visited, time on page, page speed and errors. This
          uses no cookies and doesn't identify you.
        </p>
        <p>
          Detailed data is kept for 90 days and daily summaries for a year. Lovable collects this
          data for us.{" "}
          <a href="https://lovable.dev/privacy" target="_blank" rel="noreferrer" className={linkClass}>Lovable's privacy policy</a>{" "}
          explains how it handles it.
        </p>
      </Section>

      <Section title="10. Your rights">
        <p>
          Under Tanzania's Personal Data Protection Act you can ask us to tell you what personal
          data we hold about you, give you a copy, correct it, delete it, or stop or limit how we
          use it. Where we rely on your consent, you can withdraw it at any time. You can also
          complain to the Personal Data Protection Commission.
        </p>
        <p>
          Business owners can correct their business records from inside the app. If your data was
          entered by a business that uses BitePay, you can also ask that business directly.
        </p>
      </Section>

      <Section title="11. Contact">
        <p>Questions about this policy or your data:</p>
        <LegalContact />
      </Section>
    </LegalPage>
  );
}
