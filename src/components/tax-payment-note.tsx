/** Owners often think fiscal receipts pay the tax; they only report sales. */
export function TaxPaymentNote() {
  return (
    <div className="rounded-xl border border-sky-200 bg-sky-50 text-sky-950 p-4 text-sm space-y-2">
      <p className="font-semibold">How tax reaches TRA</p>
      <ul className="list-disc pl-5 space-y-1.5">
        <li>The fiscal device (EFD/VFD) sends TRA the details of every sale. It does not send money.</li>
        <li>The VAT itself is still paid by the business through the VAT return on the TRA system, using a control number.</li>
        <li>BitePay shows the correct amount to pay and the report to fill in the return, but the payment is made through TRA.</li>
      </ul>
    </div>
  );
}

